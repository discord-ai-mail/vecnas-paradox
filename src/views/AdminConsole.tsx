import { useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import type { User } from '@supabase/supabase-js';
import {
  ArrowDown,
  ArrowUp,
  Clock,
  CloudUpload,
  LogOut,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings2,
  Square,
  Trash2,
  Tv2,
  Upload,
  X,
} from 'lucide-react';
import {
  type EventRound,
  type ParticipantSession,
  type QuestionType,
  type RoundQuestion,
  type RosterEntry,
  type RuntimeConfig,
  type SubmissionRecord,
} from '../types/event';
import { EVENT_ID, isEventSupabaseConfigured } from '../lib/config';
import { fetchRegistryRoster, getEventClient } from '../lib/supabaseClients';
import { formatClock, makeId } from '../lib/formatters';
import { pickPreferredRound } from '../lib/eventStore';
import { CharacterAvatar, deriveAvatarMood } from '../components/CharacterAvatar';
import { ExitRiftTracker } from '../components/ExitRiftTracker';
import { deriveRoundDisplayState } from '../components/UpsideDownEntities';
import { SetupScriptsDrawer } from '../components/SetupScriptsDrawer';
import { ResponseAnswerCard, ResponsesViewer } from '../components/ResponsesViewer';
import { RoundSchedulePanel } from '../components/RoundSchedulePanel';
import { QuestionImporterPanel } from '../components/QuestionImporterPanel';
import type { ParsedQuestionDraft } from '../lib/questionParser';

interface AdminConsoleProps {
  headUser: User;
  onSignOut: () => Promise<void>;
  onOpenProjector: () => void;
  config: RuntimeConfig;
  rounds: EventRound[];
  questions: RoundQuestion[];
  roster: RosterEntry[];
  sessions: ParticipantSession[];
  submissions: SubmissionRecord[];
  nowMs: number;
  onSaveConfig: (next: RuntimeConfig) => void;
  onSyncRoster: (
    entries: RosterEntry[]
  ) => Promise<{ savedToSupabase: boolean; count: number; error?: string }>;
  onSyncAllToDrive: () => Promise<{ ok: boolean; message: string }>;
  onUpdateRound: (roundId: string, patch: Partial<EventRound>, incidentText?: string) => Promise<void>;
  onUpsertQuestion: (q: RoundQuestion) => Promise<void>;
  onBulkImportQuestions: (
    roundId: string,
    drafts: ParsedQuestionDraft[],
    mode: 'append' | 'replace'
  ) => Promise<void>;
  onDeleteQuestion: (qId: string) => Promise<void>;
  onReorderQuestions: (roundId: string, orderedIds: string[]) => Promise<void>;
  onResetRoundSessions: (roundId: string) => Promise<void>;
}

export function AdminConsole({
  headUser,
  onSignOut,
  onOpenProjector,
  config,
  rounds,
  questions,
  roster,
  sessions,
  submissions,
  nowMs,
  onSaveConfig,
  onSyncRoster,
  onSyncAllToDrive,
  onUpdateRound,
  onUpsertQuestion,
  onBulkImportQuestions,
  onDeleteQuestion,
  onReorderQuestions,
  onResetRoundSessions,
}: AdminConsoleProps) {

  // Admin workspace UI state
  const [activeTab, setActiveTab] = useState<'radar' | 'responses' | 'builder' | 'timer'>('radar');
  const [selectedRoundId, setSelectedRoundId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [inspectedSessionId, setInspectedSessionId] = useState<string | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [confirmResetId, setConfirmResetId] = useState<string | null>(null);

  // Action notices
  const [rosterBusy, setRosterBusy] = useState(false);
  const [driveBusy, setDriveBusy] = useState(false);
  const [showRosterTable, setShowRosterTable] = useState(false);
  const [lastSyncReport, setLastSyncReport] = useState<{
    stats: {
      unifiedEntries: number;
      gformMapped: number;
      onlineEntries: number;
      registrationsMatched: number;
      participantsMatched: number;
      onspotEntries: number;
    };
    savedToSupabase: boolean;
    savedCount: number;
    warnings: string[];
    error?: string;
  } | null>(null);
  const [actionBanner, setActionBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Form builder draft state
  const [editingQ, setEditingQ] = useState<RoundQuestion | null>(null);
  const [newOptionText, setNewOptionText] = useState('');
  const [importerOpen, setImporterOpen] = useState(false);

  // Inline Event DB sign-in state (for separate Event Supabase projects using public.admins RLS)
  const [eventEmail, setEventEmail] = useState('');
  const [eventPassword, setEventPassword] = useState('');
  const [eventAuthBusy, setEventAuthBusy] = useState(false);
  const [eventAuthMsg, setEventAuthMsg] = useState<string | null>(null);

  const activeRound =
    (selectedRoundId && rounds.find((r) => r.id === selectedRoundId)) ||
    pickPreferredRound(rounds) ||
    rounds[0];

  const showBanner = (type: 'ok' | 'err', text: string) => {
    setActionBanner({ type, text });
    if (type === 'ok') {
      window.setTimeout(() => setActionBanner(null), 5000);
    }
  };

  const handleRosterSyncClick = async () => {
    setRosterBusy(true);
    try {
      const { entries, warnings, stats } = await fetchRegistryRoster();
      const saveResult = await onSyncRoster(entries);

      setLastSyncReport({
        stats,
        savedToSupabase: saveResult.savedToSupabase,
        savedCount: saveResult.count,
        warnings,
        error: saveResult.error,
      });
      setShowRosterTable(true);

      if (saveResult.error) {
        showBanner('err', saveResult.error);
      } else if (entries.length === 0) {
        showBanner(
          'err',
          `0 registrations found in AF2K27 Registry for '${EVENT_ID}'. Check Sync Diagnostics below.`
        );
      } else if (warnings.length > 0) {
        showBanner(
          'ok',
          `Saved ${saveResult.count} entries to Supabase (${warnings.length} warning${warnings.length === 1 ? '' : 's'} — see details below).`
        );
      } else {
        showBanner(
          'ok',
          `Saved ${saveResult.count} entries to Event Supabase roster_cache (${stats.onlineEntries} online, ${stats.onspotEntries} on-spot).`
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Roster sync failed.';
      setLastSyncReport({
        stats: {
          unifiedEntries: 0,
          gformMapped: 0,
          onlineEntries: 0,
          registrationsMatched: 0,
          participantsMatched: 0,
          onspotEntries: 0,
        },
        savedToSupabase: false,
        savedCount: 0,
        warnings: [],
        error: msg,
      });
      showBanner('err', msg);
    } finally {
      setRosterBusy(false);
    }
  };

  const handleDriveSyncClick = async () => {
    setDriveBusy(true);
    try {
      const res = await onSyncAllToDrive();
      showBanner(res.ok ? 'ok' : 'err', res.message);
    } finally {
      setDriveBusy(false);
    }
  };

  const handleEventDbSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setEventAuthMsg(null);
    const client = getEventClient(config);
    if (!client) {
      setEventAuthMsg('Event Supabase is not configured.');
      return;
    }
    if (!eventEmail.trim() || !eventPassword) {
      setEventAuthMsg('Enter your Event DB admin email and password.');
      return;
    }
    setEventAuthBusy(true);
    try {
      const { data, error } = await client.auth.signInWithPassword({
        email: eventEmail.trim(),
        password: eventPassword,
      });
      if (error || !data.user) {
        setEventAuthMsg(error?.message || 'Sign-in failed.');
        return;
      }
      setEventPassword('');
      setEventAuthMsg(`Signed in to Event DB as ${data.user.email || data.user.id}. Retrying sync...`);
      await handleRosterSyncClick();
    } catch (err) {
      setEventAuthMsg(err instanceof Error ? err.message : 'Unable to sign in to Event DB.');
    } finally {
      setEventAuthBusy(false);
    }
  };


  // --- Authenticated Command Center Data ---
  const roundQuestions = questions
    .filter((q) => q.round_id === activeRound?.id)
    .sort((a, b) => a.order_index - b.order_index);

  const filteredSessions = sessions
    .filter((s) => !activeRound || s.round_id === activeRound.id)
    .filter((s) =>
      searchQuery.trim()
        ? s.participant_name.toLowerCase().includes(searchQuery.trim().toLowerCase()) ||
          s.avatar_character.toLowerCase().includes(searchQuery.trim().toLowerCase())
        : true
    );

  const remainingRatio = (() => {
    if (!activeRound || activeRound.duration_seconds <= 0) return 1;
    if (activeRound.status === 'closed') return 0;
    if (activeRound.status === 'paused' && typeof activeRound.remaining_on_pause === 'number') {
      return activeRound.remaining_on_pause / activeRound.duration_seconds;
    }
    if (activeRound.status === 'live' && activeRound.end_time) {
      const rem = Math.max(0, (new Date(activeRound.end_time).getTime() - nowMs) / 1000);
      return rem / activeRound.duration_seconds;
    }
    return 1;
  })();

  const remainingSecDisplay = (() => {
    if (!activeRound) return 0;
    if (activeRound.status === 'paused' && typeof activeRound.remaining_on_pause === 'number') {
      return activeRound.remaining_on_pause;
    }
    if (activeRound.status === 'closed') return 0;
    if (activeRound.status === 'live' && activeRound.end_time) {
      return Math.max(0, Math.ceil((new Date(activeRound.end_time).getTime() - nowMs) / 1000));
    }
    return activeRound.duration_seconds;
  })();

  const activeRoundSessions = activeRound
    ? sessions.filter((s) => s.round_id === activeRound.id)
    : sessions;
  const allRoundSessionsResolved =
    activeRoundSessions.length > 0 &&
    activeRoundSessions.every(
      (s) =>
        s.escape_status === 'escaped_real_world' ||
        s.escape_status === 'trapped_upside_down'
    );
  const roundDisplayState = deriveRoundDisplayState(activeRound?.status, remainingSecDisplay, {
    allResolved: allRoundSessionsResolved,
    hasParticipants: activeRoundSessions.length > 0,
  });

  const groups = [
    { key: 'in_lobby', label: 'In Lobby', items: filteredSessions.filter((s) => s.escape_status === 'in_lobby') },
    { key: 'running', label: 'Running', items: filteredSessions.filter((s) => s.escape_status === 'running') },
    {
      key: 'escaped_real_world',
      label: 'Escaped',
      items: filteredSessions.filter((s) => s.escape_status === 'escaped_real_world'),
    },
    {
      key: 'trapped_upside_down',
      label: 'Trapped',
      items: filteredSessions.filter((s) => s.escape_status === 'trapped_upside_down'),
    },
  ];

  const unsyncedCount = submissions.filter((s) => !s.drive_synced).length;
  const inspectedSession = sessions.find((s) => s.id === inspectedSessionId) || null;
  const inspectedSubmission = inspectedSession
    ? submissions.find((sub) => sub.session_id === inspectedSession.id) || null
    : null;

  const startNewQuestion = () => {
    if (!activeRound) return;
    setEditingQ({
      id: makeId('q'),
      round_id: activeRound.id,
      order_index: roundQuestions.length,
      question_type: 'short_text',
      prompt: '',
      options: [],
      points: 10,
      is_required: true,
    });
    setNewOptionText('');
  };

  const saveEditingQuestion = async () => {
    if (!editingQ || !editingQ.prompt.trim()) return;
    await onUpsertQuestion({
      ...editingQ,
      prompt: editingQ.prompt.trim(),
      options: editingQ.question_type === 'mcq' ? editingQ.options.filter(Boolean) : [],
    });
    setEditingQ(null);
  };

  const moveQuestion = async (index: number, delta: number) => {
    if (!activeRound) return;
    const target = index + delta;
    if (target < 0 || target >= roundQuestions.length) return;
    const ids = roundQuestions.map((q) => q.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(target, 0, moved);
    await onReorderQuestions(activeRound.id, ids);
  };

  // --- Rift Controller Handlers ---
  const handleOpenRiftNow = async () => {
    if (!activeRound) return;
    const startIso = new Date().toISOString();
    const endIso = new Date(Date.now() + activeRound.duration_seconds * 1000).toISOString();
    await onUpdateRound(
      activeRound.id,
      {
        status: 'live',
        start_time: startIso,
        end_time: endIso,
        remaining_on_pause: null,
      },
      `Round ${activeRound.round_number} rift opened (${formatClock(activeRound.duration_seconds)})`
    );
  };

  const handleExtendTwoMins = async () => {
    if (!activeRound) return;
    const addSec = 120;
    if (activeRound.status === 'paused') {
      await onUpdateRound(
        activeRound.id,
        {
          duration_seconds: activeRound.duration_seconds + addSec,
          remaining_on_pause: (activeRound.remaining_on_pause ?? 0) + addSec,
        },
        `Head extended Round ${activeRound.round_number} by +2:00`
      );
      return;
    }
    const baseEnd = activeRound.end_time
      ? Math.max(Date.now(), new Date(activeRound.end_time).getTime())
      : Date.now() + activeRound.duration_seconds * 1000;
    await onUpdateRound(
      activeRound.id,
      {
        duration_seconds: activeRound.duration_seconds + addSec,
        end_time: new Date(baseEnd + addSec * 1000).toISOString(),
      },
      `Head extended Round ${activeRound.round_number} by +2:00`
    );
  };

  const handlePauseResume = async () => {
    if (!activeRound) return;
    if (activeRound.status === 'live') {
      const rem = activeRound.end_time
        ? Math.max(0, Math.ceil((new Date(activeRound.end_time).getTime() - Date.now()) / 1000))
        : activeRound.duration_seconds;
      await onUpdateRound(
        activeRound.id,
        { status: 'paused', remaining_on_pause: rem },
        `Round ${activeRound.round_number} paused at ${formatClock(rem)}`
      );
    } else if (activeRound.status === 'paused') {
      const rem = activeRound.remaining_on_pause ?? activeRound.duration_seconds;
      await onUpdateRound(
        activeRound.id,
        {
          status: 'live',
          end_time: new Date(Date.now() + rem * 1000).toISOString(),
          remaining_on_pause: null,
        },
        `Round ${activeRound.round_number} resumed (${formatClock(rem)} left)`
      );
    }
  };

  const handleForceClose = async () => {
    if (!activeRound) return;
    await onUpdateRound(
      activeRound.id,
      {
        status: 'closed',
        end_time: new Date().toISOString(),
        remaining_on_pause: 0,
      },
      `Round ${activeRound.round_number} rift force-closed by Head`
    );
  };

  return (
    <main className="relative z-10 mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header Row */}
      <div className="flex flex-col justify-between gap-4 border-b border-white/10 pb-5 lg:flex-row lg:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#F8FAFC]">
            Head Command Center
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenProjector}
            className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg border border-[#00F0FF]/40 bg-[#00F0FF]/10 px-3.5 py-2 text-xs font-medium text-[#00F0FF] hover:bg-[#00F0FF]/20"
          >
            <Tv2 className="h-3.5 w-3.5" />
            Open Projector
          </button>
          <button
            type="button"
            onClick={() => setSetupOpen(true)}
            className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg border border-white/15 bg-[#0A101A] px-3.5 py-2 text-xs font-medium text-[#F8FAFC] hover:border-white/30"
          >
            <Settings2 className="h-3.5 w-3.5" />
            Setup &amp; Scripts
          </button>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg border border-white/15 bg-[#0A101A] px-3.5 py-2 text-xs font-medium text-[#CBD5E1] hover:border-[#E71D36]/50 hover:text-[#E71D36]"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </div>

      {/* Inline Action Banner */}
      {actionBanner && (
        <div
          className={`mt-4 flex items-start justify-between gap-3 rounded-lg border px-4 py-2.5 text-xs ${
            actionBanner.type === 'ok'
              ? 'border-[#00F0FF]/40 bg-[#00F0FF]/10 text-[#00F0FF]'
              : 'border-[#E71D36]/40 bg-[#E71D36]/10 text-[#FCA5A5]'
          }`}
        >
          <span className="leading-relaxed">{actionBanner.text}</span>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            aria-label="Dismiss notice"
            className="shrink-0 cursor-pointer opacity-75 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Primary Tab Bar + Round Selector */}
      <div className="mt-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="inline-flex flex-wrap rounded-lg border border-white/10 bg-[#0A101A] p-1">
          {[
            { id: 'radar', label: 'Live Radar' },
            { id: 'responses', label: `Responses (${submissions.length})` },
            { id: 'builder', label: 'Dynamic Form Builder' },
            { id: 'timer', label: 'Time & Rift Controller' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() =>
                setActiveTab(tab.id as 'radar' | 'responses' | 'builder' | 'timer')
              }
              className={`cursor-pointer whitespace-nowrap rounded-md px-3.5 py-2 text-xs font-medium transition-colors ${
                activeTab === tab.id
                  ? 'bg-[#101927] text-[#F8FAFC]'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`mr-1 font-mono text-[11px] font-semibold uppercase tracking-[0.16em] ${
              activeRound?.status === 'live'
                ? 'text-[#E71D36]'
                : activeRound?.status === 'paused'
                  ? 'text-[#00F0FF]'
                  : activeRound?.status === 'closed'
                    ? 'text-[#FCA5A5]'
                    : 'text-[#94A3B8]'
            }`}
          >
            {activeRound?.status === 'live'
              ? 'Gate Open'
              : activeRound?.status === 'paused'
                ? 'Gate Frozen'
                : activeRound?.status === 'closed'
                  ? 'Gate Closed'
                  : 'Gate Sealed'}
          </span>
          {rounds.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setSelectedRoundId(r.id)}
              className={`cursor-pointer whitespace-nowrap rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors ${
                activeRound?.id === r.id
                  ? 'border-[#00F0FF]/50 bg-[#101927] text-[#F8FAFC]'
                  : 'border-white/10 bg-[#0A101A] text-[#94A3B8] hover:text-white'
              }`}
            >
              Round {r.round_number} · {r.status}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: LIVE RADAR */}
      {activeTab === 'radar' && (
        <section className="mt-6 space-y-6">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#64748B]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter participants..."
                className="w-full rounded-lg border border-white/15 bg-[#0A101A] py-2 pl-9 pr-3 text-sm text-[#F8FAFC] placeholder-[#64748B] focus:border-[#00F0FF] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setShowRosterTable((prev) => !prev)}
                className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg border border-white/15 bg-[#0A101A] px-3.5 py-2 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-white/30 hover:text-white"
              >
                {showRosterTable ? 'Hide Roster' : `View Roster (${roster.length})`}
              </button>
              <button
                type="button"
                disabled={rosterBusy}
                onClick={() => void handleRosterSyncClick()}
                className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg border border-[#00F0FF]/40 bg-[#00F0FF]/10 px-4 py-2 text-xs font-medium text-[#00F0FF] transition-colors hover:bg-[#00F0FF]/20 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${rosterBusy ? 'animate-spin' : ''}`} />
                Sync AF2K27 Roster ({roster.length})
              </button>
              <button
                type="button"
                disabled={driveBusy}
                onClick={() => void handleDriveSyncClick()}
                className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg border border-white/15 bg-[#0A101A] px-4 py-2 text-xs font-medium text-[#F8FAFC] transition-colors hover:border-white/30 disabled:opacity-50"
              >
                <CloudUpload className="h-3.5 w-3.5" />
                Sync All to Drive ({unsyncedCount})
              </button>
            </div>
          </div>

          {lastSyncReport && (
            <div className="rounded-xl border border-white/10 bg-[#0A101A]/95 p-5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                <span className="font-display text-sm font-semibold text-[#F8FAFC]">
                  Last Roster Sync Diagnostics
                </span>
                <span
                  className={`font-mono ${
                    lastSyncReport.error
                      ? 'text-[#E71D36]'
                      : lastSyncReport.savedToSupabase
                        ? 'text-[#00F0FF]'
                        : 'text-[#F59E0B]'
                  }`}
                >
                  {lastSyncReport.error
                    ? 'Save Blocked / Error'
                    : lastSyncReport.savedToSupabase
                      ? `Saved ${lastSyncReport.savedCount} rows to Supabase`
                      : 'Local cache only'}
                </span>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-[#CBD5E1] tabular-nums">
                <span>
                  Unified view:{' '}
                  <strong className="font-mono text-[#00F0FF]">
                    {lastSyncReport.stats.unifiedEntries}
                  </strong>
                </span>
                <span>
                  Online:{' '}
                  <strong className="font-mono text-[#F8FAFC]">
                    {lastSyncReport.stats.onlineEntries}
                  </strong>
                </span>
                <span>
                  On-spot / GForm:{' '}
                  <strong className="font-mono text-[#F8FAFC]">
                    {lastSyncReport.stats.onspotEntries}
                  </strong>
                </span>
                {lastSyncReport.stats.gformMapped > 0 && (
                  <span>
                    GForm → On-spot:{' '}
                    <strong className="font-mono text-[#FDE047]">
                      {lastSyncReport.stats.gformMapped}
                    </strong>
                  </span>
                )}
                <span>
                  Registrations joined:{' '}
                  <strong className="font-mono text-[#F8FAFC]">
                    {lastSyncReport.stats.registrationsMatched}
                  </strong>
                </span>
                <span>
                  Participants joined:{' '}
                  <strong className="font-mono text-[#F8FAFC]">
                    {lastSyncReport.stats.participantsMatched}
                  </strong>
                </span>
              </div>

              {lastSyncReport.error && (
                <div className="mt-3 space-y-3">
                  <p className="rounded-lg border border-[#E71D36]/40 bg-[#E71D36]/10 px-3 py-2 font-mono text-[11px] text-[#FCA5A5]">
                    {lastSyncReport.error}
                  </p>

                  {/auth\.uid\(\): NULL|row-level security|permission denied|unauthorized/i.test(
                    lastSyncReport.error
                  ) && (
                    <form
                      onSubmit={(e) => void handleEventDbSignIn(e)}
                      className="rounded-lg border border-white/10 bg-[#050508] p-3.5"
                    >
                      <p className="text-xs font-medium text-[#F8FAFC]">
                        Sign in to your Event Supabase Admin Account
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#94A3B8]">
                        Required so your Event DB session satisfies the <code className="font-mono text-[#CBD5E1]">public.admins</code> RLS policy.
                      </p>
                      <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
                        <input
                          type="email"
                          required
                          value={eventEmail}
                          onChange={(e) => setEventEmail(e.target.value)}
                          placeholder="Event DB email"
                          className="rounded-md border border-white/15 bg-[#0A101A] px-3 py-2 text-xs text-[#F8FAFC] placeholder-[#64748B] focus:border-[#00F0FF] focus:outline-none"
                        />
                        <input
                          type="password"
                          required
                          value={eventPassword}
                          onChange={(e) => setEventPassword(e.target.value)}
                          placeholder="Event DB password"
                          className="rounded-md border border-white/15 bg-[#0A101A] px-3 py-2 text-xs text-[#F8FAFC] placeholder-[#64748B] focus:border-[#00F0FF] focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={eventAuthBusy}
                          className="cursor-pointer rounded-md bg-[#00F0FF] px-4 py-2 text-xs font-semibold text-[#050508] hover:bg-[#38f4ff] disabled:opacity-50"
                        >
                          {eventAuthBusy ? 'Signing in...' : 'Sign In & Sync'}
                        </button>
                      </div>
                      {eventAuthMsg && (
                        <p className="mt-2 text-[11px] text-[#00F0FF]">{eventAuthMsg}</p>
                      )}
                    </form>
                  )}
                </div>
              )}

              {lastSyncReport.warnings.length > 0 && (
                <div className="mt-3 space-y-1 text-[11px] text-[#FCD34D]">
                  {lastSyncReport.warnings.map((w, i) => (
                    <p key={i}>• {w}</p>
                  ))}
                </div>
              )}
            </div>
          )}

          {showRosterTable && (
            <div className="overflow-hidden rounded-xl border border-white/10 bg-[#0A101A]/95">
              <div className="flex items-center justify-between border-b border-white/10 px-5 py-3">
                <h2 className="font-display text-sm font-semibold text-[#F8FAFC]">
                  Synced Roster Cache ({roster.length})
                </h2>
                <span className="font-mono text-[11px] text-[#94A3B8]">
                  {isEventSupabaseConfigured(config) ? 'roster_cache (Supabase)' : 'Local browser cache'}
                </span>
              </div>
              {roster.length === 0 ? (
                <p className="px-5 py-8 text-center text-xs text-[#64748B]">
                  No roster records cached yet. Click &ldquo;Sync AF2K27 Roster&rdquo; to pull entries.
                </p>
              ) : (
                <div className="max-h-72 overflow-x-auto overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 border-b border-white/10 bg-[#050508] text-[#94A3B8]">
                      <tr>
                        <th className="px-4 py-2.5 font-medium">Ref Code</th>
                        <th className="px-4 py-2.5 font-medium">Source</th>
                        <th className="px-4 py-2.5 font-medium">Display Name</th>
                        <th className="px-4 py-2.5 font-medium">Email</th>
                        <th className="px-4 py-2.5 font-medium">College</th>
                        <th className="px-4 py-2.5 font-medium">Members</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5 text-[#CBD5E1]">
                      {roster.map((r) => (
                        <tr key={r.id} className="hover:bg-white/[0.03]">
                          <td className="px-4 py-2.5 font-mono text-[#00F0FF]">{r.reg_ref}</td>
                          <td className="px-4 py-2.5">{r.source_type}</td>
                          <td className="px-4 py-2.5 font-medium text-[#F8FAFC]">
                            {r.display_name}
                          </td>
                          <td className="px-4 py-2.5">{r.email || '—'}</td>
                          <td className="px-4 py-2.5">{r.college || '—'}</td>
                          <td className="px-4 py-2.5">
                            {Array.isArray(r.team_members) && r.team_members.length > 0
                              ? r.team_members.join(', ')
                              : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Dynamic Live Rift Capture Stage (same non-looping Vecna / Demodog / Mind Flayer flow as Projector & Lobby!) */}
          <ExitRiftTracker
            sessions={activeRoundSessions}
            totalQuestions={roundQuestions.length}
            remainingRatio={remainingRatio}
            isLive={Boolean(roundDisplayState.isActive || roundDisplayState.phase === 'paused')}
            gateState={roundDisplayState.gateState}
            compact
          />

          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
            {groups.map((grp) => (
              <div
                key={grp.key}
                className="rounded-xl border border-white/10 bg-[#0A101A]/90 p-5"
              >
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <h2 className="font-display text-sm font-semibold text-[#F8FAFC]">
                    {grp.label}
                  </h2>
                  <span className="font-mono text-xs tabular-nums text-[#94A3B8]">
                    {grp.items.length}
                  </span>
                </div>
                <div className="mt-4">
                  {grp.items.length === 0 ? (
                    <p className="py-6 text-center text-xs text-[#64748B]">No participants</p>
                  ) : (
                    <div className="grid grid-cols-3 gap-3">
                      {grp.items.map((s) => {
                        const mood = deriveAvatarMood({
                          escapeStatus: s.escape_status,
                          remainingRatio,
                          idleHesitation: s.idle_hesitation,
                          isLive: roundDisplayState.isActive,
                        });
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => setInspectedSessionId(s.id)}
                            className="flex cursor-pointer flex-col items-center rounded-lg p-1.5 transition-colors hover:bg-white/5"
                          >
                            <CharacterAvatar
                              character={s.avatar_character}
                              mood={mood}
                              size={34}
                              label={s.participant_name}
                              sublabel={`${s.answered_count}/${roundQuestions.length}`}
                            />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TAB 1B: CLEAN RESPONSES VIEWER (FORM / BY QUESTION / TABLE) */}
      {activeTab === 'responses' && (
        <ResponsesViewer
          rounds={rounds}
          activeRound={activeRound}
          questions={questions}
          sessions={sessions}
          submissions={submissions}
          driveBusy={driveBusy}
          onSyncAllToDrive={handleDriveSyncClick}
          onInspectSession={(sid) => setInspectedSessionId(sid)}
        />
      )}

      {/* TAB 2: DYNAMIC FORM BUILDER */}
      {activeTab === 'builder' && activeRound && (
        <section className="mt-6 space-y-6">
          {/* Round metadata editor */}
          <div className="grid gap-4 rounded-xl border border-white/10 bg-[#0A101A]/90 p-5 sm:grid-cols-2">
            <div>
              <label htmlFor="round-title" className="block text-xs font-medium text-[#CBD5E1]">
                Round {activeRound.round_number} Title
              </label>
              <input
                id="round-title"
                type="text"
                value={activeRound.title}
                onChange={(e) => void onUpdateRound(activeRound.id, { title: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-white/15 bg-[#050508] px-3.5 py-2 text-sm text-[#F8FAFC] focus:border-[#00F0FF] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="round-purpose" className="block text-xs font-medium text-[#CBD5E1]">
                Purpose / Subtitle
              </label>
              <input
                id="round-purpose"
                type="text"
                value={activeRound.purpose_type}
                onChange={(e) =>
                  void onUpdateRound(activeRound.id, { purpose_type: e.target.value })
                }
                placeholder="e.g. Cipher Relay, Hawkins Lab Quiz, Final Escape"
                className="mt-1.5 w-full rounded-lg border border-white/15 bg-[#050508] px-3.5 py-2 text-sm text-[#F8FAFC] placeholder-[#64748B] focus:border-[#00F0FF] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-[#94A3B8]">
              {roundQuestions.length} prompt{roundQuestions.length === 1 ? '' : 's'} in Round{' '}
              {activeRound.round_number}
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setImporterOpen((prev) => !prev)}
                className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#00F0FF]/40 bg-[#00F0FF]/10 px-4 py-2 text-xs font-medium text-[#00F0FF] transition-colors hover:bg-[#00F0FF]/20"
              >
                <Upload className="h-4 w-4" />
                Import (.txt / .csv / .json / .tson)
              </button>
              <button
                type="button"
                onClick={startNewQuestion}
                className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#00F0FF] px-4 py-2 text-xs font-semibold text-[#050508] transition-colors hover:bg-[#38f4ff]"
              >
                <Plus className="h-4 w-4" />
                Add Question
              </button>
            </div>
          </div>

          {importerOpen && (
            <QuestionImporterPanel
              roundNumber={activeRound.round_number}
              existingCount={roundQuestions.length}
              onClose={() => setImporterOpen(false)}
              onImport={async (drafts, mode) => {
                await onBulkImportQuestions(activeRound.id, drafts, mode);
                showBanner(
                  'ok',
                  `Imported ${drafts.length} question${drafts.length === 1 ? '' : 's'} into Round ${activeRound.round_number} (${mode}).`
                );
              }}
            />
          )}

          {/* Question editor card */}
          {editingQ && (
            <div className="space-y-4 rounded-xl border border-[#00F0FF]/40 bg-[#101927] p-6">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-semibold text-[#F8FAFC]">
                  {roundQuestions.some((q) => q.id === editingQ.id) ? 'Edit Question' : 'New Question'}
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingQ(null)}
                  className="cursor-pointer text-[#94A3B8] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs text-[#CBD5E1]">Type</label>
                  <select
                    value={editingQ.question_type}
                    onChange={(e) =>
                      setEditingQ({
                        ...editingQ,
                        question_type: e.target.value as QuestionType,
                      })
                    }
                    className="mt-1.5 w-full rounded-lg border border-white/15 bg-[#050508] px-3 py-2 text-sm text-[#F8FAFC] focus:border-[#00F0FF] focus:outline-none"
                  >
                    <option value="mcq">Multiple Choice (MCQ)</option>
                    <option value="short_text">Short Text</option>
                    <option value="long_text">Long Text</option>
                    <option value="cipher">Cipher Code</option>
                    <option value="file_upload">File Upload</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-[#CBD5E1]">Points</label>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    value={editingQ.points}
                    onChange={(e) =>
                      setEditingQ({ ...editingQ, points: Number(e.target.value) || 0 })
                    }
                    className="mt-1.5 w-full rounded-lg border border-white/15 bg-[#050508] px-3 py-2 font-mono text-sm text-[#F8FAFC] focus:border-[#00F0FF] focus:outline-none"
                  />
                </div>

                <label className="flex cursor-pointer items-end gap-2 pb-2 text-sm text-[#CBD5E1]">
                  <input
                    type="checkbox"
                    checked={editingQ.is_required}
                    onChange={(e) =>
                      setEditingQ({ ...editingQ, is_required: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#00F0FF]"
                  />
                  Required prompt
                </label>
              </div>

              <div>
                <label className="block text-xs text-[#CBD5E1]">Prompt</label>
                <textarea
                  rows={2}
                  value={editingQ.prompt}
                  onChange={(e) => setEditingQ({ ...editingQ, prompt: e.target.value })}
                  placeholder="Write the question or puzzle prompt..."
                  className="mt-1.5 w-full rounded-lg border border-white/15 bg-[#050508] px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder-[#64748B] focus:border-[#00F0FF] focus:outline-none"
                />
              </div>

              {editingQ.question_type === 'mcq' && (
                <div className="space-y-2.5">
                  <label className="block text-xs text-[#CBD5E1]">Answer Options</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newOptionText}
                      onChange={(e) => setNewOptionText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          if (newOptionText.trim()) {
                            setEditingQ({
                              ...editingQ,
                              options: [...editingQ.options, newOptionText.trim()],
                            });
                            setNewOptionText('');
                          }
                        }
                      }}
                      placeholder="Add option and press Enter"
                      className="flex-1 rounded-lg border border-white/15 bg-[#050508] px-3 py-2 text-sm text-[#F8FAFC] focus:border-[#00F0FF] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!newOptionText.trim()) return;
                        setEditingQ({
                          ...editingQ,
                          options: [...editingQ.options, newOptionText.trim()],
                        });
                        setNewOptionText('');
                      }}
                      className="cursor-pointer rounded-lg border border-white/15 bg-[#0A101A] px-3.5 py-2 text-xs text-[#F8FAFC] hover:border-white/30"
                    >
                      Add
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {editingQ.options.map((opt, idx) => (
                      <div
                        key={`${opt}-${idx}`}
                        className="flex items-center justify-between rounded-md border border-white/10 bg-[#050508] px-3 py-1.5 text-xs text-[#CBD5E1]"
                      >
                        <span>
                          {String.fromCharCode(65 + idx)}. {opt}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingQ({
                              ...editingQ,
                              options: editingQ.options.filter((_, i) => i !== idx),
                            })
                          }
                          className="cursor-pointer text-[#94A3B8] hover:text-[#E71D36]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingQ(null)}
                  className="cursor-pointer rounded-lg border border-white/15 px-4 py-2 text-xs text-[#CBD5E1] hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!editingQ.prompt.trim()}
                  onClick={() => void saveEditingQuestion()}
                  className="cursor-pointer rounded-lg bg-[#00F0FF] px-5 py-2 text-xs font-semibold text-[#050508] disabled:opacity-45"
                >
                  Save Question
                </button>
              </div>
            </div>
          )}

          {/* Question List */}
          {roundQuestions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 bg-[#0A101A]/75 p-10 text-center">
              <p className="font-display text-lg font-semibold text-[#F8FAFC]">
                Round {activeRound.round_number} is blank
              </p>
              <p className="mt-1.5 text-sm text-[#94A3B8]">
                Click &ldquo;Add Question&rdquo; above to build MCQs, cipher codes, text prompts, or
                file uploads. Changes appear instantly in the Participant Arena.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-white/10 rounded-xl border border-white/10 bg-[#0A101A]/90">
              {roundQuestions.map((q, idx) => (
                <div
                  key={q.id}
                  className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs text-[#94A3B8]">
                      <span className="font-mono tabular-nums">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span>·</span>
                      <span className="uppercase">{q.question_type.replace('_', ' ')}</span>
                      <span>·</span>
                      <span className="tabular-nums">{q.points} pts</span>
                      {q.is_required && (
                        <>
                          <span>·</span>
                          <span className="text-[#E71D36]">Required</span>
                        </>
                      )}
                    </div>
                    <p className="mt-1 text-sm font-medium text-[#F8FAFC]">{q.prompt}</p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => void moveQuestion(idx, -1)}
                      className="cursor-pointer rounded-md p-2 text-[#94A3B8] hover:bg-white/5 hover:text-white disabled:opacity-30"
                      aria-label="Move up"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === roundQuestions.length - 1}
                      onClick={() => void moveQuestion(idx, 1)}
                      className="cursor-pointer rounded-md p-2 text-[#94A3B8] hover:bg-white/5 hover:text-white disabled:opacity-30"
                      aria-label="Move down"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingQ(q)}
                      className="cursor-pointer rounded-md border border-white/10 px-3 py-1.5 text-xs text-[#CBD5E1] hover:border-white/30 hover:text-white"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteQuestion(q.id)}
                      className="cursor-pointer rounded-md p-2 text-[#94A3B8] hover:bg-[#E71D36]/10 hover:text-[#E71D36]"
                      aria-label="Delete question"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 3: TIME & RIFT CONTROLLER */}
      {activeTab === 'timer' && activeRound && (
        <section className="mt-6 grid gap-6 lg:grid-cols-12">
          {/* Live Clock & Instant Controls */}
          <div className="space-y-6 rounded-xl border border-white/10 bg-[#0A101A]/95 p-6 lg:col-span-7">
            <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-5">
              <div>
                <p className="text-xs text-[#94A3B8]">
                  Round {activeRound.round_number} ·{' '}
                  <span
                    style={{
                      color:
                        roundDisplayState.phase === 'completed'
                          ? '#34D399'
                          : roundDisplayState.phase === 'ended'
                            ? '#FB7185'
                            : roundDisplayState.phase === 'paused'
                              ? '#FCD34D'
                              : '#00F0FF',
                    }}
                  >
                    {roundDisplayState.label.toUpperCase()}
                  </span>
                </p>
                <h2 className="mt-1 font-display text-2xl font-bold text-[#F8FAFC]">
                  {activeRound.title}
                </h2>
              </div>
              <div className="flex items-center gap-2 font-mono text-4xl font-bold tabular-nums text-[#00F0FF]">
                <Clock className="h-6 w-6" />
                {formatClock(remainingSecDisplay)}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <button
                type="button"
                onClick={() => void handleOpenRiftNow()}
                className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#00F0FF] px-4 py-3 text-xs font-semibold text-[#050508] transition-colors hover:bg-[#38f4ff]"
              >
                <Play className="h-4 w-4" />
                Open Rift Now
              </button>
              <button
                type="button"
                onClick={() => void handleExtendTwoMins()}
                className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#F59E0B]/50 bg-[#F59E0B]/12 px-4 py-3 text-xs font-semibold text-[#FCD34D] transition-colors hover:bg-[#F59E0B]/20"
              >
                +2 Mins Extend
              </button>
              <button
                type="button"
                disabled={activeRound.status !== 'live' && activeRound.status !== 'paused'}
                onClick={() => void handlePauseResume()}
                className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-white/20 bg-[#101927] px-4 py-3 text-xs font-semibold text-[#F8FAFC] transition-colors hover:border-white/40 disabled:opacity-40"
              >
                {activeRound.status === 'paused' ? (
                  <>
                    <Play className="h-4 w-4" />
                    Resume
                  </>
                ) : (
                  <>
                    <Pause className="h-4 w-4" />
                    Pause
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => void handleForceClose()}
                className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#E71D36] px-4 py-3 text-xs font-semibold text-white transition-colors hover:bg-[#c8182e]"
              >
                <Square className="h-3.5 w-3.5" />
                Force Close Rift
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-white/10 pt-4">

              {confirmResetId === activeRound.id ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-[#E71D36]">Clear round sessions?</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await onResetRoundSessions(activeRound.id);
                      setConfirmResetId(null);
                      showBanner('ok', `Cleared Round ${activeRound.round_number} sessions.`);
                    }}
                    className="cursor-pointer rounded-md bg-[#E71D36] px-3 py-1 text-xs font-medium text-white"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResetId(null)}
                    className="cursor-pointer rounded-md border border-white/15 px-3 py-1 text-xs text-[#CBD5E1]"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmResetId(activeRound.id)}
                  className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[#94A3B8] hover:text-[#E71D36]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset round sessions
                </button>
              )}
            </div>
          </div>

          {/* Friendly Schedule & Duration Builder */}
          <RoundSchedulePanel
            round={activeRound}
            nowMs={nowMs}
            onSaveSchedule={onUpdateRound}
            onNotice={showBanner}
          />
        </section>
      )}

      {/* Participant Response Inspector Slide-over */}
      {inspectedSession &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex justify-end bg-black/65 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label={`Responses for ${inspectedSession.participant_name}`}
            onClick={(e) => {
              if (e.target === e.currentTarget) setInspectedSessionId(null);
            }}
          >
            <div className="flex h-full w-full max-w-xl flex-col border-l border-white/10 bg-[#0A101A]">
              <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
                <div className="flex items-center gap-3">
                  <CharacterAvatar
                    character={inspectedSession.avatar_character}
                    mood={deriveAvatarMood({
                      escapeStatus: inspectedSession.escape_status,
                      remainingRatio,
                      idleHesitation: inspectedSession.idle_hesitation,
                      isLive: roundDisplayState.isActive,
                    })}
                    size={34}
                  />
                  <div>
                    <h3 className="font-display text-base font-semibold text-[#F8FAFC]">
                      {inspectedSession.participant_name}
                    </h3>
                    <p className="text-xs text-[#94A3B8]">
                      {inspectedSession.avatar_character} ·{' '}
                      {inspectedSession.escape_status.replace(/_/g, ' ')}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectedSessionId(null)}
                  aria-label="Close inspector"
                  className="cursor-pointer rounded-lg p-2 text-[#94A3B8] hover:bg-white/5 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-6">
              {!inspectedSubmission ? (
                <p className="text-sm text-[#94A3B8]">
                  No final submission recorded yet ({inspectedSession.answered_count} /{' '}
                  {roundQuestions.length} answered in progress).
                </p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-[#94A3B8]">
                    <span>
                      Time taken:{' '}
                      <span className="font-mono text-[#F8FAFC]">
                        {formatClock(inspectedSubmission.time_taken_seconds)}
                      </span>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Drive backup:{' '}
                      <span
                        className={
                          inspectedSubmission.drive_synced ? 'text-[#00F0FF]' : 'text-[#F59E0B]'
                        }
                      >
                        {inspectedSubmission.drive_synced ? 'Synced' : 'Pending'}
                      </span>
                    </span>
                  </div>

                  <div className="space-y-3">
                    {Array.from(
                      new Set([
                        ...Object.keys(inspectedSubmission.answers || {}),
                        ...Object.keys(inspectedSubmission.file_payloads || {}),
                        ...Object.keys(inspectedSubmission.external_links || {}),
                      ])
                    ).map((qId) => {
                      const qObj = questions.find((q) => q.id === qId);
                      return (
                        <ResponseAnswerCard
                          key={qId}
                          question={qObj}
                          questionId={qId}
                          answerValue={inspectedSubmission.answers?.[qId] ?? ''}
                          filePayload={inspectedSubmission.file_payloads?.[qId]}
                          externalLink={inspectedSubmission.external_links?.[qId]}
                          driveUrls={
                            qObj?.question_type === 'file_upload' ||
                            Boolean(inspectedSubmission.file_payloads?.[qId])
                              ? inspectedSubmission.file_urls
                              : undefined
                          }
                          compact
                        />
                      );
                    })}
                  </div>
                </>
              )}
            </div>
            </div>
          </div>,
          document.body
        )}

      <SetupScriptsDrawer
        open={setupOpen}
        config={config}
        onSaveConfig={onSaveConfig}
        onClose={() => setSetupOpen(false)}
      />
    </main>
  );
}
