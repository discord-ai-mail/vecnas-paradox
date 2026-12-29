import { useMemo, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock,
  GraduationCap,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Search,
  UserCheck,
  X,
} from 'lucide-react';
import {
  ALL_CHARACTERS,
  CHARACTER_META,
  type AppView,
  type AvatarMood,
  type CharacterId,
  type EscapeStatus,
  type EventRound,
  type ParticipantSession,
  type RosterEntry,
} from '../types/event';
import { CharacterAvatar } from '../components/CharacterAvatar';
import { CharacterRosterShowcase } from '../components/CharacterRosterShowcase';
import { CinematicVideo } from '../components/cinematic/CinematicVideo';
import { getRegistryClient } from '../lib/supabaseClients';
import {
  getParticipantRoundSummary,
  getRoundAccessState,
  parseTeamMembers,
  pickPreferredRound,
} from '../lib/eventStore';
import { formatClock, formatScheduledTime, getVisiblePassId } from '../lib/formatters';

interface EntryPortalProps {
  roster: RosterEntry[];
  rounds: EventRound[];
  sessions: ParticipantSession[];
  nowMs: number;
  onRefreshRoster?: () => Promise<RosterEntry[]>;
  onVerifyDeskEntry: (params: {
    name: string;
    email: string;
    college: string;
    department: string;
  }) => Promise<RosterEntry | null>;
  onEnterArena: (payload: {
    participantName: string;
    rosterId: string;
    avatarCharacter: CharacterId;
    roundId: string;
  }) => Promise<{ status: 'entered' | 'existing_session'; session: ParticipantSession }>;
  onResumeSession: (sessionId: string, roundId: string) => void;
  onParticipantLogout: () => void;
  onNavigate: (view: AppView) => void;
  existingSessionName?: string | null;
}

type VerifyMode = 'lookup' | 'onspot' | 'account';

function escapeStatusLabel(status: EscapeStatus): string {
  switch (status) {
    case 'escaped_real_world':
      return 'Completed (Escaped)';
    case 'trapped_upside_down':
      return 'Completed (Time Expired)';
    case 'running':
      return 'In Arena (Active)';
    default:
      return 'In Lobby (Waiting)';
  }
}

function moodForStatus(status: EscapeStatus): AvatarMood {
  switch (status) {
    case 'escaped_real_world':
      return 'escaped_joy';
    case 'trapped_upside_down':
      return 'trapped_void';
    case 'running':
      return 'panic_sprint';
    default:
      return 'calm_focus';
  }
}

function toneClasses(tone: 'cyan' | 'red' | 'amber' | 'slate'): string {
  switch (tone) {
    case 'cyan':
      return 'text-[#00F0FF]';
    case 'red':
      return 'text-[#E71D36]';
    case 'amber':
      return 'text-[#F59E0B]';
    default:
      return 'text-[#94A3B8]';
  }
}

function toneBorderClasses(tone: 'cyan' | 'red' | 'amber' | 'slate'): string {
  switch (tone) {
    case 'cyan':
      return 'border-[#00F0FF]/35 bg-[#00F0FF]/5';
    case 'red':
      return 'border-[#E71D36]/40 bg-[#E71D36]/5';
    case 'amber':
      return 'border-[#F59E0B]/40 bg-[#F59E0B]/5';
    default:
      return 'border-white/10 bg-[#050508]';
  }
}

export function EntryPortal({
  roster,
  rounds,
  sessions,
  nowMs,
  onRefreshRoster,
  onVerifyDeskEntry,
  onEnterArena,
  onResumeSession,
  onParticipantLogout,
  onNavigate,
  existingSessionName,
}: EntryPortalProps) {
  const [verifyMode, setVerifyMode] = useState<VerifyMode>('lookup');
  const [lookupInput, setLookupInput] = useState('');
  const [matchCandidates, setMatchCandidates] = useState<RosterEntry[]>([]);
  const [matchedRoster, setMatchedRoster] = useState<RosterEntry | null>(null);

  // Desk / On-Spot verification fields (must exist in Event Desk records — no unverified walk-ins)
  const [onspotName, setOnspotName] = useState('');
  const [onspotEmail, setOnspotEmail] = useState('');
  const [onspotCollege, setOnspotCollege] = useState('');
  const [onspotDepartment, setOnspotDepartment] = useState('');

  // Registered event account sign-in
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Shared Lobby entry selections
  const [selectedCharacter, setSelectedCharacter] = useState<CharacterId>('Max');
  const [previewMood, setPreviewMood] = useState<AvatarMood>('calm_focus');
  const [userPickedRoundId, setUserPickedRoundId] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Dynamic participant status modal (works whether they finished R1, missed R2, or hit a closed round)
  const [statusModal, setStatusModal] = useState<{
    focusRoundId: string;
    rosterEntry: RosterEntry | null;
    session: ParticipantSession | null;
  } | null>(null);

  const preferredRound = useMemo(() => pickPreferredRound(rounds), [rounds]);
  const activeRoundId =
    userPickedRoundId && rounds.some((r) => r.id === userPickedRoundId)
      ? userPickedRoundId
      : preferredRound?.id || rounds[0]?.id || '';
  const activeRound = rounds.find((r) => r.id === activeRoundId);
  const activeRoundAccess = getRoundAccessState(activeRound, nowMs);

  const findExistingSession = useMemo(() => {
    return (rosterId: string, roundId: string): ParticipantSession | null => {
      if (!roundId || !rosterId) return null;
      return (
        sessions.find((s) => s.round_id === roundId && s.roster_id === rosterId) || null
      );
    };
  }, [sessions]);

  const selectRosterEntry = (entry: RosterEntry, openPopupIfRelevant = true) => {
    setMatchedRoster(entry);
    setMatchCandidates([]);
    setErrorMsg(null);
    const visiblePass = getVisiblePassId(entry.reg_ref);
    setStatusMsg(visiblePass ? `Verified: ${entry.display_name} (${visiblePass})` : `Verified: ${entry.display_name}`);

    if (openPopupIfRelevant) {
      const existingInActive = findExistingSession(entry.id, activeRoundId);
      const anyExistingSession = sessions.find((s) => s.roster_id === entry.id) || null;
      const activeIsClosed = getRoundAccessState(activeRound, nowMs).kind === 'closed';
      if (existingInActive || anyExistingSession || activeIsClosed) {
        setStatusModal({
          focusRoundId: activeRoundId,
          rosterEntry: entry,
          session: existingInActive || anyExistingSession,
        });
      }
    }
  };

  const findRosterMatches = (list: RosterEntry[], query: string): RosterEntry[] => {
    const exactMatches = list.filter(
      (entry) =>
        (entry.reg_ref || '').trim().toLowerCase() === query ||
        (entry.email || '').trim().toLowerCase() === query ||
        (entry.display_name || '').trim().toLowerCase() === query
    );
    if (exactMatches.length > 0) return exactMatches;

    return list.filter((entry) => {
      const members = parseTeamMembers(entry.team_members);
      return (
        (entry.reg_ref || '').toLowerCase().includes(query) ||
        (entry.email || '').toLowerCase().includes(query) ||
        (entry.display_name || '').toLowerCase().includes(query) ||
        (entry.college || '').toLowerCase().includes(query) ||
        (entry.department || '').toLowerCase().includes(query) ||
        members.some((m) => m.toLowerCase().includes(query))
      );
    });
  };

  const handleRosterVerify = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setMatchCandidates([]);
    const q = lookupInput.trim().toLowerCase();
    if (!q) {
      setErrorMsg('Enter your Pass ID, Email, Name, or College Name.');
      return;
    }

    let matches = findRosterMatches(roster, q);

    // If local cache missed (e.g. cold load on Vercel or newly synced entry), query live roster_cache
    if (matches.length === 0 && onRefreshRoster) {
      setVerifying(true);
      try {
        const freshRoster = await onRefreshRoster();
        matches = findRosterMatches(freshRoster, q);
      } finally {
        setVerifying(false);
      }
    }

    if (matches.length === 1) {
      selectRosterEntry(matches[0], true);
      return;
    }

    if (matches.length > 1) {
      setMatchedRoster(null);
      setMatchCandidates(matches.slice(0, 12));
      setStatusMsg('Multiple matching entries found. Select yours below.');
      return;
    }

    setMatchedRoster(null);
    setErrorMsg(
      'No matching registration found. Verify your details or check in at the Event Registration Desk.'
    );
  };

  const handleOnspotVerify = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setMatchedRoster(null);

    const name = onspotName.trim();
    const mail = onspotEmail.trim();
    const college = onspotCollege.trim();
    const dept = onspotDepartment.trim();

    if (!name || !college || !dept) {
      setErrorMsg('Please enter your Name, College Name, and Department (email is optional for On-Spot / GForm).');
      return;
    }

    setVerifying(true);
    try {
      const verifiedEntry = await onVerifyDeskEntry({
        name,
        email: mail,
        college,
        department: dept,
      });

      if (!verifiedEntry) {
        setErrorMsg(
          'No confirmed registration found for these details. Please complete registration at the Event Desk first.'
        );
        return;
      }

      selectRosterEntry(verifiedEntry, true);
    } catch {
      setErrorMsg('Unable to verify your registration right now. Please ask an event volunteer.');
    } finally {
      setVerifying(false);
    }
  };

  const handleAccountSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    if (!email.trim() || !password) {
      setErrorMsg('Enter your registered email and password.');
      return;
    }

    setSubmitting(true);
    try {
      const client = getRegistryClient();
      const { data, error } = await client.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error || !data.user) {
        setErrorMsg(error?.message || 'Sign-in failed. Check your email and password.');
        return;
      }

      const userEmail = (data.user.email || '').trim().toLowerCase();
      let cached = roster.find((r) => r.email && r.email.trim().toLowerCase() === userEmail);

      if (!cached && onRefreshRoster) {
        const freshRoster = await onRefreshRoster();
        cached = freshRoster.find((r) => r.email && r.email.trim().toLowerCase() === userEmail);
      }

      if (!cached) {
        setMatchedRoster(null);
        setErrorMsg(
          'Your account is not registered for this event. Please verify at the Event Registration Desk.'
        );
        return;
      }

      selectRosterEntry(cached, true);
    } catch {
      setErrorMsg('Unable to sign in right now. Try Pass Lookup instead.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRoundSelect = (roundId: string) => {
    const target = rounds.find((r) => r.id === roundId);
    const access = getRoundAccessState(target, nowMs);
    const existing = matchedRoster ? findExistingSession(matchedRoster.id, roundId) : null;
    if (access.kind === 'scheduled_countdown' && !existing) {
      setErrorMsg(
        `Round ${target?.round_number ?? ''} is scheduled for ${formatScheduledTime(
          access.scheduledAtIso,
          nowMs
        ) || 'later'}. Unlocks in ${formatClock(access.secondsUntilStart)}.`
      );
      return;
    }
    setUserPickedRoundId(roundId);
    setErrorMsg(null);
    if (matchedRoster && (existing || access.kind === 'closed')) {
      setStatusModal({
        focusRoundId: roundId,
        rosterEntry: matchedRoster,
        session: existing,
      });
    }
  };

  const handleEnter = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!matchedRoster) {
      setErrorMsg('Please verify your official registration first.');
      return;
    }
    if (!activeRoundId || !activeRound) {
      setErrorMsg('No round is available right now.');
      return;
    }

    const existing = findExistingSession(matchedRoster.id, activeRoundId);
    if (existing) {
      setStatusModal({
        focusRoundId: activeRoundId,
        rosterEntry: matchedRoster,
        session: existing,
      });
      return;
    }

    if (activeRoundAccess.kind === 'closed') {
      setErrorMsg(`Round ${activeRound.round_number} rift is closed. Entry window has ended.`);
      return;
    }
    if (activeRoundAccess.kind === 'scheduled_countdown') {
      setErrorMsg(
        `Round ${activeRound.round_number} has not opened yet. Unlocks in ${formatClock(
          activeRoundAccess.secondsUntilStart
        )}.`
      );
      return;
    }

    setSubmitting(true);
    try {
      const result = await onEnterArena({
        participantName: matchedRoster.display_name,
        rosterId: matchedRoster.id,
        avatarCharacter: selectedCharacter,
        roundId: activeRoundId,
      });

      if (result.status === 'existing_session') {
        setStatusModal({
          focusRoundId: result.session.round_id,
          rosterEntry: matchedRoster,
          session: result.session,
        });
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to enter the lobby. Please ask an event volunteer for assistance.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const resetForDifferentParticipant = () => {
    setStatusModal(null);
    setMatchedRoster(null);
    setMatchCandidates([]);
    setLookupInput('');
    setOnspotName('');
    setOnspotEmail('');
    setOnspotCollege('');
    setOnspotDepartment('');
    setStatusMsg(null);
    setErrorMsg(null);
  };

  const activeSessionForCurrentSelection = matchedRoster
    ? findExistingSession(matchedRoster.id, activeRoundId)
    : null;
  const anySessionForMatched = matchedRoster
    ? sessions.find((s) => s.roster_id === matchedRoster.id) || null
    : null;

  const modalRoster = statusModal?.rosterEntry ?? null;
  const modalPrimarySession = statusModal?.session ?? null;
  const modalRoundSummaries = statusModal
    ? rounds.map((r) => ({
        round: r,
        session: modalRoster ? findExistingSession(modalRoster.id, r.id) : null,
        summary: getParticipantRoundSummary(
          r,
          modalRoster ? findExistingSession(modalRoster.id, r.id) : null,
          nowMs
        ),
      }))
    : [];
  const modalTitle = (() => {
    if (!statusModal) return '';
    const liveNext = modalRoundSummaries.find(
      (item) => !item.summary.hasSession && item.summary.access.kind === 'live'
    );
    if (liveNext) return `Round ${liveNext.round.round_number} Is Live Now`;
    const scheduledNext = modalRoundSummaries.find(
      (item) => !item.summary.hasSession && item.summary.access.kind === 'scheduled_countdown'
    );
    if (scheduledNext) return `Round ${scheduledNext.round.round_number} Opens Soon`;
    const allClosed =
      modalRoundSummaries.length > 0 &&
      modalRoundSummaries.every((item) => item.summary.access.kind === 'closed');
    if (allClosed) {
      return modalPrimarySession ? 'Event Rounds Closed' : 'Rift Closed · Missed Window';
    }
    if (modalPrimarySession) {
      const done =
        modalPrimarySession.escape_status === 'escaped_real_world' ||
        modalPrimarySession.escape_status === 'trapped_upside_down';
      return done ? 'Your Round Status & Next Step' : 'Active Session Found';
    }
    return 'Rift Status Update';
  })();

  return (
    <main className="vp-portal relative z-10">
      {/* Hero Split Section */}
      <section className="relative isolate overflow-hidden border-b border-white/10">
        <CinematicVideo src="/cinematics/hawkins-clock-intro.mp4" poster="/cinematics/hawkins-clock-intro.jpg" className="vp-cinematic-video--intro z-0 opacity-45" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[1] bg-gradient-to-r from-[#050508]/95 via-[#050508]/70 to-[#050508]/35" />
        {/* Background CSS Rift Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[2]"
          style={{
            background:
              'radial-gradient(circle at 55% 40%, rgba(0,240,255,0.14), rgba(231,29,54,0.12) 45%, #050508 82%)',
          }}
        />

        <div className="relative z-[3] mx-auto grid max-w-7xl items-start gap-10 px-4 py-12 sm:px-6 md:py-16 lg:grid-cols-12 lg:gap-12 lg:px-8">
          {/* Left Narrative Column */}
          <div className="lg:col-span-5 lg:pt-4">
            <p className="font-mono text-xs tracking-[0.2em] text-[#00F0FF]">
              HAWKINS, INDIANA · SIGNAL DETECTED
            </p>
            <h1 className="mt-4 font-display text-4xl font-bold leading-[1.06] tracking-tight text-[#F8FAFC] sm:text-5xl lg:text-6xl">
              The clock is ticking. Find your way out.
            </h1>
            <p className="mt-5 max-w-lg text-base leading-relaxed text-[#CBD5E1]">
              A live, two-round survival challenge. Confirm your registration, choose your character, and get ready before the next gate opens.
            </p>

            {/* Quick Round Snapshot (Dynamic Status, Scheduled Time, Countdown & Duration) */}
            <div className="mt-8 grid grid-cols-1 gap-4 border-t border-white/10 pt-6 sm:grid-cols-2">
              {rounds.map((r) => {
                const access = getRoundAccessState(r, nowMs);
                const schedStr = formatScheduledTime(access.scheduledAtIso, nowMs);
                const badgeColor =
                  access.kind === 'live'
                    ? 'text-[#00F0FF]'
                    : access.kind === 'closed'
                      ? 'text-[#E71D36]'
                      : access.kind === 'scheduled_countdown' || access.kind === 'paused'
                        ? 'text-[#F59E0B]'
                        : 'text-[#94A3B8]';
                return (
                  <div key={r.id} className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#94A3B8]">
                      <span>Round {r.round_number}</span>
                      <span aria-hidden="true">·</span>
                      <span className={`font-medium ${badgeColor}`}>
                        {access.kind === 'scheduled_countdown'
                          ? `Opens in ${formatClock(access.secondsUntilStart)}`
                          : access.shortLabel}
                      </span>
                    </div>
                    <p className="truncate font-display text-base font-semibold text-[#F8FAFC]">
                      {r.title}
                    </p>
                    <p className="font-mono text-xs tabular-nums text-[#94A3B8]">
                      Duration {formatClock(r.duration_seconds)}
                    </p>
                    {access.kind === 'scheduled_countdown' && schedStr && (
                      <p className="text-[11px] text-[#F59E0B]">Scheduled · {schedStr}</p>
                    )}
                    {access.kind === 'scheduled_waiting' && (
                      <p className="text-[11px] text-[#64748B]">Awaiting Event Head launch</p>
                    )}
                    {access.kind === 'closed' && (
                      <p className="text-[11px] text-[#E71D36]/90">Rift closed · Entry ended</p>
                    )}
                  </div>
                );
              })}
            </div>

            {existingSessionName && (
              <div className="mt-6 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => onNavigate('arena')}
                  className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-[#00F0FF] transition-colors hover:text-white"
                >
                  <span>Resume session as {existingSessionName}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={onParticipantLogout}
                  className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[#94A3B8] transition-colors hover:text-[#E71D36]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Log Out</span>
                </button>
              </div>
            )}
          </div>

          {/* Right Participant Login Card */}
          <div className="rounded-xl border border-white/10 bg-[#0A101A]/95 p-6 shadow-2xl sm:p-8 lg:col-span-7">
            <div className="flex flex-col justify-between gap-4 border-b border-white/10 pb-5 sm:flex-row sm:items-center">
              <div>
                <p className="mb-1 font-mono text-[10px] uppercase tracking-[.24em] text-[#79e8ef]">Secure participant access</p>
                <h2 className="font-display text-xl font-semibold text-[#F8FAFC]">
                  Enter the Lobby
                </h2>
              </div>

              {/* Segmented verification switcher */}
              <div className="inline-flex rounded-lg border border-white/10 bg-[#050508] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setVerifyMode('lookup');
                    setErrorMsg(null);
                    setMatchCandidates([]);
                  }}
                  className={`cursor-pointer whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    verifyMode === 'lookup'
                      ? 'bg-[#101927] text-[#F8FAFC]'
                      : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  Pass
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setVerifyMode('onspot');
                    setMatchedRoster(null);
                    setMatchCandidates([]);
                    setErrorMsg(null);
                    setStatusMsg(null);
                  }}
                  className={`cursor-pointer whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    verifyMode === 'onspot'
                      ? 'bg-[#101927] text-[#F8FAFC]'
                      : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  Onspot
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setVerifyMode('account');
                    setErrorMsg(null);
                    setMatchCandidates([]);
                  }}
                  className={`cursor-pointer whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    verifyMode === 'account'
                      ? 'bg-[#101927] text-[#F8FAFC]'
                      : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  Account
                </button>
              </div>
            </div>

            {/* Step 1: Participant Verification */}
            <div className="mt-6">
              {verifyMode === 'lookup' && (
                <div className="space-y-3">
                  <label
                    htmlFor="roster-lookup"
                    className="block text-xs font-medium text-[#CBD5E1]"
                  >
                    Pass ID, Email, Name, or College Name
                  </label>
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <div className="relative min-w-0 flex-1">
                      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
                      <input
                        id="roster-lookup"
                        type="text"
                        value={lookupInput}
                        onChange={(e) => setLookupInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleRosterVerify();
                          }
                        }}
                        placeholder="Pass ID, email, name, or college"
                        className="w-full rounded-lg border border-white/15 bg-[#050508] py-2.5 pl-10 pr-4 text-sm text-[#F8FAFC] placeholder-[#64748B] focus:border-[#00F0FF] focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={verifying}
                      onClick={() => void handleRosterVerify()}
                      className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-lg border border-[#00F0FF]/40 bg-[#00F0FF]/10 px-5 py-2.5 text-sm font-medium text-[#00F0FF] transition-colors hover:bg-[#00F0FF]/20 disabled:opacity-50"
                    >
                      <UserCheck className="h-4 w-4" />
                      {verifying ? 'Checking...' : 'Verify'}
                    </button>
                  </div>

                  {/* Multiple matching candidates */}
                  {matchCandidates.length > 0 && (
                    <div className="mt-3 max-h-56 space-y-2 overflow-y-auto rounded-lg border border-white/10 bg-[#050508] p-2.5">
                      {matchCandidates.map((entry) => {
                        const existing = findExistingSession(entry.id, activeRoundId);
                        return (
                          <div
                            key={entry.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-white/10 bg-[#0A101A] px-3 py-2.5"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-medium text-[#F8FAFC]">
                                  {entry.display_name}
                                </span>
                                {getVisiblePassId(entry.reg_ref) && (
                                  <span className="font-mono text-[11px] text-[#00F0FF]">
                                    {getVisiblePassId(entry.reg_ref)}
                                  </span>
                                )}
                                {existing && (
                                  <span className="text-[10px] font-medium uppercase tracking-wider text-[#F59E0B]">
                                    Already Logged In
                                  </span>
                                )}
                              </div>
                              <p className="mt-0.5 truncate text-xs text-[#94A3B8]">
                                {[
                                  entry.email,
                                  entry.college,
                                  entry.department,
                                  entry.team_members && entry.team_members.length > 0
                                    ? `Team: ${entry.team_members.join(', ')}`
                                    : null,
                                ]
                                  .filter(Boolean)
                                  .join(' · ') || 'Confirmed Registration'}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => selectRosterEntry(entry, true)}
                              className="cursor-pointer whitespace-nowrap rounded-md border border-[#00F0FF]/40 bg-[#00F0FF]/10 px-3 py-1.5 text-xs font-medium text-[#00F0FF] hover:bg-[#00F0FF]/20"
                            >
                              {existing ? 'Resume' : 'Select'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {verifyMode === 'onspot' && (
                <div className="space-y-4">
                  <p className="text-xs text-[#94A3B8]">
                    For participants registered at the Event Desk without a Pass ID. Your details
                    will be matched against the official desk record.
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label htmlFor="onspot-name" className="block text-xs font-medium text-[#CBD5E1]">
                        Full Name *
                      </label>
                      <input
                        id="onspot-name"
                        type="text"
                        value={onspotName}
                        onChange={(e) => setOnspotName(e.target.value)}
                        placeholder="Registered full name"
                        className="w-full rounded-lg border border-white/15 bg-[#050508] px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder-[#64748B] focus:border-[#00F0FF] focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="onspot-email" className="block text-xs font-medium text-[#CBD5E1]">
                        Email Address (optional)
                      </label>
                      <input
                        id="onspot-email"
                        type="email"
                        value={onspotEmail}
                        onChange={(e) => setOnspotEmail(e.target.value)}
                        placeholder="Registered email"
                        className="w-full rounded-lg border border-white/15 bg-[#050508] px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder-[#64748B] focus:border-[#00F0FF] focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label
                        htmlFor="onspot-college"
                        className="flex items-center gap-1.5 text-xs font-medium text-[#CBD5E1]"
                      >
                        <Building2 className="h-3.5 w-3.5 text-[#64748B]" />
                        College Name *
                      </label>
                      <input
                        id="onspot-college"
                        type="text"
                        value={onspotCollege}
                        onChange={(e) => setOnspotCollege(e.target.value)}
                        placeholder="Your college / institution"
                        className="w-full rounded-lg border border-white/15 bg-[#050508] px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder-[#64748B] focus:border-[#00F0FF] focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label
                        htmlFor="onspot-dept"
                        className="flex items-center gap-1.5 text-xs font-medium text-[#CBD5E1]"
                      >
                        <GraduationCap className="h-3.5 w-3.5 text-[#64748B]" />
                        Department *
                      </label>
                      <input
                        id="onspot-dept"
                        type="text"
                        value={onspotDepartment}
                        onChange={(e) => setOnspotDepartment(e.target.value)}
                        placeholder="e.g. CSE, IT, Data Science"
                        className="w-full rounded-lg border border-white/15 bg-[#050508] px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder-[#64748B] focus:border-[#00F0FF] focus:outline-none"
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={verifying}
                    onClick={() => void handleOnspotVerify()}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#00F0FF]/40 bg-[#00F0FF]/10 px-4 py-2 text-xs font-medium text-[#00F0FF] transition-colors hover:bg-[#00F0FF]/20 disabled:opacity-50"
                  >
                    <UserCheck className="h-3.5 w-3.5" />
                    {verifying ? 'Checking Registration...' : 'Verify Desk Registration'}
                  </button>
                </div>
              )}

              {verifyMode === 'account' && (
                <form onSubmit={handleAccountSignIn} className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor="af-email" className="block text-xs font-medium text-[#CBD5E1]">
                      Registered Email
                    </label>
                    <input
                      id="af-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Registered email"
                      className="w-full rounded-lg border border-white/15 bg-[#050508] px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder-[#64748B] focus:border-[#00F0FF] focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="af-password"
                      className="block text-xs font-medium text-[#CBD5E1]"
                    >
                      Password
                    </label>
                    <input
                      id="af-password"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full rounded-lg border border-white/15 bg-[#050508] px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder-[#64748B] focus:border-[#00F0FF] focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#00F0FF]/40 bg-[#00F0FF]/10 px-5 py-2.5 text-sm font-medium text-[#00F0FF] transition-colors hover:bg-[#00F0FF]/20 disabled:opacity-50"
                    >
                      <KeyRound className="h-4 w-4" />
                      {submitting ? 'Verifying...' : 'Sign In'}
                    </button>
                  </div>
                </form>
              )}

              {/* Verified participant summary banner with live Round 1 & Round 2 status */}
              {matchedRoster && (
                <div className="mt-4 space-y-3 rounded-lg border border-[#00F0FF]/30 bg-[#00F0FF]/5 px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[#00F0FF]" />
                        <span className="text-sm font-medium text-[#F8FAFC]">
                          {matchedRoster.display_name}
                        </span>
                        {getVisiblePassId(matchedRoster.reg_ref) && (
                          <span className="font-mono text-xs text-[#00F0FF]">
                            {getVisiblePassId(matchedRoster.reg_ref)}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 pl-6 text-xs text-[#94A3B8]">
                        {[matchedRoster.email, matchedRoster.college, matchedRoster.department]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {(activeSessionForCurrentSelection ||
                        anySessionForMatched ||
                        activeRoundAccess.kind === 'closed') && (
                        <button
                          type="button"
                          onClick={() =>
                            setStatusModal({
                              focusRoundId: activeRoundId,
                              rosterEntry: matchedRoster,
                              session: activeSessionForCurrentSelection || anySessionForMatched,
                            })
                          }
                          className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md bg-[#00F0FF] px-3 py-1.5 text-xs font-semibold text-[#050508] hover:bg-[#7ff7ff]"
                        >
                          <LogIn className="h-3.5 w-3.5" />
                          {activeSessionForCurrentSelection ? 'View / Resume' : 'Round Status'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={resetForDifferentParticipant}
                        className="cursor-pointer text-xs text-[#94A3B8] hover:text-white"
                      >
                        Change
                      </button>
                    </div>
                  </div>

                  {/* Per-round dynamic status readout */}
                  <div className="grid gap-2 border-t border-white/10 pt-2.5 sm:grid-cols-2">
                    {rounds.map((r) => {
                      const s = findExistingSession(matchedRoster.id, r.id);
                      const summary = getParticipantRoundSummary(r, s, nowMs);
                      const sched = formatScheduledTime(summary.access.scheduledAtIso, nowMs);
                      return (
                        <div
                          key={r.id}
                          className={`rounded-md border px-2.5 py-2 text-[11px] ${toneBorderClasses(
                            summary.tone
                          )}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-[#F8FAFC]">
                              Round {r.round_number}
                            </span>
                            <span className={`font-semibold ${toneClasses(summary.tone)}`}>
                              {summary.badgeLabel}
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[#94A3B8]">
                            <span className="font-mono tabular-nums">
                              Duration {formatClock(r.duration_seconds)}
                            </span>
                            {summary.access.kind === 'scheduled_countdown' && (
                              <span className="font-mono text-[#F59E0B] tabular-nums">
                                Opens in {formatClock(summary.access.secondsUntilStart)}
                                {sched ? ` (${sched})` : ''}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {statusMsg && !matchedRoster && (
                <p className="mt-3 flex items-center gap-2 text-xs text-[#00F0FF]">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span>{statusMsg}</span>
                </p>
              )}
              {errorMsg && <p className="mt-3 text-xs text-[#E71D36]">{errorMsg}</p>}
            </div>

            {/* Step 2: Character Picker */}
            <form onSubmit={handleEnter} className="mt-7 space-y-6">
              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#CBD5E1]">Choose Your Character</span>
                  <span className="text-xs text-[#94A3B8]">
                    {selectedCharacter} · {CHARACTER_META[selectedCharacter].role} · Move cursor or
                    tap faces
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-3 sm:grid-cols-8">
                  {ALL_CHARACTERS.map((charId) => {
                    const selected = selectedCharacter === charId;
                    return (
                      <button
                        key={charId}
                        type="button"
                        onClick={() => setSelectedCharacter(charId)}
                        className={`flex cursor-pointer flex-col items-center rounded-lg border p-2 transition-colors ${
                          selected
                            ? 'border-[#00F0FF] bg-[#101927]'
                            : 'border-white/10 bg-[#050508]/60 hover:border-white/25'
                        }`}
                      >
                        <CharacterAvatar
                          character={charId}
                          mood={selected ? previewMood : 'calm_focus'}
                          size={52}
                          showMoodRing={selected}
                        />
                        <span className="mt-1.5 text-[11px] font-medium text-[#E2E8F0]">
                          {charId}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {/* Interactive emotion preview bar for the selected dynamic face */}
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-[11px] text-[#64748B]">Preview mood:</span>
                  {(
                    [
                      ['calm_focus', 'Focused'],
                      ['alert_sweat', 'On edge'],
                      ['panic_sprint', 'Sprinting'],
                      ['cursed_critical', 'Critical'],
                      ['escaped_joy', 'Escaped'],
                      ['trapped_void', 'Trapped'],
                    ] as Array<[AvatarMood, string]>
                  ).map(([moodId, moodLabel]) => (
                    <button
                      key={moodId}
                      type="button"
                      onClick={() => setPreviewMood(moodId)}
                      className={`cursor-pointer rounded-md border px-2 py-1 text-[10px] font-medium transition-colors ${
                        previewMood === moodId
                          ? 'border-[#00F0FF]/50 bg-[#00F0FF]/10 text-[#00F0FF]'
                          : 'border-white/10 bg-[#050508] text-[#94A3B8] hover:text-white'
                      }`}
                    >
                      {moodLabel}
                    </button>
                  ))}
                </div>
              </div>

              {/* Active Round Timing / Access Banner */}
              {activeRound && (
                <div
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-xs ${
                    activeRoundAccess.kind === 'live'
                      ? 'border-[#00F0FF]/35 bg-[#00F0FF]/5 text-[#00F0FF]'
                      : activeRoundAccess.kind === 'closed'
                        ? 'border-[#E71D36]/40 bg-[#E71D36]/10 text-[#FCA5A5]'
                        : activeRoundAccess.kind === 'scheduled_countdown' ||
                            activeRoundAccess.kind === 'paused'
                          ? 'border-[#F59E0B]/40 bg-[#F59E0B]/10 text-[#FCD34D]'
                          : 'border-white/10 bg-[#050508] text-[#CBD5E1]'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {activeRoundAccess.kind === 'scheduled_countdown' ? (
                      <CalendarClock className="h-4 w-4 shrink-0" />
                    ) : activeRoundAccess.kind === 'closed' ? (
                      <Lock className="h-4 w-4 shrink-0" />
                    ) : (
                      <Clock className="h-4 w-4 shrink-0" />
                    )}
                    <span>
                      <strong className="font-semibold">
                        Round {activeRound.round_number} · {activeRoundAccess.shortLabel}
                      </strong>
                      {activeRoundAccess.kind === 'scheduled_countdown' &&
                        formatScheduledTime(activeRoundAccess.scheduledAtIso, nowMs) && (
                          <> · Opens {formatScheduledTime(activeRoundAccess.scheduledAtIso, nowMs)}</>
                        )}
                      {activeRoundAccess.kind === 'scheduled_waiting' &&
                        ' · Awaiting Event Head schedule or launch'}
                      {activeRoundAccess.kind === 'closed' && ' · Rift entry window has ended'}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 font-mono tabular-nums">
                    {activeRoundAccess.kind === 'scheduled_countdown' && (
                      <span className="font-semibold">
                        Opens in {formatClock(activeRoundAccess.secondsUntilStart)}
                      </span>
                    )}
                    <span className="opacity-80">
                      Duration {formatClock(activeRound.duration_seconds)}
                    </span>
                  </div>
                </div>
              )}

              {/* Round selector + Enter CTA */}
              <div className="flex flex-col gap-4 border-t border-white/10 pt-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  {rounds.map((r) => {
                    const rAccess = getRoundAccessState(r, nowMs);
                    const hasExisting = matchedRoster
                      ? Boolean(findExistingSession(matchedRoster.id, r.id))
                      : false;
                    const navLocked = rAccess.kind === 'scheduled_countdown' && !hasExisting;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        disabled={navLocked}
                        onClick={() => handleRoundSelect(r.id)}
                        title={
                          navLocked
                            ? `Round ${r.round_number} opens in ${formatClock(
                                rAccess.secondsUntilStart
                              )} · Duration ${formatClock(r.duration_seconds)}`
                            : rAccess.detailLabel
                        }
                        className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors ${
                          activeRoundId === r.id
                            ? 'border-[#00F0FF]/50 bg-[#101927] text-[#F8FAFC]'
                            : navLocked
                              ? 'cursor-not-allowed border-white/10 bg-[#050508]/50 text-[#64748B]'
                              : 'cursor-pointer border-white/10 bg-[#050508] text-[#94A3B8] hover:text-white'
                        }`}
                      >
                        {navLocked && <Lock className="h-3 w-3 text-[#F59E0B]" />}
                        <span>
                          Round {r.round_number} ·{' '}
                          {rAccess.kind === 'scheduled_countdown'
                            ? formatClock(rAccess.secondsUntilStart)
                            : rAccess.shortLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {(() => {
                  const hasExisting = Boolean(activeSessionForCurrentSelection);
                  const existingDone =
                    activeSessionForCurrentSelection?.escape_status === 'escaped_real_world' ||
                    activeSessionForCurrentSelection?.escape_status === 'trapped_upside_down';
                  const buttonLocked =
                    submitting ||
                    !matchedRoster ||
                    (!hasExisting &&
                      (activeRoundAccess.kind === 'closed' ||
                        activeRoundAccess.kind === 'scheduled_countdown'));
                  const buttonLabel = hasExisting
                    ? existingDone
                      ? `View Round ${activeRound?.round_number ?? ''} Status`
                      : `Resume Round ${activeRound?.round_number ?? ''}`
                    : activeRoundAccess.kind === 'closed'
                      ? 'Rift Closed'
                      : activeRoundAccess.kind === 'scheduled_countdown'
                        ? `Opens in ${formatClock(activeRoundAccess.secondsUntilStart)}`
                        : activeRoundAccess.kind === 'scheduled_waiting'
                          ? 'Enter Waiting Lobby'
                          : activeRoundAccess.kind === 'paused'
                            ? 'Join Round (Paused)'
                            : `Enter Round ${activeRound?.round_number ?? ''}`;

                  return (
                    <button
                      type="submit"
                      disabled={buttonLocked}
                      className="inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#E71D36] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#c8182e] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      {!hasExisting &&
                        (activeRoundAccess.kind === 'closed' ||
                          activeRoundAccess.kind === 'scheduled_countdown') && (
                          <Lock className="h-4 w-4" />
                        )}
                      <span className="font-sans">{buttonLabel}</span>
                      {!buttonLocked && <ArrowRight className="h-4 w-4" />}
                    </button>
                  );
                })()}
              </div>
            </form>
          </div>
        </div>
      </section>

      {/* All 8 Playable Characters */}
      <CharacterRosterShowcase
        selectedCharacter={selectedCharacter}
        onSelectCharacter={(charId) => setSelectedCharacter(charId)}
      />

      {/* Brief Three-Column Overview Section (participant-facing only) */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-8 md:grid-cols-3">
          <div className="border-t border-white/10 pt-5">
            <h3 className="font-display text-lg font-semibold text-[#F8FAFC]">
              01. Verify &amp; Suit Up
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#94A3B8]">
              Check in with your confirmed event registration, choose your character avatar, and
              join the waiting lobby ahead of launch.
            </p>
          </div>
          <div className="border-t border-white/10 pt-5">
            <h3 className="font-display text-lg font-semibold text-[#F8FAFC]">
              02. Beat the Countdown
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#94A3B8]">
              Once the round starts, solve each challenge and submit your answers before the rift
              locks shut at 00:00.
            </p>
          </div>
          <div className="border-t border-white/10 pt-5">
            <h3 className="font-display text-lg font-semibold text-[#F8FAFC]">
              03. Track Your Status
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#94A3B8]">
              Watch your progress across the exit track and return anytime using your Pass ID to
              resume an active session or view your result.
            </p>
          </div>
        </div>
      </section>

      {/* Minimal Footer with discreet Staff Sign-In link */}
      <footer className="border-t border-white/10">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-6 text-xs text-[#64748B] sm:px-6 lg:px-8">
          <span>Vecna&apos;s Paradox</span>
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className="cursor-pointer text-[#64748B] transition-colors hover:text-[#CBD5E1]"
          >
            Staff Sign-In
          </button>
        </div>
      </footer>

      {/* Dynamic Round Status & Transition Modal */}
      {statusModal &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-labelledby="round-status-modal-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setStatusModal(null);
            }}
          >
            <div className="relative w-full max-w-lg rounded-xl border border-[#00F0FF]/35 bg-[#0A101A] p-6 shadow-2xl">
              <button
                type="button"
                onClick={() => setStatusModal(null)}
                aria-label="Close popup"
                className="absolute right-4 top-4 cursor-pointer rounded-md p-1 text-[#94A3B8] hover:bg-white/5 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>

              <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#00F0FF]">
                Live Event Status
              </p>
              <h3
                id="round-status-modal-title"
                className="mt-1.5 font-display text-xl font-semibold text-[#F8FAFC]"
              >
                {modalTitle}
              </h3>

              {/* Participant Header */}
              <div className="mt-4 flex items-center gap-4 rounded-lg border border-white/10 bg-[#050508] p-3.5">
                <CharacterAvatar
                  character={modalPrimarySession?.avatar_character ?? selectedCharacter}
                  mood={
                    modalPrimarySession
                      ? moodForStatus(modalPrimarySession.escape_status)
                      : 'calm_focus'
                  }
                  size={52}
                  showMoodRing
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display text-base font-semibold text-[#F8FAFC]">
                    {modalRoster?.display_name || modalPrimarySession?.participant_name}
                  </p>
                  {getVisiblePassId(modalRoster?.reg_ref) && (
                    <p className="font-mono text-xs text-[#00F0FF]">
                      {getVisiblePassId(modalRoster?.reg_ref)}
                    </p>
                  )}
                </div>
              </div>

              {/* Dynamic Breakdown for Every Round (Round 1 & Round 2) */}
              <div className="mt-4 space-y-2.5">
                {modalRoundSummaries.map(({ round, session, summary }) => {
                  const schedStr = formatScheduledTime(summary.access.scheduledAtIso, nowMs);
                  return (
                    <div
                      key={round.id}
                      className={`rounded-lg border p-3.5 ${toneBorderClasses(summary.tone)}`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-display text-sm font-semibold text-[#F8FAFC]">
                          Round {round.round_number} · {round.title}
                        </span>
                        <span
                          className={`text-xs font-semibold ${toneClasses(summary.tone)}`}
                        >
                          {summary.badgeLabel}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#CBD5E1]">{summary.description}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] tabular-nums text-[#94A3B8]">
                        <span>Duration {formatClock(round.duration_seconds)}</span>
                        {session && <span>{session.answered_count} answered</span>}
                        {summary.access.kind === 'scheduled_countdown' && (
                          <span className="text-[#F59E0B]">
                            Opens in {formatClock(summary.access.secondsUntilStart)}
                            {schedStr ? ` · ${schedStr}` : ''}
                          </span>
                        )}
                        {summary.access.kind === 'live' && (
                          <span className="text-[#00F0FF]">
                            {formatClock(summary.access.secondsRemaining)} left
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Smart Dynamic Actions */}
              <div className="mt-5 flex flex-col gap-2.5">
                {(() => {
                  const liveNext = modalRoundSummaries.find(
                    (item) => !item.summary.hasSession && item.summary.access.kind === 'live'
                  );
                  const scheduledNext = modalRoundSummaries.find(
                    (item) =>
                      !item.summary.hasSession &&
                      item.summary.access.kind === 'scheduled_countdown'
                  );
                  const waitingNext = modalRoundSummaries.find(
                    (item) =>
                      !item.summary.hasSession &&
                      item.summary.access.kind === 'scheduled_waiting'
                  );
                  const primaryBelongsToActiveRound = Boolean(
                    modalPrimarySession &&
                      rounds.some((r) => r.id === modalPrimarySession.round_id)
                  );

                  return (
                    <>
                      {liveNext && modalRoster && (
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={async () => {
                            setErrorMsg(null);
                            setSubmitting(true);
                            try {
                              const res = await onEnterArena({
                                participantName: modalRoster.display_name,
                                rosterId: modalRoster.id,
                                avatarCharacter: selectedCharacter,
                                roundId: liveNext.round.id,
                              });
                              setUserPickedRoundId(res.session.round_id);
                              setMatchedRoster(modalRoster);
                              setStatusModal(null);
                              if (res.status === 'existing_session') {
                                onResumeSession(res.session.id, res.session.round_id);
                              }
                            } catch (err) {
                              setErrorMsg(
                                err instanceof Error
                                  ? err.message
                                  : 'Unable to enter this round right now.'
                              );
                            } finally {
                              setSubmitting(false);
                            }
                          }}
                          className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#E71D36] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#c8182e] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <ArrowRight className="h-4 w-4" />
                          <span>
                            {submitting
                              ? `Entering Round ${liveNext.round.round_number}...`
                              : `Enter Round ${liveNext.round.round_number} Now`}
                          </span>
                        </button>
                      )}
                      {errorMsg && (
                        <p className="rounded-md border border-[#E71D36]/40 bg-[#E71D36]/10 px-3 py-2 text-center text-xs text-[#FCA5A5]">
                          {errorMsg}
                        </p>
                      )}

                      {!liveNext && scheduledNext && (
                        <button
                          type="button"
                          disabled
                          className="inline-flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-lg border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-5 py-2.5 text-sm font-semibold text-[#FCD34D] opacity-85"
                        >
                          <Lock className="h-4 w-4" />
                          <span className="tabular-nums">
                            Round {scheduledNext.round.round_number} Opens in{' '}
                            {formatClock(scheduledNext.summary.access.secondsUntilStart)}
                          </span>
                        </button>
                      )}

                      {!liveNext && !scheduledNext && waitingNext && (
                        <div className="rounded-lg border border-white/10 bg-[#050508] px-4 py-2.5 text-center text-xs text-[#CBD5E1]">
                          Round {waitingNext.round.round_number} is not yet open — waiting for the
                          Event Head to schedule or launch it.
                        </div>
                      )}

                      {modalPrimarySession && primaryBelongsToActiveRound && (
                        <button
                          type="button"
                          onClick={() => {
                            const { id, round_id } = modalPrimarySession;
                            setStatusModal(null);
                            onResumeSession(id, round_id);
                          }}
                          className={`inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold transition-colors ${
                            liveNext
                              ? 'border border-[#00F0FF]/40 bg-[#00F0FF]/10 text-[#00F0FF] hover:bg-[#00F0FF]/20'
                              : 'bg-[#00F0FF] text-[#050508] hover:bg-[#7ff7ff]'
                          }`}
                        >
                          <LogIn className="h-4 w-4" />
                          <span>
                            {modalPrimarySession.escape_status === 'escaped_real_world' ||
                            modalPrimarySession.escape_status === 'trapped_upside_down'
                              ? 'View Round Result'
                              : 'Resume Active Round'}
                          </span>
                        </button>
                      )}
                    </>
                  );
                })()}

                <button
                  type="button"
                  onClick={resetForDifferentParticipant}
                  className="w-full cursor-pointer rounded-lg border border-white/15 bg-transparent px-4 py-2 text-xs font-medium text-[#CBD5E1] transition-colors hover:bg-white/5 hover:text-white"
                >
                  Use Different Participant
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </main>
  );
}
