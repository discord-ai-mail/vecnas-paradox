import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PartyPopper, Snowflake, Sparkles, Sun, X } from 'lucide-react';
import { AmbientCanvas } from './components/AmbientCanvas';
import { ClockPreloader } from './components/ClockPreloader';
import { FloatingSideTimer } from './components/FloatingSideTimer';
import { FrostDioramaOverlay } from './components/FrostDioramaOverlay';
import { TopBar } from './components/TopBar';
import { StaffAuthGate } from './components/StaffAuthGate';
import {
  PONGAL_SEASON_IDS,
  SEASON_CONFIGS,
  getAutoSeasonSequence,
  isPongalSeason,
} from './lib/seasonTheme';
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
import {
  syncSubmissionsToDrive,
  uploadLargeFileToDriveResumable,
} from './lib/driveSync';
import type { ParsedQuestionDraft } from './lib/questionParser';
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
  const [showFrostRest, setShowFrostRest] = useState(false);
  const [seasonBurstSeq, setSeasonBurstSeq] = useState(0);
  const [calendarDayKey, setCalendarDayKey] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  });
  const [seasonSeqIdx, setSeasonSeqIdx] = useState(0);
  const [pongalPreviewIdx, setPongalPreviewIdx] = useState<number | null>(null);

  // Refresh calendar day automatically if the app stays open across midnight
  useEffect(() => {
    const id = window.setInterval(() => {
      const d = new Date();
      const key = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
      setCalendarDayKey((prev) => {
        if (prev !== key) {
          setSeasonSeqIdx(0);
          return key;
        }
        return prev;
      });
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  const seasonSequence = useMemo(() => getAutoSeasonSequence(new Date()), [calendarDayKey]);
  const autoSeasonId = seasonSequence[seasonSeqIdx % seasonSequence.length];
  const activeSeasonId =
    pongalPreviewIdx !== null ? PONGAL_SEASON_IDS[pongalPreviewIdx] : autoSeasonId;
  const activeSeason = SEASON_CONFIGS[activeSeasonId];

  const handleTogglePongalPreview = useCallback(() => {
    setPongalPreviewIdx((prev) => (prev === null ? 0 : null));
    setSeasonBurstSeq((s) => s + 1);
  }, []);

  const handleCyclePongalPreview = useCallback(() => {
    setPongalPreviewIdx((prev) => (prev === null ? 0 : (prev + 1) % PONGAL_SEASON_IDS.length));
    setSeasonBurstSeq((s) => s + 1);
  }, []);

  const handleSelectPongalPreview = useCallback((idx: number) => {
    setPongalPreviewIdx(idx);
    setSeasonBurstSeq((s) => s + 1);
  }, []);

  const handleExitPongalPreview = useCallback(() => {
    setPongalPreviewIdx(null);
  }, []);

  // After Jan 13 (Pongal days), automatically mix New Year 2027 and all 5 Tamil Pongal variants sequentially
  useEffect(() => {
    if (seasonSequence.length <= 1) return;
    const id = window.setInterval(() => {
      setSeasonSeqIdx((prev) => (prev + 1) % seasonSequence.length);
    }, 14_000);
    return () => window.clearInterval(id);
  }, [seasonSequence]);

  // Trigger a celebratory pop burst whenever New Year 2027 enters during the dynamic sequential mix
  useEffect(() => {
    if (seasonSequence.length > 1 && activeSeasonId === 'new_year') {
      setSeasonBurstSeq((s) => s + 1);
    }
  }, [seasonSequence.length, activeSeasonId, seasonSeqIdx]);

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

  // Supabase initial fetch + Realtime subscriptions + 1-second dynamic polling
  useEffect(() => {
    if (!liveSupabase) return;
    const client = getEventClient(config);
    if (!client) return;

    let cancelled = false;
    let inFlight = false;
    const load = async () => {
      if (inFlight || cancelled) return;
      inFlight = true;
      try {
        const snap = await fetchSupabaseSnapshot(config);
        if (snap && !cancelled) setState(snap);
      } catch {
        // Keep current state cleanly if table not yet deployed
      } finally {
        inFlight = false;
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
      .on('postgres_changes', { event: '*', schema: 'public', table: 'submissions' }, () => {
        void load();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'event_incidents' }, () => {
        void load();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'roster_cache' }, () => {
        void load();
      })
      .subscribe();

    // Dynamic 1-second (1000ms) fallback sync so every screen stays live within 1s
    const pollId = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void load();
    }, 1000);

    return () => {
      cancelled = true;
      window.clearInterval(pollId);
      void client.removeChannel(channel);
    };
  }, [config, liveSupabase]);

  // Crisp 250ms authoritative clock heartbeat for instant 1-second rollovers
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(id);
  }, []);

  // Auto-enter frosted snow/ice miniature diorama after 35s of rest/inactivity
  // (never interrupts participants actively answering in Arena or typing in inputs)
  useEffect(() => {
    if (showPreloader || showFrostRest || view === 'arena') return;
    let idleTimer: number | null = null;

    const resetIdle = () => {
      if (idleTimer !== null) window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => {
        const activeTag = document.activeElement?.tagName.toLowerCase();
        if (activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select') {
          resetIdle();
          return;
        }
        setShowFrostRest(true);
      }, 35000);
    };

    const events = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((evt) => window.addEventListener(evt, resetIdle, { passive: true }));
    resetIdle();

    return () => {
      if (idleTimer !== null) window.clearTimeout(idleTimer);
      events.forEach((evt) => window.removeEventListener(evt, resetIdle));
    };
  }, [showPreloader, showFrostRest, view]);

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
        if (!qName) return false;
        const members = Array.isArray(entry.team_members) ? entry.team_members : [];
        const nameMatch =
          entry.display_name.trim().toLowerCase() === qName ||
          entry.display_name.trim().toLowerCase().includes(qName) ||
          members.some((m) => m.trim().toLowerCase().includes(qName));
        if (!nameMatch) return false;

        // If the roster entry carries college/department info, verify it aligns
        const collegeOk =
          !qCollege ||
          !entry.college ||
          entry.college.trim().toLowerCase().includes(qCollege) ||
          qCollege.includes(entry.college.trim().toLowerCase());
        const deptOk =
          !qDept ||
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
        const strippedCols = new Set<string>();
        let triedLowercaseAvatar = false;
        let triedOmitId = false;
        let triedOmitEscape = false;
        let triedResolveRoundFk = false;
        let triedNullRosterFk = false;
        let insertError: { code?: string; message: string; details?: string; hint?: string } | null =
          null;

        const isUuidStr = (val: unknown) =>
          typeof val === 'string' &&
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

        if (!isUuidStr(rowToInsert.id)) {
          delete rowToInsert.id;
          triedOmitId = true;
        }

        for (let attempt = 0; attempt < 8; attempt++) {
          const { data: insertedRow, error } = await client!
            .from('participant_sessions')
            .insert(rowToInsert)
            .select('*')
            .maybeSingle();

          if (!error) {
            if (insertedRow) {
              const saved = normalizeSessionRow(insertedRow as Partial<ParticipantSession>);
              session.id = saved.id;
              session.round_id = saved.round_id;
              session.roster_id = saved.roster_id;
              session.escape_status = saved.escape_status;
              session.avatar_character = saved.avatar_character;
            }
            insertError = null;
            break;
          }

          insertError = error;
          const msg = `${error.message || ''} ${error.details || ''}`;

          // 1. Duplicate (roster_id, round_id) or pkey race — recover existing session cleanly
          if (
            error.code === '23505' ||
            msg.includes('participant_sessions_roster_id_round_id_key') ||
            msg.toLowerCase().includes('duplicate key')
          ) {
            if (msg.includes('participant_sessions_pkey') && !triedOmitId) {
              triedOmitId = true;
              delete rowToInsert.id;
              continue;
            }
            const { data: existingRow } = await client!
              .from('participant_sessions')
              .select('*')
              .eq('roster_id', payload.rosterId)
              .eq('round_id', String(rowToInsert.round_id))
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

          // 2. RLS policy allows INSERT but blocks SELECT on .select('*')
          if (
            error.code === '42501' &&
            msg.toLowerCase().includes('participant_sessions') &&
            attempt === 0
          ) {
            const { error: plainErr } = await client!
              .from('participant_sessions')
              .insert(rowToInsert);
            if (!plainErr) {
              insertError = null;
              break;
            }
            insertError = plainErr;
          }

          // 3. Dynamically strip any missing/unknown optional column (PostgREST PGRST204 or Postgres 42703)
          const pgrstMissing = msg.match(/Could not find the '([^']+)' column/i);
          const pgMissing = msg.match(/column "([^"]+)" of relation/i);
          const missingCol = pgrstMissing?.[1] || pgMissing?.[1];
          if (
            missingCol &&
            !strippedCols.has(missingCol) &&
            missingCol !== 'participant_name' &&
            missingCol !== 'round_id' &&
            missingCol in rowToInsert
          ) {
            strippedCols.add(missingCol);
            delete rowToInsert[missingCol];
            continue;
          }

          // 4. Invalid UUID syntax on id -> let DB default gen_random_uuid() fill it
          if (
            !triedOmitId &&
            (error.code === '22P02' || msg.toLowerCase().includes('invalid input syntax for type uuid')) &&
            typeof rowToInsert.id === 'string' &&
            msg.includes(rowToInsert.id)
          ) {
            triedOmitId = true;
            delete rowToInsert.id;
            continue;
          }

          // 5. Foreign key mismatch on round_id -> resolve canonical DB round UUID by round_number
          if (
            !triedResolveRoundFk &&
            error.code === '23503' &&
            msg.toLowerCase().includes('round_id') &&
            targetRound
          ) {
            triedResolveRoundFk = true;
            const { data: canonicalRound } = await client!
              .from('event_rounds')
              .select('id')
              .eq('round_number', targetRound.round_number)
              .maybeSingle();
            if (canonicalRound?.id && canonicalRound.id !== rowToInsert.round_id) {
              rowToInsert.round_id = canonicalRound.id;
              continue;
            }
          }

          // 6. Foreign key mismatch on roster_id -> retry with null so verified participant can enter
          if (
            !triedNullRosterFk &&
            error.code === '23503' &&
            msg.toLowerCase().includes('roster_id')
          ) {
            triedNullRosterFk = true;
            rowToInsert.roster_id = null;
            continue;
          }

          // 7. Avatar character casing check constraint
          if (
            !triedLowercaseAvatar &&
            msg.includes('participant_sessions_avatar_character_check')
          ) {
            triedLowercaseAvatar = true;
            rowToInsert = {
              ...rowToInsert,
              avatar_character: session.avatar_character.toLowerCase(),
            };
            continue;
          }

          // 8. Escape status check constraint -> let DB column default apply
          if (
            !triedOmitEscape &&
            msg.toLowerCase().includes('escape_status') &&
            (error.code === '23514' || msg.toLowerCase().includes('check constraint'))
          ) {
            triedOmitEscape = true;
            delete rowToInsert.escape_status;
            continue;
          }

          break;
        }

        if (insertError) {
          console.error('[participant_sessions insert failed]', insertError, rowToInsert);
          if (insertError.message.includes('participant_sessions_avatar_character_check')) {
            throw new Error(
              `Selected avatar "${session.avatar_character}" is not enabled yet. Please pick another character or notify an organizer.`
            );
          }
          const detail = insertError.message?.trim();
          const codeTag = insertError.code ? ` (${insertError.code})` : '';
          throw new Error(
            detail
              ? `Unable to start your session: ${detail}${codeTag}. Please notify an event organizer.`
              : 'Unable to start your session right now. Please notify an event organizer.'
          );
        }
      }

      commitState((prev) => ({
        ...prev,
        sessions: [session, ...prev.sessions],
      }));

      setMySessionId(session.id);
      saveMySessionId(session.id);
      setSelectedRoundId(session.round_id);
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
      rawLargeFiles?: Record<string, File>;
      externalLinks?: Record<string, string>;
      autoTimeout: boolean;
      timeTakenSeconds: number;
    }) => {
      const session = state.sessions.find((s) => s.id === params.sessionId);
      const round = state.rounds.find((r) => r.id === params.roundId);
      if (!session) return;

      const finalStatus = params.autoTimeout ? 'trapped_upside_down' : 'escaped_real_world';
      const submittedAt = new Date().toISOString();
      const cleanedLinks: Record<string, string> = {};
      if (params.externalLinks) {
        for (const [k, v] of Object.entries(params.externalLinks)) {
          if (v && v.trim()) cleanedLinks[k] = v.trim();
        }
      }

      const submission: SubmissionRecord = {
        id: makeId('sub'),
        session_id: params.sessionId,
        round_id: params.roundId,
        round_number: round?.round_number ?? 1,
        participant_name: session.participant_name,
        avatar_character: session.avatar_character,
        escape_status: finalStatus,
        answers: params.answers,
        file_urls: Object.values(cleanedLinks),
        file_payloads: params.filePayloads,
        external_links: Object.keys(cleanedLinks).length > 0 ? cleanedLinks : undefined,
        time_taken_seconds: params.timeTakenSeconds,
        drive_synced: false,
        sync_attempts: 0,
        submitted_at: submittedAt,
      };

      // 1. Save submission & lock timing IMMEDIATELY so participants never wait on Drive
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

      // 2. Persist authoritative record & timestamp to Supabase FIRST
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

      // 3. Decoupled background Google Drive & Sheets upload (never blocks participant UI)
      if (config.gdriveWebhookUrl.trim()) {
        const webhookUrl = config.gdriveWebhookUrl.trim();
        const largeFilesMap = params.rawLargeFiles || {};
        void (async () => {
          const uploadedDirectUrls: string[] = [...submission.file_urls];
          const updatedPayloads: Record<string, UploadedFilePayload> = {
            ...params.filePayloads,
          };
          let largeUploadError: string | undefined;

          for (const [qId, rawFile] of Object.entries(largeFilesMap)) {
            if (!rawFile) continue;
            const res = await uploadLargeFileToDriveResumable({
              webhookUrl,
              file: rawFile,
              participantName: submission.participant_name,
              roundNumber: submission.round_number ?? 1,
              onProgress: (pct) => {
                commitState((prev) => ({
                  ...prev,
                  submissions: prev.submissions.map((sub) =>
                    sub.id === submission.id && sub.file_payloads?.[qId]
                      ? {
                          ...sub,
                          file_payloads: {
                            ...sub.file_payloads,
                            [qId]: { ...sub.file_payloads[qId], uploadProgress: pct },
                          },
                        }
                      : sub
                  ),
                }));
              },
            });
            if (res.ok && res.fileUrl) {
              uploadedDirectUrls.push(res.fileUrl);
              if (updatedPayloads[qId]) {
                updatedPayloads[qId] = {
                  ...updatedPayloads[qId],
                  driveFileUrl: res.fileUrl,
                  uploadProgress: 100,
                };
              }
            } else if (!res.ok) {
              largeUploadError = res.error;
            }
          }

          const readySub: SubmissionRecord = {
            ...submission,
            file_urls: Array.from(new Set(uploadedDirectUrls)),
            file_payloads: updatedPayloads,
          };

          const driveRes = await syncSubmissionsToDrive(webhookUrl, [readySub]);
          const mergedUrls = Array.from(
            new Set([
              ...readySub.file_urls,
              ...(driveRes.fileUrlsById?.[submission.id] || []),
            ])
          );

          if (driveRes.ok) {
            commitState((prev) => ({
              ...prev,
              submissions: prev.submissions.map((sub) =>
                sub.id === submission.id
                  ? {
                      ...sub,
                      drive_synced: true,
                      drive_error: largeUploadError,
                      file_urls: mergedUrls,
                      file_payloads: updatedPayloads,
                      sync_attempts: (sub.sync_attempts || 0) + 1,
                    }
                  : sub
              ),
            }));
            if (liveSupabase) {
              const client = getEventClient(config);
              await client
                ?.from('submissions')
                .update({ drive_synced: true, file_urls: mergedUrls })
                .eq('id', submission.id);
            }
          } else {
            commitState((prev) => ({
              ...prev,
              submissions: prev.submissions.map((sub) =>
                sub.id === submission.id
                  ? {
                      ...sub,
                      drive_synced: false,
                      drive_error: driveRes.error || largeUploadError,
                      file_urls: mergedUrls,
                      file_payloads: updatedPayloads,
                      sync_attempts: (sub.sync_attempts || 0) + 1,
                    }
                  : sub
              ),
            }));
          }
        })();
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
        const normalizedMembers = Array.isArray(e.team_members)
          ? e.team_members.map((m) => String(m ?? '').trim()).filter(Boolean)
          : typeof e.team_members === 'string'
            ? String(e.team_members)
                .split(',')
                .map((m) => m.trim())
                .filter(Boolean)
            : [];
        dedupedByRef.set(ref.toUpperCase(), {
          reg_ref: ref,
          // Map any GFORM/non-ONLINE source_type safely to ONSPOT to satisfy Project B's CHECK constraint
          source_type: String(e.source_type ?? '').toUpperCase() === 'ONLINE' ? 'ONLINE' : 'ONSPOT',
          display_name: String(e.display_name ?? ref).trim() || ref,
          email: e.email ? String(e.email).trim() : null,
          college: e.college ? String(e.college).trim() : null,
          team_members: Array.from(new Set(normalizedMembers)),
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

    if (res.syncedIds.length > 0 || (res.errorsById && Object.keys(res.errorsById).length > 0)) {
      commitState((prev) => ({
        ...prev,
        submissions: prev.submissions.map((sub) => {
          if (res.syncedIds.includes(sub.id)) {
            return {
              ...sub,
              drive_synced: true,
              drive_error: undefined,
              sync_attempts: (sub.sync_attempts || 0) + 1,
              file_urls: res.fileUrlsById?.[sub.id] || sub.file_urls,
            };
          }
          if (res.errorsById?.[sub.id]) {
            return {
              ...sub,
              drive_error: res.errorsById[sub.id],
              sync_attempts: (sub.sync_attempts || 0) + 1,
            };
          }
          return sub;
        }),
      }));

      if (liveSupabase && res.syncedIds.length > 0) {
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

      if (res.syncedIds.length > 0) {
        await appendIncident('sync', `Backed up ${res.syncedIds.length} submissions to Google Drive`);
      }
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

  const handleBulkImportQuestions = useCallback(
    async (roundId: string, drafts: ParsedQuestionDraft[], mode: 'append' | 'replace') => {
      const existingForRound = state.questions.filter((q) => q.round_id === roundId);
      const startIndex = mode === 'append' ? existingForRound.length : 0;
      const newRows: RoundQuestion[] = drafts.map((d, idx) => ({
        id: makeId('q'),
        round_id: roundId,
        order_index: startIndex + idx,
        question_type: d.question_type,
        prompt: d.prompt,
        options: d.question_type === 'mcq' ? d.options : [],
        points: d.points,
        is_required: d.is_required,
      }));

      commitState((prev) => ({
        ...prev,
        questions:
          mode === 'replace'
            ? [...prev.questions.filter((q) => q.round_id !== roundId), ...newRows]
            : [...prev.questions, ...newRows],
      }));

      if (liveSupabase) {
        const client = getEventClient(config);
        if (client) {
          if (mode === 'replace') {
            await client.from('round_questions').delete().eq('round_id', roundId);
          }
          if (newRows.length > 0) {
            await client.from('round_questions').upsert(newRows);
          }
        }
      }

      const targetRound = state.rounds.find((r) => r.id === roundId);
      await appendIncident(
        'sync',
        `Imported ${newRows.length} question${newRows.length === 1 ? '' : 's'} into Round ${targetRound?.round_number ?? ''} (${mode})`
      );
    },
    [state.questions, state.rounds, commitState, liveSupabase, config, appendIncident]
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
      {/* Always-Alive Seasonal Ambient Canvas (pointer-events: none, z-index: 0) */}
      <AmbientCanvas
        tensionLevel={view === 'portal' ? 0.14 : tensionLevel}
        intensifyVines={view === 'arena' || view === 'projector'}
        season={activeSeason}
        burstSeq={seasonBurstSeq}
        quietMode={view === 'arena'}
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
            if (!participantIdentity?.rosterId) {
              throw new Error(
                'Your registration link could not be found. Please log out and verify with your Pass ID on the Check-In screen.'
              );
            }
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
              onBulkImportQuestions={handleBulkImportQuestions}
              onDeleteQuestion={handleDeleteQuestion}
              onReorderQuestions={handleReorderQuestions}
              onResetRoundSessions={handleResetRoundSessions}
            />
          )}
        </StaffAuthGate>
      )}

      {view === 'projector' && (
        <StaffAuthGate
          title="Projector Access"
          subtitle=""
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

      {/* Medium-sized floating side timer (admin view only; projector has its main stage clock) */}
      {!showFrostRest &&
        !showPreloader &&
        view === 'admin' &&
        activeRound &&
        (activeRound.status === 'live' || activeRound.status === 'paused') && (
          <FloatingSideTimer
            round={activeRound}
            remainingSeconds={remainingSeconds}
            remainingRatio={remainingRatio}
            tensionLevel={tensionLevel}
            onClick={() => navigate('projector')}
          />
        )}

      {/* Subtle bottom-right Pongal Preview button + Rest Diorama quick trigger */}
      {!showFrostRest && !showPreloader && view !== 'arena' && (
        <div className="fixed bottom-4 right-4 z-30 flex items-center gap-2">
          {pongalPreviewIdx === null ? (
            <button
              type="button"
              onClick={handleTogglePongalPreview}
              title="Preview Tamil Pongal themes"
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-[#FBBF24]/50 bg-[#071322]/85 px-3 font-mono text-[11px] font-medium text-[#FDE68A] shadow-[0_6px_20px_rgba(0,0,0,0.45)] backdrop-blur-md transition-all hover:scale-105 hover:border-[#FBBF24]/80 hover:bg-[#1a1207]/90"
            >
              <Sun className="h-3.5 w-3.5 text-[#FBBF24]" />
              <span>Preview Pongal</span>
            </button>
          ) : (
            <div className="inline-flex h-9 items-center gap-1 rounded-full border border-[#FBBF24]/60 bg-[#1a1207]/90 px-1.5 shadow-[0_6px_20px_rgba(0,0,0,0.5)] backdrop-blur-md">
              <button
                type="button"
                onClick={handleCyclePongalPreview}
                title="Switch to next Pongal day"
                className="inline-flex h-6 cursor-pointer items-center gap-1.5 rounded-full px-2.5 font-mono text-[11px] font-medium text-[#FDE68A] transition-colors hover:bg-[#FBBF24]/20"
              >
                <Sun className="h-3.5 w-3.5" style={{ color: activeSeason.accent }} />
                <span>{activeSeason.label}</span>
              </button>
              <button
                type="button"
                onClick={handleExitPongalPreview}
                title="Exit Pongal preview (back to Auto)"
                aria-label="Exit Pongal preview"
                className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[#FDE68A]/80 transition-colors hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowFrostRest(true)}
            title={`Open ${activeSeason.label} Rest View`}
            aria-label={`Open ${activeSeason.label} Rest View`}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border bg-[#071322]/85 shadow-[0_6px_20px_rgba(0,0,0,0.45)] backdrop-blur-md transition-all hover:scale-105"
            style={{
              borderColor: `${activeSeason.accent}55`,
              color: activeSeason.accent,
            }}
          >
            {activeSeason.id === 'new_year' ? (
              <PartyPopper className="h-4 w-4" />
            ) : isPongalSeason(activeSeason.id) ? (
              <Sun className="h-4 w-4" />
            ) : activeSeason.id === 'hawkins' ? (
              <Sparkles className="h-4 w-4" />
            ) : (
              <Snowflake className="h-4 w-4" />
            )}
          </button>
        </div>
      )}

      {/* Seasonal Interactive Real World vs Upside Down Rest Diorama */}
      {showFrostRest && (
        <FrostDioramaOverlay
          activeRound={activeRound}
          sessions={state.sessions}
          totalQuestions={activeRoundQuestionCount}
          incidents={state.incidents}
          remainingSeconds={remainingSeconds}
          remainingRatio={remainingRatio}
          tensionLevel={tensionLevel}
          showTimer={true}
          season={activeSeason}
          pongalPreviewIdx={pongalPreviewIdx}
          onSelectPongalPreview={handleSelectPongalPreview}
          onExitPongalPreview={handleExitPongalPreview}
          onDismiss={() => setShowFrostRest(false)}
        />
      )}
    </div>
  );
}
