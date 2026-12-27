import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AmbientCanvas } from './components/AmbientCanvas';
import { ClockPreloader } from './components/ClockPreloader';
import { TopBar } from './components/TopBar';
import { StaffAuthGate } from './components/StaffAuthGate';
import { EntryPortal } from './views/EntryPortal';
import { ParticipantArena } from './views/ParticipantArena';
import { AdminConsole } from './views/AdminConsole';
import { ProjectorView } from './views/ProjectorView';
import {
  REGISTRY_SUPABASE_URL,
  isEventSupabaseConfigured,
  loadRuntimeConfig,
  saveRuntimeConfig,
} from './lib/config';
import {
  computeRemainingSeconds,
  computeTensionLevel,
  createBroadcastChannel,
  createInitialBlankState,
  fetchSupabaseSnapshot,
  getRoundAccessState,
  getSavedMySessionId,
  loadLocalState,
  normalizeRosterEntry,
  normalizeSessionRow,
  pickPreferredRound,
  saveLocalState,
  saveMySessionId,
  type EventStateSnapshot,
} from './lib/eventStore';
import { getEventClient, getRegistryClient } from './lib/supabaseClients';
import { syncSubmissionsToDrive } from './lib/driveSync';
import { riftAudio } from './lib/audioEngine';
import { loadLocalAudioTrack } from './lib/localAudioStore';
import { makeId } from './lib/formatters';
import type {
  AppView,
  CharacterId,
  EventRound,
  IncidentCategory,
  ParticipantSession,
  RoundQuestion,
  RosterEntry,
  RuntimeConfig,
  SubmissionRecord,
  UploadedFilePayload,
} from './types/event';

function parseInitialView(): AppView {
  if (typeof window === 'undefined') return 'portal';
  const params = new URLSearchParams(window.location.search);
  const v = (params.get('view') || '').toLowerCase();
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.replace(/^#\/?/, '').toLowerCase();
  if (v === 'projector' || path === '/projector' || hash === 'projector') return 'projector';
  if (v === 'admin' || path === '/admin' || hash === 'admin') return 'admin';
  if (v === 'arena' || path === '/arena' || hash === 'arena') return 'arena';
  return 'portal';
}

export default function App() {
  const [view, setView] = useState<AppView>(parseInitialView);
  const [showPreloader, setShowPreloader] = useState<boolean>(() => parseInitialView() === 'portal');
  const [config, setConfig] = useState<RuntimeConfig>(() => loadRuntimeConfig());
  const [state, setState] = useState<EventStateSnapshot>(() => loadLocalState());
  const [mySessionId, setMySessionId] = useState<string | null>(() => getSavedMySessionId());
  const [selectedRoundId, setSelectedRoundId] = useState<string>('');
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const broadcastRef = useRef<BroadcastChannel | null>(null);
  const lastTickSecRef = useRef<number>(-1);
  const liveSupabase = isEventSupabaseConfigured(config);

  const navigate = useCallback((nextView: AppView) => {
    setView(nextView);
    const url = new URL(window.location.href);
    if (nextView === 'portal') {
      url.searchParams.delete('view');
    } else {
      url.searchParams.set('view', nextView);
    }
    window.history.pushState({}, '', url.toString());
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  useEffect(() => {
    const onPop = () => setView(parseInitialView());
    window.addEventListener('popstate', onPop);
    window.addEventListener('hashchange', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('hashchange', onPop);
    };
  }, []);

  // BroadcastChannel for cross-tab local demo sync
  useEffect(() => {
    const channel = createBroadcastChannel();
    broadcastRef.current = channel;
    if (!channel) return;

    channel.onmessage = (event: MessageEvent) => {
      const payload = event.data as { type?: string; state?: EventStateSnapshot };
      if (payload?.type === 'SYNC_STATE' && payload.state) {
        setState(payload.state);
      }
    };
    return () => {
      channel.close();
      broadcastRef.current = null;
    };
  }, []);

  const commitState = useCallback(
    (updater: (prev: EventStateSnapshot) => EventStateSnapshot) => {
      setState((prev) => {
        const next = updater(prev);
        if (!liveSupabase) {
          saveLocalState(next);
          broadcastRef.current?.postMessage({ type: 'SYNC_STATE', state: next });
        }
        return next;
      });
    },
    [liveSupabase]
  );

  // Supabase initial fetch + Realtime subscriptions
  useEffect(() => {
    if (!liveSupabase) return;
    const client = getEventClient(config);
    if (!client) return;

    let cancelled = false;
    const load = async () => {
      try {
        const snap = await fetchSupabaseSnapshot(config);
        if (snap && !cancelled) setState(snap);
      } catch {
        // Keep current state cleanly if table not yet deployed
      }
    };
    void load();

    const channel = client
      .channel('vecnas-paradox-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'event_rounds' }, () => {
        void load();
      })
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'participant_sessions' },
        () => {
          void load();
        }
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'round_questions' }, () => {
        void load();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'event_incidents' }, () => {
        void load();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'roster_cache' }, () => {
        void load();
      })
      .subscribe();

    return () => {
      cancelled = true;
      void client.removeChannel(channel);
    };
  }, [config, liveSupabase]);

  // 1-second authoritative clock heartbeat
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);

  const primarySession = useMemo(
    () => state.sessions.find((s) => s.id === mySessionId),
    [state.sessions, mySessionId]
  );

  const activeRound = useMemo(() => {
    const preferred = pickPreferredRound(state.rounds);
    if (view === 'projector' && preferred) return preferred;
    if (selectedRoundId) {
      const match = state.rounds.find((r) => r.id === selectedRoundId);
      if (match) return match;
    }
    if (preferred) return preferred;
    if (primarySession) {
      const sRound = state.rounds.find((r) => r.id === primarySession.round_id);
      if (sRound) return sRound;
    }
    return state.rounds[0];
  }, [state.rounds, view, selectedRoundId, primarySession]);

  // Strictly scope the displayed participant session to the currently active round
  // so Round 1's completed/escaped state NEVER leaks onto Round 2.
  const mySession = useMemo(() => {
    if (!primarySession || !activeRound) return undefined;
    if (primarySession.round_id === activeRound.id) return primarySession;
    if (primarySession.roster_id) {
      return state.sessions.find(
        (s) => s.round_id === activeRound.id && s.roster_id === primarySession.roster_id
      );
    }
    return undefined;
  }, [primarySession, activeRound, state.sessions]);

  const participantIdentity = useMemo(() => {
    const ref = mySession || primarySession;
    if (!ref) return null;
    return {
      rosterId: ref.roster_id,
      participantName: ref.participant_name,
      avatarCharacter: ref.avatar_character,
    };
  }, [mySession, primarySession]);

  // Auto-unlock any scheduled round when its scheduled start_time passes
  useEffect(() => {
    const dueRounds = state.rounds.filter((r) => {
      if (r.status !== 'scheduled' || !r.start_time) return false;
      const startMs = new Date(r.start_time).getTime();
      return !Number.isNaN(startMs) && nowMs >= startMs;
    });
    if (dueRounds.length === 0) return;

    const dueIds = new Set(dueRounds.map((r) => r.id));
    const nowIso = new Date().toISOString();
    commitState((prev) => ({
      ...prev,
      rounds: prev.rounds.map((r) => {
        if (!dueIds.has(r.id) || r.status !== 'scheduled' || !r.start_time) return r;
        const startMs = new Date(r.start_time).getTime();
        const endIso = new Date(startMs + r.duration_seconds * 1000).toISOString();
        return { ...r, status: 'live', end_time: endIso, updated_at: nowIso };
      }),
    }));
  }, [state.rounds, nowMs, commitState]);

  const remainingSeconds = useMemo(
    () => computeRemainingSeconds(activeRound, nowMs),
    [activeRound, nowMs]
  );

  const remainingRatio = useMemo(() => {
    if (!activeRound || activeRound.duration_seconds <= 0) return 1;
    if (activeRound.status === 'closed') return 0;
    if (activeRound.status === 'scheduled') return 1;
    return Math.max(0, Math.min(1, remainingSeconds / activeRound.duration_seconds));
  }, [activeRound, remainingSeconds]);

  const tensionLevel = useMemo(
    () => computeTensionLevel(activeRound, remainingSeconds),
    [activeRound, remainingSeconds]
  );

  // Load custom calm MP4/MP3 soundtrack URL or local uploaded blob into riftAudio
  useEffect(() => {
    let activeBlobUrl: string | null = null;
    let cancelled = false;

    riftAudio.setVolume(config.audioVolume ?? 0.35);

    const resolveTrack = async () => {
      const remoteUrl = (config.customAudioUrl ?? '').trim();
      if (remoteUrl) {
        riftAudio.setCustomSource(remoteUrl);
        return;
      }
      const localRec = await loadLocalAudioTrack();
      if (cancelled) return;
      if (localRec?.blob) {
        activeBlobUrl = URL.createObjectURL(localRec.blob);
        riftAudio.setCustomSource(activeBlobUrl);
      } else {
        riftAudio.setCustomSource(null);
      }
    };
    void resolveTrack();

    return () => {
      cancelled = true;
      if (activeBlobUrl) {
        URL.revokeObjectURL(activeBlobUrl);
      }
    };
  }, [config.customAudioUrl, config.audioVolume]);

  // Sync audio drone & clock ticks
  useEffect(() => {
    riftAudio.updateTension(tensionLevel, activeRound?.status === 'live');
    if (
      audioEnabled &&
      activeRound?.status === 'live' &&
      remainingSeconds !== lastTickSecRef.current &&
      remainingSeconds > 0
    ) {
      lastTickSecRef.current = remainingSeconds;
      riftAudio.playClockTick(tensionLevel);
    }
  }, [audioEnabled, activeRound?.status, remainingSeconds, tensionLevel]);

  const handleToggleAudio = useCallback(() => {
    setAudioEnabled((prev) => {
      const next = !prev;
      riftAudio.setEnabled(next);
      return next;
    });
  }, []);

  const appendIncident = useCallback(
    async (category: IncidentCategory, message: string) => {
      const evt = {
        id: makeId('inc'),
        category,
        message,
        created_at: new Date().toISOString(),
      };
      commitState((prev) => ({
        ...prev,
        incidents: [...prev.incidents.slice(-39), evt],
      }));
      if (liveSupabase) {
        const client = getEventClient(config);
        try {
          await client?.from('event_incidents').insert(evt);
        } catch {
          // Optional table; ignore if not yet created in remote schema
        }
      }
    },
    [commitState, config, liveSupabase]
  );

  const handleSaveConfig = useCallback((next: RuntimeConfig) => {
    saveRuntimeConfig(next);
    setConfig(next);
  }, []);

  const handleResumeSession = useCallback(
    (sessionId: string, roundId: string) => {
      setMySessionId(sessionId);
      saveMySessionId(sessionId);
      setSelectedRoundId(roundId);
      navigate('arena');
    },
    [navigate]
  );

  const handleParticipantLogout = useCallback(() => {
    setMySessionId(null);
    saveMySessionId(null);
    setSelectedRoundId('');
    navigate('portal');
  }, [navigate]);

  const handleRefreshRoster = useCallback(async (): Promise<RosterEntry[]> => {
    if (!liveSupabase) return state.roster;
    const client = getEventClient(config);
    if (!client) return state.roster;
    try {
      const { data, error } = await client
        .from('roster_cache')
        .select('*')
        .order('display_name', { ascending: true });
      if (error || !Array.isArray(data)) return state.roster;
      const freshRoster = (data as Array<Partial<RosterEntry>>).map(normalizeRosterEntry);
      commitState((prev) => ({ ...prev, roster: freshRoster }));
      return freshRoster;
    } catch {
      return state.roster;
    }
  }, [liveSupabase, config, state.roster, commitState]);

  const handleVerifyDeskEntry = useCallback(
    async (params: {
      name: string;
      email: string;
      college: string;
      department: string;
    }): Promise<RosterEntry | null> => {
      const qName = params.name.trim().toLowerCase();
      const qEmail = params.email.trim().toLowerCase();
      const qCollege = params.college.trim().toLowerCase();
      const qDept = params.department.trim().toLowerCase();

      const matchesCandidate = (entry: RosterEntry): boolean => {
        if (entry.email && qEmail && entry.email.trim().toLowerCase() === qEmail) {
          return true;
        }
        const members = Array.isArray(entry.team_members) ? entry.team_members : [];
        const nameMatch =
          entry.display_name.trim().toLowerCase() === qName ||
          entry.display_name.trim().toLowerCase().includes(qName) ||
          members.some((m) => m.trim().toLowerCase().includes(qName));
        if (!nameMatch) return false;

        // If the roster entry carries college/department info, verify it aligns
        const collegeOk =
          !entry.college ||
          entry.college.trim().toLowerCase().includes(qCollege) ||
          qCollege.includes(entry.college.trim().toLowerCase());
        const deptOk =
          !entry.department ||
          entry.department.trim().toLowerCase().includes(qDept) ||
          qDept.includes(entry.department.trim().toLowerCase());
        return collegeOk && deptOk;
      };

      // 1. Check already-synced roster in memory (prefer ONSPOT desk entries, then ONLINE)
      const localMatches = state.roster.filter(matchesCandidate);
      if (localMatches.length > 0) {
        return localMatches.find((r) => r.source_type === 'ONSPOT') || localMatches[0];
      }

      // 2. Refresh read-only from Event Supabase roster_cache in case Admin Desk just synced
      if (liveSupabase) {
        const freshRoster = await handleRefreshRoster();
        const freshMatches = freshRoster.filter(matchesCandidate);
        if (freshMatches.length > 0) {
          return freshMatches.find((r) => r.source_type === 'ONSPOT') || freshMatches[0];
        }
      }

      // No confirmed registration found — do NOT create unverified walk-in rows
      return null;
    },
    [state.roster, liveSupabase, handleRefreshRoster]
  );

  const handleEnterArena = useCallback(
    async (payload: {
      participantName: string;
      rosterId: string;
      avatarCharacter: CharacterId;
      roundId: string;
    }): Promise<{ status: 'entered' | 'existing_session'; session: ParticipantSession }> => {
      const targetRound = state.rounds.find((r) => r.id === payload.roundId);
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        payload.rosterId
      );

      // Strictly require a real verified registration record (no unverified walk-ins)
      if (!payload.rosterId || (liveSupabase && !isUuid)) {
        throw new Error(
          'Your registration could not be verified on the official event roster. Please check in at the Event Registration Desk.'
        );
      }

      // 1. Check if this participant already has a session in this round (local state first)
      const localExisting = state.sessions.find(
        (s) => s.round_id === payload.roundId && s.roster_id === payload.rosterId
      );
      if (localExisting) {
        return { status: 'existing_session', session: localExisting };
      }

      // 2. Also check live Supabase before inserting to avoid unique constraint errors
      if (liveSupabase) {
        const client = getEventClient(config);
        if (client) {
          const { data: existingRow } = await client
            .from('participant_sessions')
            .select('*')
            .eq('roster_id', payload.rosterId)
            .eq('round_id', payload.roundId)
            .maybeSingle();
          if (existingRow) {
            const normalized = normalizeSessionRow(existingRow as Partial<ParticipantSession>);
            commitState((prev) => ({
              ...prev,
              sessions: [normalized, ...prev.sessions.filter((s) => s.id !== normalized.id)],
            }));
            return { status: 'existing_session', session: normalized };
          }
        }
      }

      // 3. Enforce round timing gate for new entries (no entering closed or future-scheduled rounds)
      const access = getRoundAccessState(targetRound, Date.now());
      if (access.kind === 'closed') {
        throw new Error(
          `Round ${targetRound?.round_number ?? ''} rift is closed. Entry window has already ended.`
        );
      }
      if (access.kind === 'scheduled_countdown') {
        throw new Error(
          `Round ${targetRound?.round_number ?? ''} has not opened yet. Entry unlocks automatically when the countdown reaches 00:00.`
        );
      }

      const session: ParticipantSession = {
        id: makeId('sess'),
        roster_id: payload.rosterId,
        participant_name: payload.participantName.trim(),
        avatar_character: payload.avatarCharacter,
        round_id: payload.roundId,
        current_q_index: 0,
        answered_count: 0,
        idle_hesitation: false,
        last_active_at: new Date().toISOString(),
        submitted_at: null,
        escape_status: targetRound?.status === 'live' ? 'running' : 'in_lobby',
      };

      if (liveSupabase) {
        const client = getEventClient(config);
        let rowToInsert: Record<string, unknown> = { ...session };
        let strippedOptional = false;
        let triedLowercaseAvatar = false;
        let insertError: { code?: string; message: string } | null = null;

        for (let attempt = 0; attempt < 3; attempt++) {
          const { error } = await client!.from('participant_sessions').insert(rowToInsert);
          if (!error) {
            insertError = null;
            break;
          }
          insertError = error;

          // Duplicate (roster_id, round_id) race condition — recover existing session cleanly
          if (
            error.code === '23505' ||
            error.message.includes('participant_sessions_roster_id_round_id_key') ||
            error.message.toLowerCase().includes('duplicate key')
          ) {
            const { data: existingRow } = await client!
              .from('participant_sessions')
              .select('*')
              .eq('roster_id', payload.rosterId)
              .eq('round_id', payload.roundId)
              .maybeSingle();
            if (existingRow) {
              const normalized = normalizeSessionRow(existingRow as Partial<ParticipantSession>);
              commitState((prev) => ({
                ...prev,
                sessions: [normalized, ...prev.sessions.filter((s) => s.id !== normalized.id)],
              }));
              return { status: 'existing_session', session: normalized };
            }
            break;
          }

          if (
            !strippedOptional &&
            (error.message.includes('answered_count') || error.message.includes('idle_hesitation'))
          ) {
            strippedOptional = true;
            const { answered_count: _a, idle_hesitation: _i, ...coreRow } = rowToInsert;
            rowToInsert = coreRow;
            continue;
          }

          if (
            !triedLowercaseAvatar &&
            error.message.includes('participant_sessions_avatar_character_check')
          ) {
            triedLowercaseAvatar = true;
            rowToInsert = {
              ...rowToInsert,
              avatar_character: session.avatar_character.toLowerCase(),
            };
            continue;
          }

          break;
        }

        if (insertError) {
          if (insertError.message.includes('participant_sessions_avatar_character_check')) {
            throw new Error(
              `Selected avatar "${session.avatar_character}" is not enabled yet. Please pick another character or notify an organizer.`
            );
          }
          throw new Error(
            'Unable to start your session right now. Please notify an event organizer.'
          );
        }
      }

      commitState((prev) => ({
        ...prev,
        sessions: [session, ...prev.sessions],
      }));

      setMySessionId(session.id);
      saveMySessionId(session.id);
      setSelectedRoundId(payload.roundId);
      await appendIncident(
        'join',
        `${session.participant_name} entered as ${session.avatar_character}`
      );
      navigate('arena');
      return { status: 'entered', session };
    },
    [state.rounds, state.sessions, liveSupabase, config, commitState, appendIncident, navigate]
  );

  const handleProgressChange = useCallback(
    (params: {
      sessionId: string;
      currentQIndex: number;
      answeredCount: number;
      idleHesitation: boolean;
    }) => {
      const nowIso = new Date().toISOString();
      commitState((prev) => ({
        ...prev,
        sessions: prev.sessions.map((s) =>
          s.id === params.sessionId
            ? {
                ...s,
                current_q_index: params.currentQIndex,
                answered_count: params.answeredCount,
                idle_hesitation: params.idleHesitation,
                last_active_at: nowIso,
                escape_status:
                  s.escape_status === 'in_lobby' ? 'running' : s.escape_status,
              }
            : s
        ),
      }));

      if (liveSupabase) {
        const client = getEventClient(config);
        if (client) {
          void (async () => {
            const { error } = await client
              .from('participant_sessions')
              .update({
                current_q_index: params.answeredCount,
                answered_count: params.answeredCount,
                idle_hesitation: params.idleHesitation,
                last_active_at: nowIso,
              })
              .eq('id', params.sessionId);
            if (
              error &&
              (error.message.includes('answered_count') || error.message.includes('idle_hesitation'))
            ) {
              await client
                .from('participant_sessions')
                .update({
                  current_q_index: params.answeredCount,
                  last_active_at: nowIso,
                })
                .eq('id', params.sessionId);
            }
          })();
        }
      }
    },
    [commitState, config, liveSupabase]
  );

  const handleSubmitRound = useCallback(
    async (params: {
      sessionId: string;
      roundId: string;
      answers: Record<string, string>;
      filePayloads: Record<string, UploadedFilePayload>;
      autoTimeout: boolean;
      timeTakenSeconds: number;
    }) => {
      const session = state.sessions.find((s) => s.id === params.sessionId);
      const round = state.rounds.find((r) => r.id === params.roundId);
      if (!session) return;

      const finalStatus = params.autoTimeout ? 'trapped_upside_down' : 'escaped_real_world';
      const submittedAt = new Date().toISOString();
      const submission: SubmissionRecord = {
        id: makeId('sub'),
        session_id: params.sessionId,
        round_id: params.roundId,
        round_number: round?.round_number ?? 1,
        participant_name: session.participant_name,
        avatar_character: session.avatar_character,
        escape_status: finalStatus,
        answers: params.answers,
        file_urls: [],
        file_payloads: params.filePayloads,
        time_taken_seconds: params.timeTakenSeconds,
        drive_synced: false,
        submitted_at: submittedAt,
      };

      // Update local/realtime state first so celebration/lock fires immediately
      commitState((prev) => ({
        ...prev,
        sessions: prev.sessions.map((s) =>
          s.id === params.sessionId
            ? {
                ...s,
                escape_status: finalStatus,
                submitted_at: submittedAt,
                idle_hesitation: false,
              }
            : s
        ),
        submissions: [
          submission,
          ...prev.submissions.filter((sub) => sub.session_id !== params.sessionId),
        ],
      }));

      if (params.autoTimeout) {
        riftAudio.playRiftSlam();
        void appendIncident('trapped', `${session.participant_name} was trapped when the rift shut`);
      } else {
        riftAudio.playEscapeChime();
        void appendIncident(
          'escape',
          `${session.participant_name} escaped to the real world!`
        );
      }

      if (liveSupabase) {
        const client = getEventClient(config);
        const { error: sessErr } = await client!.from('participant_sessions').update({
          escape_status: finalStatus,
          submitted_at: submittedAt,
          idle_hesitation: false,
        }).eq('id', params.sessionId);
        if (sessErr && sessErr.message.includes('idle_hesitation')) {
          await client!.from('participant_sessions').update({
            escape_status: finalStatus,
            submitted_at: submittedAt,
          }).eq('id', params.sessionId);
        }

        const subRow = {
          id: submission.id,
          session_id: submission.session_id,
          round_id: submission.round_id,
          participant_name: submission.participant_name,
          answers: submission.answers,
          file_urls: submission.file_urls,
          time_taken_seconds: submission.time_taken_seconds,
          drive_synced: false,
        };
        const { error: subErr } = await client!.from('submissions').upsert({
          ...subRow,
          submitted_at: submission.submitted_at,
        });
        if (subErr && subErr.message.toLowerCase().includes('submitted_at')) {
          await client!.from('submissions').upsert(subRow);
        }
      }

      // Attempt automatic Drive webhook backup if configured
      if (config.gdriveWebhookUrl.trim()) {
        const driveRes = await syncSubmissionsToDrive(config.gdriveWebhookUrl, [submission]);
        if (driveRes.ok) {
          const syncedUrls = driveRes.fileUrlsById?.[submission.id] || [];
          commitState((prev) => ({
            ...prev,
            submissions: prev.submissions.map((sub) =>
              sub.id === submission.id
                ? { ...sub, drive_synced: true, file_urls: syncedUrls }
                : sub
            ),
          }));
          if (liveSupabase) {
            const client = getEventClient(config);
            await client
              ?.from('submissions')
              .update({ drive_synced: true, file_urls: syncedUrls })
              .eq('id', submission.id);
          }
        }
      }
    },
    [state.sessions, state.rounds, commitState, appendIncident, liveSupabase, config]
  );

  // --- Admin Mutations ---
  const handleSyncRoster = useCallback(
    async (
      entries: RosterEntry[]
    ): Promise<{ savedToSupabase: boolean; count: number; error?: string }> => {
      if (!liveSupabase) {
        commitState((prev) => ({ ...prev, roster: entries }));
        await appendIncident(
          'sync',
          `Roster loaded locally (${entries.length} entries) — Event Supabase not connected`
        );
        return {
          savedToSupabase: false,
          count: entries.length,
          error:
            'New Event Supabase URL & anon key are not configured yet. Open Setup & Scripts -> Endpoints & Keys to save to Supabase.',
        };
      }

      const client = getEventClient(config);
      if (!client) {
        return {
          savedToSupabase: false,
          count: 0,
          error: 'Could not initialize New Event Supabase client.',
        };
      }

      if (entries.length === 0) {
        return {
          savedToSupabase: true,
          count: 0,
        };
      }

      // Deduplicate by reg_ref so Postgres ON CONFLICT never aborts the entire batch
      const dedupedByRef = new Map<
        string,
        {
          reg_ref: string;
          source_type: 'ONLINE' | 'ONSPOT';
          display_name: string;
          email: string | null;
          college: string | null;
          team_members: string[];
        }
      >();
      for (const e of entries) {
        const ref = String(e.reg_ref ?? '').trim();
        if (!ref) continue;
        dedupedByRef.set(ref.toUpperCase(), {
          reg_ref: ref,
          source_type: e.source_type === 'ONSPOT' ? 'ONSPOT' : 'ONLINE',
          display_name: String(e.display_name ?? ref).trim() || ref,
          email: e.email ? String(e.email).trim() : null,
          college: e.college ? String(e.college).trim() : null,
          team_members: Array.isArray(e.team_members) ? e.team_members : [],
        });
      }
      const payload = Array.from(dedupedByRef.values());

      if (payload.length === 0) {
        return {
          savedToSupabase: true,
          count: 0,
        };
      }

      const upsertedRows: Array<Partial<RosterEntry>> = [];
      let upsertError: { message: string } | null = null;
      const failedRefs: string[] = [];

      // Upsert in chunks of 100 rows so large rosters never hit request limits
      for (let i = 0; i < payload.length; i += 100) {
        const chunk = payload.slice(i, i + 100);
        const { data: chunkRows, error: chunkErr } = await client
          .from('roster_cache')
          .upsert(chunk, { onConflict: 'reg_ref' })
          .select('*');

        if (!chunkErr) {
          upsertedRows.push(...((chunkRows as Array<Partial<RosterEntry>> | null) || []));
          continue;
        }

        // If a batch fails for non-auth reasons, retry row-by-row so valid rows still store
        const isAuthOrRlsError = /row-level security|permission denied|jwt|unauthorized/i.test(
          chunkErr.message
        );
        if (isAuthOrRlsError) {
          upsertError = chunkErr;
          break;
        }

        for (const row of chunk) {
          const { data: singleRow, error: singleErr } = await client
            .from('roster_cache')
            .upsert(row, { onConflict: 'reg_ref' })
            .select('*');
          if (singleErr) {
            failedRefs.push(`${row.reg_ref} (${singleErr.message})`);
            upsertError = singleErr;
          } else if (Array.isArray(singleRow)) {
            upsertedRows.push(...(singleRow as Array<Partial<RosterEntry>>));
          }
        }
      }

      if (upsertError && upsertedRows.length === 0) {
        let authHint = '';
        try {
          const { data: eventSess } = await client.auth.getSession();
          const { data: regSess } = await getRegistryClient().auth.getSession();
          const eu = eventSess.session?.user;
          const ru = regSess.session?.user;
          const eventHost = new URL(config.eventSupabaseUrl).host;
          const regHost = new URL(REGISTRY_SUPABASE_URL).host;
          const sameProj = eventHost.toLowerCase() === regHost.toLowerCase();
          if (!eu) {
            authHint = ` [Event Host: ${eventHost} · Registry Host: ${regHost} · Same project: ${
              sameProj ? 'yes' : 'no'
            } · Event auth.uid(): NULL · Registry auth.uid(): ${ru?.id || 'NULL'}]`;
          } else {
            authHint = ` [Host: ${eventHost} · signed in as ${eu.email || eu.id} (user_id: ${eu.id})]`;
          }
        } catch {
          // Ignore URL/session diagnostic lookup error
        }
        return {
          savedToSupabase: false,
          count: 0,
          error: `Event Supabase roster_cache write failed: ${upsertError.message}${authHint}`,
        };
      }

      // Reload canonical UUID rows from Supabase so participant_sessions.roster_id is always a valid UUID
      const { data: freshRoster, error: readBackError } = await client
        .from('roster_cache')
        .select('*')
        .order('display_name', { ascending: true });

      const finalRows = (
        !readBackError && Array.isArray(freshRoster)
          ? (freshRoster as Array<Partial<RosterEntry>>)
          : upsertedRows.length > 0
            ? upsertedRows
            : entries
      ).map(normalizeRosterEntry);

      commitState((prev) => ({ ...prev, roster: finalRows }));
      await appendIncident(
        'sync',
        `Roster saved to Supabase: ${upsertedRows.length} synced${
          failedRefs.length > 0 ? `, ${failedRefs.length} failed` : ''
        }`
      );
      return {
        savedToSupabase: upsertedRows.length > 0,
        count: upsertedRows.length,
        error:
          failedRefs.length > 0
            ? `Saved ${upsertedRows.length}/${payload.length} rows. Failed: ${failedRefs
                .slice(0, 5)
                .join('; ')}`
            : undefined,
      };
    },
    [commitState, liveSupabase, config, appendIncident]
  );

  const handleSyncAllToDrive = useCallback(async () => {
    const unsynced = state.submissions.filter((s) => !s.drive_synced);
    if (unsynced.length === 0) {
      return { ok: true, message: 'All submissions are already synced to Google Drive.' };
    }
    const res = await syncSubmissionsToDrive(config.gdriveWebhookUrl, unsynced);

    if (res.syncedIds.length > 0) {
      commitState((prev) => ({
        ...prev,
        submissions: prev.submissions.map((sub) =>
          res.syncedIds.includes(sub.id)
            ? {
                ...sub,
                drive_synced: true,
                file_urls: res.fileUrlsById?.[sub.id] || sub.file_urls,
              }
            : sub
        ),
      }));

      if (liveSupabase) {
        const client = getEventClient(config);
        for (const id of res.syncedIds) {
          await client
            ?.from('submissions')
            .update({
              drive_synced: true,
              file_urls: res.fileUrlsById?.[id] || [],
            })
            .eq('id', id);
        }
      }

      await appendIncident('sync', `Backed up ${res.syncedIds.length} submissions to Google Drive`);
    }

    if (!res.ok) {
      const partialNote =
        res.syncedIds.length > 0
          ? `Synced ${res.syncedIds.length} of ${unsynced.length}. `
          : '';
      return {
        ok: false,
        message: `${partialNote}${res.error || 'Google Drive sync failed.'}`,
      };
    }

    return {
      ok: true,
      message: `Synced ${res.syncedIds.length} submission${res.syncedIds.length === 1 ? '' : 's'} to Google Drive.`,
    };
  }, [state.submissions, config, commitState, liveSupabase, appendIncident]);

  const handleUpdateRound = useCallback(
    async (roundId: string, patch: Partial<EventRound>, incidentText?: string) => {
      const updatedAt = new Date().toISOString();
      commitState((prev) => ({
        ...prev,
        rounds: prev.rounds.map((r) =>
          r.id === roundId ? { ...r, ...patch, updated_at: updatedAt } : r
        ),
        // Transition lobby avatars to running automatically when round launches live
        sessions:
          patch.status === 'live'
            ? prev.sessions.map((s) =>
                s.round_id === roundId && s.escape_status === 'in_lobby'
                  ? { ...s, escape_status: 'running' }
                  : s
              )
            : prev.sessions,
      }));

      if (liveSupabase) {
        const client = getEventClient(config);
        const roundPatch: Partial<EventRound> = { ...patch, updated_at: updatedAt };
        const { error: roundErr } = await client!
          .from('event_rounds')
          .update(roundPatch)
          .eq('id', roundId);
        if (roundErr && roundErr.message.includes('remaining_on_pause')) {
          const { remaining_on_pause: _omit, ...minimalPatch } = roundPatch;
          await client!.from('event_rounds').update(minimalPatch).eq('id', roundId);
        }
        if (patch.status === 'live') {
          await client
            ?.from('participant_sessions')
            .update({ escape_status: 'running' })
            .eq('round_id', roundId)
            .eq('escape_status', 'in_lobby');
        }
      }

      if (incidentText) {
        await appendIncident('timer', incidentText);
      }
    },
    [commitState, liveSupabase, config, appendIncident]
  );

  const handleUpsertQuestion = useCallback(
    async (q: RoundQuestion) => {
      commitState((prev) => {
        const exists = prev.questions.some((item) => item.id === q.id);
        return {
          ...prev,
          questions: exists
            ? prev.questions.map((item) => (item.id === q.id ? q : item))
            : [...prev.questions, q],
        };
      });
      if (liveSupabase) {
        const client = getEventClient(config);
        await client?.from('round_questions').upsert(q);
      }
    },
    [commitState, liveSupabase, config]
  );

  const handleDeleteQuestion = useCallback(
    async (qId: string) => {
      commitState((prev) => ({
        ...prev,
        questions: prev.questions.filter((item) => item.id !== qId),
      }));
      if (liveSupabase) {
        const client = getEventClient(config);
        await client?.from('round_questions').delete().eq('id', qId);
      }
    },
    [commitState, liveSupabase, config]
  );

  const handleReorderQuestions = useCallback(
    async (roundId: string, orderedIds: string[]) => {
      commitState((prev) => ({
        ...prev,
        questions: prev.questions.map((q) => {
          if (q.round_id !== roundId) return q;
          const idx = orderedIds.indexOf(q.id);
          return idx >= 0 ? { ...q, order_index: idx } : q;
        }),
      }));
      if (liveSupabase) {
        const client = getEventClient(config);
        for (let i = 0; i < orderedIds.length; i++) {
          await client?.from('round_questions').update({ order_index: i }).eq('id', orderedIds[i]);
        }
      }
    },
    [commitState, liveSupabase, config]
  );

  const handleResetRoundSessions = useCallback(
    async (roundId: string) => {
      const defaults = createInitialBlankState();
      const targetDefault =
        defaults.rounds.find((r) => r.id === roundId) || state.rounds.find((r) => r.id === roundId);

      commitState((prev) => ({
        ...prev,
        rounds: prev.rounds.map((r) =>
          r.id === roundId
            ? {
                ...r,
                status: 'scheduled',
                start_time: null,
                end_time: null,
                remaining_on_pause: null,
                updated_at: new Date().toISOString(),
              }
            : r
        ),
        sessions: prev.sessions.filter((s) => s.round_id !== roundId),
        submissions: prev.submissions.filter((sub) => sub.round_id !== roundId),
      }));

      if (mySession?.round_id === roundId) {
        setMySessionId(null);
        saveMySessionId(null);
      }

      if (liveSupabase) {
        const client = getEventClient(config);
        await client?.from('participant_sessions').delete().eq('round_id', roundId);
        await client?.from('submissions').delete().eq('round_id', roundId);
        const { error: resetErr } = await client!
          .from('event_rounds')
          .update({
            status: 'scheduled',
            start_time: null,
            end_time: null,
            remaining_on_pause: null,
          })
          .eq('id', roundId);
        if (resetErr && resetErr.message.includes('remaining_on_pause')) {
          await client!
            .from('event_rounds')
            .update({
              status: 'scheduled',
              start_time: null,
              end_time: null,
            })
            .eq('id', roundId);
        }
      }

      if (targetDefault) {
        await appendIncident('timer', `Round ${targetDefault.round_number} sessions reset`);
      }
    },
    [commitState, state.rounds, mySession?.round_id, liveSupabase, config, appendIncident]
  );

  const activeRoundQuestionCount = useMemo(
    () => state.questions.filter((q) => q.round_id === activeRound?.id).length,
    [state.questions, activeRound?.id]
  );

  return (
    <div className="relative min-h-screen bg-[#050508] text-[#F8FAFC]">
      {/* Always-Alive Ambient Canvas (pointer-events: none, z-index: 0) */}
      <AmbientCanvas
        tensionLevel={view === 'portal' ? 0.14 : tensionLevel}
        intensifyVines={view === 'arena' || view === 'projector'}
      />

      {showPreloader && <ClockPreloader onComplete={() => setShowPreloader(false)} />}

      {view !== 'projector' && (
        <TopBar
          currentView={view}
          onNavigate={navigate}
          audioEnabled={audioEnabled}
          onToggleAudio={handleToggleAudio}
          hasActiveSession={Boolean(primarySession)}
          onParticipantLogout={handleParticipantLogout}
        />
      )}

      {view === 'portal' && (
        <EntryPortal
          roster={state.roster}
          rounds={state.rounds}
          sessions={state.sessions}
          nowMs={nowMs}
          onRefreshRoster={handleRefreshRoster}
          onVerifyDeskEntry={handleVerifyDeskEntry}
          onEnterArena={handleEnterArena}
          onResumeSession={handleResumeSession}
          onParticipantLogout={handleParticipantLogout}
          onNavigate={navigate}
          existingSessionName={primarySession?.participant_name}
        />
      )}

      {view === 'arena' && (
        <ParticipantArena
          rounds={state.rounds}
          activeRound={activeRound}
          questions={state.questions}
          sessions={state.sessions}
          mySession={mySession}
          participantIdentity={participantIdentity}
          nowMs={nowMs}
          remainingSeconds={remainingSeconds}
          remainingRatio={remainingRatio}
          onSelectRound={setSelectedRoundId}
          onJoinRound={async (roundId) => {
            if (!participantIdentity?.rosterId) return;
            const res = await handleEnterArena({
              participantName: participantIdentity.participantName,
              rosterId: participantIdentity.rosterId,
              avatarCharacter: participantIdentity.avatarCharacter,
              roundId,
            });
            if (res.status === 'existing_session') {
              handleResumeSession(res.session.id, res.session.round_id);
            }
          }}
          onProgressChange={handleProgressChange}
          onSubmitRound={handleSubmitRound}
          onParticipantLogout={handleParticipantLogout}
          onNavigate={navigate}
        />
      )}

      {view === 'admin' && (
        <StaffAuthGate
          title="Head Login"
          subtitle="Sign in with Event-Head Login"
          onReturnPortal={() => navigate('portal')}
        >
          {({ user, onSignOut }) => (
            <AdminConsole
              headUser={user}
              onSignOut={onSignOut}
              onOpenProjector={() => navigate('projector')}
              config={config}
              rounds={state.rounds}
              questions={state.questions}
              roster={state.roster}
              sessions={state.sessions}
              submissions={state.submissions}
              nowMs={nowMs}
              onSaveConfig={handleSaveConfig}
              onSyncRoster={handleSyncRoster}
              onSyncAllToDrive={handleSyncAllToDrive}
              onUpdateRound={handleUpdateRound}
              onUpsertQuestion={handleUpsertQuestion}
              onDeleteQuestion={handleDeleteQuestion}
              onReorderQuestions={handleReorderQuestions}
              onResetRoundSessions={handleResetRoundSessions}
            />
          )}
        </StaffAuthGate>
      )}

      {view === 'projector' && (
        <StaffAuthGate
          title="Stage Projector Display"
          subtitle="Sign in with Event-Head Login to display live stage telemetry and participant progress."
          onReturnPortal={() => navigate('portal')}
        >
          {() => (
            <ProjectorView
              activeRound={activeRound}
              sessions={state.sessions}
              totalQuestions={activeRoundQuestionCount}
              incidents={state.incidents}
              remainingSeconds={remainingSeconds}
              remainingRatio={remainingRatio}
              tensionLevel={tensionLevel}
              audioEnabled={audioEnabled}
              onToggleAudio={handleToggleAudio}
              onNavigate={navigate}
            />
          )}
        </StaffAuthGate>
      )}
    </div>
  );
}
