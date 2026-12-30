import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileUp,
  Link2,
  Lock,
  LogOut,
  Send,
  X,
} from 'lucide-react';
import type {
  AppView,
  CharacterId,
  EventRound,
  ParticipantSession,
  RoundQuestion,
  UploadedFilePayload,
} from '../types/event';
import { CharacterAvatar, deriveAvatarMood, getMoodLabel } from '../components/CharacterAvatar';
import { ExitRiftTracker } from '../components/ExitRiftTracker';
import {
  RiftGatePortal,
  VecnaPresenceCard,
  deriveGateStateFromRound,
} from '../components/UpsideDownEntities';
import { getParticipantRoundSummary, getRoundAccessState } from '../lib/eventStore';
import {
  ACCEPT_ALL_FILE_HINT,
  MAX_INLINE_BASE64_BYTES,
  formatBytes,
  formatClock,
  formatScheduledTime,
  readFileAsPayload,
} from '../lib/formatters';

interface ParticipantArenaProps {
  rounds: EventRound[];
  activeRound: EventRound | undefined;
  questions: RoundQuestion[];
  sessions: ParticipantSession[];
  mySession: ParticipantSession | undefined;
  participantIdentity: {
    rosterId: string | null;
    participantName: string;
    avatarCharacter: CharacterId;
  } | null;
  nowMs: number;
  remainingSeconds: number;
  remainingRatio: number;
  onSelectRound: (roundId: string) => void;
  onJoinRound: (roundId: string) => Promise<void>;
  onProgressChange: (params: {
    sessionId: string;
    currentQIndex: number;
    answeredCount: number;
    idleHesitation: boolean;
  }) => void;
  onSubmitRound: (params: {
    sessionId: string;
    roundId: string;
    answers: Record<string, string>;
    filePayloads: Record<string, UploadedFilePayload>;
    rawLargeFiles?: Record<string, File>;
    externalLinks?: Record<string, string>;
    autoTimeout: boolean;
    timeTakenSeconds: number;
  }) => Promise<void>;
  onParticipantLogout: () => void;
  onNavigate: (view: AppView) => void;
}

export function ParticipantArena({
  rounds,
  activeRound,
  questions,
  sessions,
  mySession,
  participantIdentity,
  nowMs,
  remainingSeconds,
  remainingRatio,
  onSelectRound,
  onJoinRound,
  onProgressChange,
  onSubmitRound,
  onParticipantLogout,
  onNavigate,
}: ParticipantArenaProps) {
  const draftKey = mySession && activeRound ? `vp_draft_${mySession.id}_${activeRound.id}` : null;

  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [filePayloads, setFilePayloads] = useState<Record<string, UploadedFilePayload>>({});
  const [externalLinks, setExternalLinks] = useState<Record<string, string>>({});
  const [uploadErrors, setUploadErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [idleHesitation, setIdleHesitation] = useState(false);

  const [joiningRound, setJoiningRound] = useState(false);
  const [joinRoundError, setJoinRoundError] = useState<string | null>(null);
  const rawLargeFilesRef = useRef<Record<string, File>>({});
  const lastActivityRef = useRef<number>(Date.now());
  const autoSubmittedRef = useRef<string | null>(null);

  const activeRoundAccess = getRoundAccessState(activeRound, nowMs);
  const isSessionForActiveRound =
    Boolean(mySession && activeRound && mySession.round_id === activeRound.id);
  const isLive = activeRoundAccess.kind === 'live';
  const isPaused = activeRoundAccess.kind === 'paused';
  const isClosed = activeRoundAccess.kind === 'closed';
  const isEscaped = isSessionForActiveRound && mySession?.escape_status === 'escaped_real_world';
  const isTrapped = isSessionForActiveRound && mySession?.escape_status === 'trapped_upside_down';
  const isLocked = isEscaped || isTrapped || isClosed || isPaused;

  const findMyRoundSession = (roundId: string) => {
    const rosterId = mySession?.roster_id || participantIdentity?.rosterId;
    if (!rosterId) return sessions.find((s) => s.round_id === roundId && s.id === mySession?.id);
    return sessions.find((s) => s.round_id === roundId && s.roster_id === rosterId);
  };

  const otherRounds = activeRound ? rounds.filter((r) => r.id !== activeRound.id) : [];

  const renderOtherRoundsStatus = () => {
    if (otherRounds.length === 0) return null;
    return (
      <div className="mx-auto mt-6 max-w-lg space-y-2.5 text-left">
        {otherRounds.map((otherRound) => {
          const otherSession = findMyRoundSession(otherRound.id);
          const summary = getParticipantRoundSummary(otherRound, otherSession, nowMs);
          const schedStr = formatScheduledTime(summary.access.scheduledAtIso, nowMs);
          const borderCls =
            summary.tone === 'cyan'
              ? 'border-[#00F0FF]/35 bg-[#00F0FF]/5'
              : summary.tone === 'red'
                ? 'border-[#E71D36]/40 bg-[#E71D36]/5'
                : summary.tone === 'amber'
                  ? 'border-[#F59E0B]/40 bg-[#F59E0B]/5'
                  : 'border-white/10 bg-[#050508]';
          const textCls =
            summary.tone === 'cyan'
              ? 'text-[#00F0FF]'
              : summary.tone === 'red'
                ? 'text-[#E71D36]'
                : summary.tone === 'amber'
                  ? 'text-[#F59E0B]'
                  : 'text-[#94A3B8]';

          return (
            <div key={otherRound.id} className={`rounded-lg border p-4 ${borderCls}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-display text-sm font-semibold text-[#F8FAFC]">
                  Round {otherRound.round_number} · {otherRound.title}
                </span>
                <span className={`text-xs font-semibold ${textCls}`}>{summary.badgeLabel}</span>
              </div>
              <p className="mt-1 text-xs text-[#CBD5E1]">{summary.description}</p>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] tabular-nums text-[#94A3B8]">
                  <span>Duration {formatClock(otherRound.duration_seconds)}</span>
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
                {summary.access.kind === 'live' && !summary.isFinished && (
                  <button
                    type="button"
                    onClick={() => onSelectRound(otherRound.id)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-[#E71D36] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#c8182e]"
                  >
                    <span>
                      {summary.hasSession
                        ? `Resume Round ${otherRound.round_number}`
                        : `Enter Round ${otherRound.round_number}`}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
                {summary.access.kind === 'scheduled_countdown' && !summary.hasSession && (
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-3 py-1 font-mono text-[11px] tabular-nums text-[#FCD34D]">
                    <Lock className="h-3 w-3" />
                    Locked · {formatClock(summary.access.secondsUntilStart)}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  // Load saved drafts when switching session/round
  useEffect(() => {
    if (!draftKey) return;
    try {
      const saved = window.localStorage.getItem(draftKey);
      if (saved) {
        setAnswers(JSON.parse(saved) as Record<string, string>);
      } else {
        setAnswers({});
      }
    } catch {
      setAnswers({});
    }
    setFilePayloads({});
    setExternalLinks({});
    rawLargeFilesRef.current = {};
    setSubmitError(null);
    lastActivityRef.current = Date.now();
    setIdleHesitation(false);
  }, [draftKey]);

  const roundQuestions = questions
    .filter((q) => q.round_id === activeRound?.id)
    .sort((a, b) => a.order_index - b.order_index);

  const answeredCount = roundQuestions.filter((q) => {
    if (q.question_type === 'file_upload') {
      return Boolean(
        filePayloads[q.id] ||
          (externalLinks[q.id] && externalLinks[q.id].trim()) ||
          (answers[q.id] && answers[q.id].trim())
      );
    }
    return Boolean(answers[q.id] && answers[q.id].trim().length > 0);
  }).length;

  // Idle > 15s hesitation detector while round is live
  useEffect(() => {
    if (!isLive || isEscaped || isTrapped || !mySession) {
      setIdleHesitation(false);
      return;
    }

    const interval = window.setInterval(() => {
      const elapsedIdle = Date.now() - lastActivityRef.current;
      const shouldHesitate = elapsedIdle >= 15000;
      setIdleHesitation((prev) => {
        if (prev !== shouldHesitate) {
          onProgressChange({
            sessionId: mySession.id,
            currentQIndex: Math.min(answeredCount, Math.max(0, roundQuestions.length - 1)),
            answeredCount,
            idleHesitation: shouldHesitate,
          });
        }
        return shouldHesitate;
      });
    }, 2000);

    return () => window.clearInterval(interval);
  }, [isLive, isEscaped, isTrapped, mySession, answeredCount, roundQuestions.length, onProgressChange]);

  // Auto-submit when timer hits 00:00 while live
  useEffect(() => {
    if (!mySession || !activeRound) return;
    if (isEscaped || isTrapped) return;
    const hitZero = (isLive && remainingSeconds === 0) || isClosed;
    const guardKey = `${mySession.id}:${activeRound.id}`;
    if (hitZero && autoSubmittedRef.current !== guardKey) {
      autoSubmittedRef.current = guardKey;
      const elapsed = Math.max(0, activeRound.duration_seconds - remainingSeconds);
      void onSubmitRound({
        sessionId: mySession.id,
        roundId: activeRound.id,
        answers,
        filePayloads,
        rawLargeFiles: { ...rawLargeFilesRef.current },
        externalLinks,
        autoTimeout: true,
        timeTakenSeconds: elapsed,
      });
    }
  }, [
    isLive,
    isClosed,
    remainingSeconds,
    mySession,
    activeRound,
    isEscaped,
    isTrapped,
    answers,
    filePayloads,
    externalLinks,
    onSubmitRound,
  ]);

  const recordAnswer = (qId: string, value: string, qIndex: number) => {
    if (isLocked) return;
    lastActivityRef.current = Date.now();
    if (idleHesitation) setIdleHesitation(false);

    const nextAnswers = { ...answers, [qId]: value };
    setAnswers(nextAnswers);
    if (draftKey) {
      try {
        window.localStorage.setItem(draftKey, JSON.stringify(nextAnswers));
      } catch {
        // Ignore storage errors
      }
    }

    if (mySession) {
      const nextCount = roundQuestions.filter((q) => {
        if (q.question_type === 'file_upload') {
          return Boolean(filePayloads[q.id] || (nextAnswers[q.id] && nextAnswers[q.id].trim()));
        }
        return Boolean(nextAnswers[q.id] && nextAnswers[q.id].trim().length > 0);
      }).length;

      onProgressChange({
        sessionId: mySession.id,
        currentQIndex: qIndex,
        answeredCount: nextCount,
        idleHesitation: false,
      });
    }
  };

  const handleFileChange = async (qId: string, file: File | undefined, qIndex: number) => {
    setUploadErrors((prev) => ({ ...prev, [qId]: '' }));
    if (!file) return;
    try {
      const payload = await readFileAsPayload(file);
      if (payload.isLargeDirect || file.size > MAX_INLINE_BASE64_BYTES) {
        rawLargeFilesRef.current[qId] = file;
      } else {
        delete rawLargeFilesRef.current[qId];
      }
      setFilePayloads((prev) => ({ ...prev, [qId]: payload }));
      recordAnswer(qId, payload.name, qIndex);
    } catch (err) {
      setUploadErrors((prev) => ({
        ...prev,
        [qId]: err instanceof Error ? err.message : 'Invalid file.',
      }));
    }
  };

  const handleLinkChange = (qId: string, linkValue: string, qIndex: number) => {
    setExternalLinks((prev) => ({ ...prev, [qId]: linkValue }));
    if (!filePayloads[qId]) {
      recordAnswer(qId, linkValue.trim(), qIndex);
    } else if (mySession) {
      lastActivityRef.current = Date.now();
      if (idleHesitation) setIdleHesitation(false);
    }
  };

  const handleManualSubmit = async () => {
    if (!mySession || !activeRound || isLocked) return;
    setSubmitError(null);

    const missing = roundQuestions.find((q) => {
      if (!q.is_required) return false;
      if (q.question_type === 'file_upload') {
        return !filePayloads[q.id] && !externalLinks[q.id]?.trim() && !answers[q.id]?.trim();
      }
      return !answers[q.id]?.trim();
    });

    if (missing) {
      setSubmitError('Please complete all required prompts before submitting.');
      return;
    }

    setSubmitting(true);
    try {
      const elapsed = Math.max(0, activeRound.duration_seconds - remainingSeconds);
      autoSubmittedRef.current = `${mySession.id}:${activeRound.id}`;
      await onSubmitRound({
        sessionId: mySession.id,
        roundId: activeRound.id,
        answers,
        filePayloads,
        rawLargeFiles: { ...rawLargeFilesRef.current },
        externalLinks,
        autoTimeout: false,
        timeTakenSeconds: elapsed,
      });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const roundSessions = sessions.filter((s) => s.round_id === activeRound?.id);
  const myMood = mySession
    ? deriveAvatarMood({
        escapeStatus: mySession.escape_status,
        remainingRatio,
        idleHesitation,
        isLive,
      })
    : 'calm_focus';

  const clockColor =
    isEscaped || (!isLive && !isClosed)
      ? 'text-[#00F0FF]'
      : remainingRatio <= 0.1 || isClosed || isTrapped
        ? 'text-[#E71D36]'
        : remainingRatio <= 0.35
          ? 'text-[#F59E0B]'
          : 'text-[#00F0FF]';

  if (!mySession) {
    // Participant is already logged in (e.g. finished Round 1) and selected a new round (e.g. Round 2)
    if (participantIdentity && activeRound) {
      const handleJoin = async () => {
        setJoinRoundError(null);
        setJoiningRound(true);
        try {
          await onJoinRound(activeRound.id);
        } catch (err) {
          setJoinRoundError(
            err instanceof Error ? err.message : 'Unable to join this round right now.'
          );
        } finally {
          setJoiningRound(false);
        }
      };

      const activeSchedStr = formatScheduledTime(activeRoundAccess.scheduledAtIso, nowMs);
      const joinLocked =
        joiningRound ||
        activeRoundAccess.kind === 'closed' ||
        activeRoundAccess.kind === 'scheduled_countdown';

      return (
        <main className="relative z-10 mx-auto max-w-2xl px-4 py-14 text-center sm:px-6">
          <div className="mb-8 inline-flex flex-wrap justify-center gap-1 rounded-lg border border-white/10 bg-[#0A101A] p-1">
            {rounds.map((r) => {
              const rAccess = getRoundAccessState(r, nowMs);
              const rSession = findMyRoundSession(r.id);
              const navLocked = rAccess.kind === 'scheduled_countdown' && !rSession;
              return (
                <button
                  key={r.id}
                  type="button"
                  disabled={navLocked}
                  onClick={() => onSelectRound(r.id)}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                    activeRound.id === r.id
                      ? 'bg-[#101927] text-[#F8FAFC]'
                      : navLocked
                        ? 'cursor-not-allowed text-[#64748B]'
                        : 'cursor-pointer text-[#94A3B8] hover:text-white'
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

          <div className="rounded-xl border border-white/10 bg-[#0A101A]/95 p-8">
            <div className="flex justify-center">
              <CharacterAvatar
                character={participantIdentity.avatarCharacter}
                mood={activeRoundAccess.kind === 'closed' ? 'trapped_void' : 'calm_focus'}
                size={58}
              />
            </div>
            <p className="mt-4 font-mono text-xs uppercase tracking-[0.18em] text-[#00F0FF]">
              Round {activeRound.round_number} · {activeRoundAccess.shortLabel}
            </p>
            <h2 className="mt-2 font-display text-2xl font-bold text-[#F8FAFC]">
              {activeRoundAccess.kind === 'closed'
                ? `Round ${activeRound.round_number} Rift Closed`
                : activeRoundAccess.kind === 'scheduled_countdown'
                  ? `Round ${activeRound.round_number} Opens Soon`
                  : activeRoundAccess.kind === 'scheduled_waiting'
                    ? `Round ${activeRound.round_number} Not Yet Open`
                    : `Ready for ${activeRound.title}, ${participantIdentity.participantName}?`}
            </h2>
            <p className="mt-2 text-sm text-[#94A3B8]">{activeRoundAccess.detailLabel}</p>

            {/* Scheduled time / Countdown / Duration readout */}
            <div className="mx-auto mt-5 flex max-w-md flex-wrap items-center justify-center gap-4 rounded-lg border border-white/10 bg-[#050508] px-4 py-3 font-mono text-xs tabular-nums">
              {activeRoundAccess.kind === 'scheduled_countdown' && (
                <span className="inline-flex items-center gap-1.5 text-[#F59E0B]">
                  <CalendarClock className="h-4 w-4" />
                  Opens in {formatClock(activeRoundAccess.secondsUntilStart)}
                </span>
              )}
              {activeSchedStr && activeRoundAccess.kind === 'scheduled_countdown' && (
                <span className="text-[#CBD5E1]">{activeSchedStr}</span>
              )}
              <span className="inline-flex items-center gap-1.5 text-[#94A3B8]">
                <Clock className="h-3.5 w-3.5" />
                Duration {formatClock(activeRound.duration_seconds)}
              </span>
            </div>

            {joinRoundError && (
              <p className="mt-4 text-xs text-[#E71D36]">{joinRoundError}</p>
            )}

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              {participantIdentity.rosterId && (
                <button
                  type="button"
                  disabled={joinLocked}
                  onClick={() => void handleJoin()}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#E71D36] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#c8182e] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {(activeRoundAccess.kind === 'closed' ||
                    activeRoundAccess.kind === 'scheduled_countdown') && (
                    <Lock className="h-4 w-4" />
                  )}
                  <span className="tabular-nums">
                    {joiningRound
                      ? 'Entering...'
                      : activeRoundAccess.kind === 'closed'
                        ? 'Rift Closed'
                        : activeRoundAccess.kind === 'scheduled_countdown'
                          ? `Opens in ${formatClock(activeRoundAccess.secondsUntilStart)}`
                          : activeRoundAccess.kind === 'scheduled_waiting'
                            ? 'Enter Waiting Lobby'
                            : `Enter Round ${activeRound.round_number}`}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={onParticipantLogout}
                className="cursor-pointer rounded-lg border border-white/15 bg-[#050508] px-4 py-2.5 text-xs font-medium text-[#CBD5E1] hover:text-white"
              >
                Log Out
              </button>
            </div>
          </div>

          <div className="mt-6 text-left">
            <ExitRiftTracker
              sessions={sessions.filter((s) => !activeRound || s.round_id === activeRound.id)}
              totalQuestions={roundQuestions.length}
              remainingRatio={remainingRatio}
              isLive={Boolean(
                (activeRound?.status === 'live' && remainingSeconds > 0) ||
                activeRound?.status === 'paused'
              )}
              gateState={
                activeRoundAccess.kind === 'scheduled_countdown'
                  ? 'cracking'
                  : deriveGateStateFromRound(activeRound?.status, remainingSeconds)
              }
              compact
            />
          </div>
        </main>
      );
    }

    return (
      <main className="relative z-10 mx-auto flex min-h-[70vh] max-w-xl flex-col items-center justify-center px-4 text-center">
        <CharacterAvatar character="Max" mood="calm_focus" size={68} />
        <h2 className="mt-6 font-display text-2xl font-bold text-[#F8FAFC]">
          Check in to enter the arena
        </h2>
        <p className="mt-2 text-sm text-[#94A3B8]">
          Verify your registration and choose a character on the Check-In screen first.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('portal')}
          className="mt-6 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#E71D36] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#c8182e]"
        >
          <ArrowLeft className="h-4 w-4" />
          Go to Check-In
        </button>
      </main>
    );
  }

  return (
    <main className="relative z-10 mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Top Arena Status Strip */}
      <div className="mb-6 flex flex-col justify-between gap-4 border-b border-white/10 pb-5 md:flex-row md:items-center">
        <div className="flex items-center gap-4">
          <CharacterAvatar character={mySession.avatar_character} mood={myMood} size={44} />
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#94A3B8]">
              <span>{mySession.participant_name}</span>
              <span aria-hidden="true">·</span>
              <span>{mySession.avatar_character}</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#F8FAFC]">{getMoodLabel(myMood)}</span>
            </div>
            <h1 className="font-display text-2xl font-bold text-[#F8FAFC]">
              {activeRound?.title || 'Event Arena'}
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          {/* Round selector with dynamic status & future-schedule lock */}
          <div className="inline-flex flex-wrap gap-1 rounded-lg border border-white/10 bg-[#0A101A] p-1">
            {rounds.map((r) => {
              const rAccess = getRoundAccessState(r, nowMs);
              const rSession = findMyRoundSession(r.id);
              const navLocked = rAccess.kind === 'scheduled_countdown' && !rSession;
              return (
                <button
                  key={r.id}
                  type="button"
                  disabled={navLocked}
                  onClick={() => onSelectRound(r.id)}
                  title={
                    navLocked
                      ? `Round ${r.round_number} opens in ${formatClock(
                          rAccess.secondsUntilStart
                        )} · Duration ${formatClock(r.duration_seconds)}`
                      : rAccess.detailLabel
                  }
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    activeRound?.id === r.id
                      ? 'bg-[#101927] text-[#F8FAFC]'
                      : navLocked
                        ? 'cursor-not-allowed text-[#64748B]'
                        : 'cursor-pointer text-[#94A3B8] hover:text-white'
                  }`}
                >
                  {navLocked && <Lock className="h-3 w-3 text-[#F59E0B]" />}
                  <span className="tabular-nums">
                    Round {r.round_number} ·{' '}
                    {rAccess.kind === 'scheduled_countdown'
                      ? formatClock(rAccess.secondsUntilStart)
                      : rAccess.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Live Clock */}
          <div className="flex items-center gap-2.5 rounded-lg border border-white/10 bg-[#0A101A] px-4 py-2">
            <Clock className={`h-4 w-4 ${clockColor}`} />
            <span className={`font-mono text-xl font-bold tabular-nums ${clockColor}`}>
              {formatClock(remainingSeconds)}
            </span>
          </div>

          <button
            type="button"
            onClick={onParticipantLogout}
            className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/15 bg-[#0A101A] px-3.5 py-2.5 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#E71D36]/50 hover:text-[#E71D36]"
            title="Exit Arena and log out (you can return anytime with your Pass ID)"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Exit</span>
          </button>
        </div>
      </div>

      {/* Dynamic Multi-Participant Exit Rift Tracker HUD (matches Projector, Admin & Rest View!) */}
      <div className="mb-8">
        <ExitRiftTracker
          sessions={
            activeRound
              ? sessions.filter((s) => s.round_id === activeRound.id)
              : [mySession]
          }
          totalQuestions={roundQuestions.length}
          remainingRatio={remainingRatio}
          isLive={Boolean((isLive && remainingSeconds > 0) || isPaused)}
          gateState={
            activeRoundAccess.kind === 'scheduled_countdown'
              ? 'cracking'
              : deriveGateStateFromRound(activeRound?.status, remainingSeconds)
          }
          compact
          highlightSessionId={mySession.id}
        />
      </div>

      {/* End-State Banners with Gate Visual, Vecna & Dynamic Next-Round Status Panel */}
      {isEscaped && (
        <div className="mb-8 overflow-hidden rounded-xl border border-[#00F0FF]/50 bg-[#0A101A]/95">
          <RiftGatePortal
            state="open"
            compact
            caption="You crossed the dimensional gate before time ran out."
            className="rounded-none border-x-0 border-t-0"
          />
          <div className="p-8 text-center">
            <div className="flex justify-center">
              <CharacterAvatar
                character={mySession.avatar_character}
                mood="escaped_joy"
                size={68}
              />
            </div>
            <h2 className="mt-4 font-display text-3xl font-bold tracking-tight text-[#00F0FF]">
              ESCAPED TO REAL WORLD
            </h2>
            <p className="mt-2 text-sm text-[#CBD5E1]">
              Your submission time and answers for Round {activeRound?.round_number} are locked in
              immediately.
            </p>
            {renderOtherRoundsStatus()}
          </div>
        </div>
      )}

      {isTrapped && (
        <div className="mb-8 overflow-hidden rounded-xl border border-[#E71D36]/60 bg-[#0A101A]/95">
          <div className="grid sm:grid-cols-2">
            <RiftGatePortal
              state="closed"
              compact
              className="h-48 rounded-none border-x-0 border-t-0 sm:border-b-0 sm:border-r"
            />
            <VecnaPresenceCard
              tensionLevel={1}
              compact
              statusText="Answers were not submitted. Vecna hurled you into the Mind Flayer's grip."
              className="rounded-none border-0"
            />
          </div>
          <div className="p-8 text-center">
            <div className="flex justify-center">
              <CharacterAvatar
                character={mySession.avatar_character}
                mood="trapped_void"
                size={54}
                interactive={false}
              />
            </div>
            <h2 className="mt-4 font-display text-3xl font-bold tracking-tight text-[#E71D36]">
              TAKEN BY THE MIND FLAYER
            </h2>
            <p className="mt-2 text-sm text-[#CBD5E1]">
              Answers were not submitted before Round {activeRound?.round_number} closed. Vecna
              suspended you beneath the Mind Flayer in a trance.
            </p>
            {renderOtherRoundsStatus()}
          </div>
        </div>
      )}

      {/* Hesitation Alert (>15s idle while live) with Vecna presence */}
      {isLive && idleHesitation && !isEscaped && !isTrapped && (
        <div className="mb-6 overflow-hidden rounded-xl border border-[#F59E0B]/40 bg-[#0A101A]/95">
          <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
            <div className="flex flex-1 items-center gap-3 text-sm text-[#FCD34D]">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <span>
                Vecna senses hesitation... keep moving before the shadow locks the gate.
              </span>
            </div>
            <span className="font-mono text-xs uppercase tracking-wider text-[#E71D36]">
              Curse Rising
            </span>
          </div>
        </div>
      )}

      {/* Paused Banner */}
      {isPaused && !isEscaped && !isTrapped && (
        <div className="mb-6 flex items-center gap-3 rounded-lg border border-[#00F0FF]/40 bg-[#0A101A] px-4 py-3 text-sm text-[#00F0FF]">
          <Lock className="h-4 w-4 shrink-0" />
          <span>Gate frozen — timer paused by Event Head. Inputs are temporarily locked.</span>
        </div>
      )}

      {/* LOBBY VIEW (when round is scheduled) */}
      {activeRound?.status === 'scheduled' && !isEscaped && !isTrapped ? (
        <section className="space-y-6 rounded-xl border border-white/10 bg-[#0A101A]/90 p-6 sm:p-8">
          <RiftGatePortal
            state={
              activeRoundAccess.kind === 'scheduled_countdown'
                ? 'cracking'
                : deriveGateStateFromRound(activeRound.status)
            }
          />
          <div className="flex flex-col justify-between gap-4 border-b border-white/10 pb-6 sm:flex-row sm:items-end">
            <div>
              <p className="font-mono text-xs tracking-[0.18em] text-[#00F0FF]">
                {activeRoundAccess.kind === 'scheduled_countdown'
                  ? 'Scheduled · Gate Cracking'
                  : 'Gate Sealed · Waiting Lobby'}
              </p>
              <h2 className="mt-2 font-display text-2xl font-bold text-[#F8FAFC]">
                {activeRound.purpose_type || `Round ${activeRound.round_number} unlocks soon`}
              </h2>
              <p className="mt-1 text-sm text-[#94A3B8]">
                {activeRoundAccess.kind === 'scheduled_countdown' &&
                formatScheduledTime(activeRoundAccess.scheduledAtIso, nowMs)
                  ? `Scheduled for ${formatScheduledTime(
                      activeRoundAccess.scheduledAtIso,
                      nowMs
                    )} · Duration ${formatClock(activeRound.duration_seconds)}`
                  : `${roundSessions.length} participant${
                      roundSessions.length === 1 ? '' : 's'
                    } waiting · Duration ${formatClock(
                      activeRound.duration_seconds
                    )} · Launches when the Event Head starts Round ${activeRound.round_number}`}
              </p>
            </div>
            <div className="text-left sm:text-right">
              <p className="text-xs text-[#94A3B8]">
                {activeRoundAccess.kind === 'scheduled_countdown'
                  ? 'Opens in'
                  : 'Round Duration'}
              </p>
              <p className="font-mono text-3xl font-bold tabular-nums text-[#00F0FF]">
                {formatClock(
                  activeRoundAccess.kind === 'scheduled_countdown'
                    ? activeRoundAccess.secondsUntilStart
                    : activeRound.duration_seconds
                )}
              </p>
            </div>
          </div>

          {/* Kahoot-style live participant avatar grid */}
          <div className="mt-8 grid grid-cols-3 gap-5 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
            {roundSessions.map((s) => (
              <div key={s.id} className="flex flex-col items-center">
                <CharacterAvatar
                  character={s.avatar_character}
                  mood="calm_focus"
                  size={36}
                  label={s.participant_name}
                  sublabel={s.id === mySession.id ? 'You' : s.avatar_character}
                />
              </div>
            ))}
          </div>
        </section>
      ) : (
        /* ACTIVE ARENA FORM */
        <section className="space-y-6">
          {roundQuestions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 bg-[#0A101A]/80 p-10 text-center">
              <p className="font-display text-lg font-semibold text-[#F8FAFC]">
                Round {activeRound?.round_number} is standing by.
              </p>
              <p className="mt-2 text-sm text-[#94A3B8]">
                Questions will appear here automatically as soon as the round starts.
              </p>
            </div>
          ) : (
            roundQuestions.map((q, idx) => {
              const value = answers[q.id] || '';
              const uploaded = filePayloads[q.id];
              return (
                <article
                  key={q.id}
                  className="rounded-xl border border-white/10 bg-[#0A101A]/95 p-6 transition-colors hover:border-white/20"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-xs text-[#94A3B8]">
                        <span className="font-mono tabular-nums">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="uppercase">{q.question_type.replace('_', ' ')}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{q.points} pts</span>
                        {q.is_required && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#E71D36]">Required</span>
                          </>
                        )}
                      </div>
                      <h3 className="font-display text-lg font-semibold text-[#F8FAFC]">
                        {q.prompt}
                      </h3>
                    </div>
                    {value.trim() && (
                      <CheckCircle2 className="h-5 w-5 shrink-0 text-[#00F0FF]" aria-label="Answered" />
                    )}
                  </div>

                  <div className="mt-5">
                    {q.question_type === 'mcq' && (
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        {q.options.map((opt, oIdx) => {
                          const selected = value === opt;
                          return (
                            <button
                              key={`${q.id}-${oIdx}`}
                              type="button"
                              disabled={isLocked}
                              onClick={() => recordAnswer(q.id, opt, idx)}
                              className={`flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-3 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-55 ${
                                selected
                                  ? 'border-[#00F0FF] bg-[#00F0FF]/12 text-[#F8FAFC]'
                                  : 'border-white/10 bg-[#050508] text-[#CBD5E1] hover:border-white/25'
                              }`}
                            >
                              <span className="font-mono text-xs text-[#94A3B8]">
                                {String.fromCharCode(65 + oIdx)}
                              </span>
                              <span>{opt}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {q.question_type === 'short_text' && (
                      <input
                        type="text"
                        disabled={isLocked}
                        value={value}
                        onChange={(e) => recordAnswer(q.id, e.target.value, idx)}
                        placeholder="Type your response..."
                        className="w-full rounded-lg border border-white/15 bg-[#050508] px-4 py-3 text-sm text-[#F8FAFC] placeholder-[#64748B] focus:border-[#00F0FF] focus:outline-none disabled:opacity-55"
                      />
                    )}

                    {q.question_type === 'long_text' && (
                      <textarea
                        rows={4}
                        disabled={isLocked}
                        value={value}
                        onChange={(e) => recordAnswer(q.id, e.target.value, idx)}
                        placeholder="Explain your answer..."
                        className="w-full rounded-lg border border-white/15 bg-[#050508] px-4 py-3 text-sm text-[#F8FAFC] placeholder-[#64748B] focus:border-[#00F0FF] focus:outline-none disabled:opacity-55"
                      />
                    )}

                    {q.question_type === 'cipher' && (
                      <input
                        type="text"
                        disabled={isLocked}
                        value={value}
                        onChange={(e) => recordAnswer(q.id, e.target.value.toUpperCase(), idx)}
                        placeholder="ENTER DECODED KEY"
                        className="w-full rounded-lg border border-[#00F0FF]/30 bg-[#050508] px-4 py-3 font-mono text-base tracking-[0.2em] text-[#00F0FF] placeholder-[#475569] focus:border-[#00F0FF] focus:outline-none disabled:opacity-55"
                      />
                    )}

                    {q.question_type === 'file_upload' && (
                      <div className="space-y-3">
                        <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-white/20 bg-[#050508] px-4 py-6 text-center transition-colors hover:border-[#00F0FF]/50">
                          <FileUp className="h-5 w-5 text-[#00F0FF]" />
                          <span className="text-sm text-[#CBD5E1]">
                            {uploaded ? 'Replace uploaded file' : 'Select file to attach'}
                          </span>
                          <span className="text-[11px] text-[#64748B]">
                            {ACCEPT_ALL_FILE_HINT}
                          </span>
                          <input
                            type="file"
                            disabled={isLocked}
                            onChange={(e) => void handleFileChange(q.id, e.target.files?.[0], idx)}
                            className="hidden"
                          />
                        </label>

                        {uploaded && (
                          <div className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#101927] px-4 py-2.5 text-xs">
                            <div className="min-w-0">
                              <p className="truncate text-[#F8FAFC]">
                                {uploaded.name} · {formatBytes(uploaded.size)}
                              </p>
                              {uploaded.isLargeDirect && (
                                <p className="text-[11px] text-[#94A3B8]">
                                  Streams directly to Google Drive in the background after you submit
                                </p>
                              )}
                            </div>
                            {!isLocked && (
                              <button
                                type="button"
                                onClick={() => {
                                  const nextFiles = { ...filePayloads };
                                  delete nextFiles[q.id];
                                  delete rawLargeFilesRef.current[q.id];
                                  setFilePayloads(nextFiles);
                                  recordAnswer(q.id, externalLinks[q.id]?.trim() || '', idx);
                                }}
                                className="cursor-pointer text-[#94A3B8] hover:text-[#E71D36]"
                                aria-label="Remove file"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        )}
                        {uploaded?.previewUrl && (
                          <img
                            src={uploaded.previewUrl}
                            alt={uploaded.name}
                            className="max-h-48 rounded-lg border border-white/10 object-contain"
                          />
                        )}

                        <div className="rounded-lg border border-white/10 bg-[#050508] px-3.5 py-2.5">
                          <label className="flex items-center gap-2 text-[11px] font-medium text-[#94A3B8]">
                            <Link2 className="h-3.5 w-3.5 text-[#00F0FF]" />
                            Optional GitHub / Google Drive / Project Link
                          </label>
                          <input
                            type="url"
                            disabled={isLocked}
                            value={externalLinks[q.id] || ''}
                            onChange={(e) => handleLinkChange(q.id, e.target.value, idx)}
                            placeholder="https://github.com/team/repo or Google Drive link"
                            className="mt-1.5 w-full rounded-md border border-white/10 bg-[#0A101A] px-3 py-2 text-xs text-[#F8FAFC] placeholder-[#64748B] focus:border-[#00F0FF] focus:outline-none disabled:opacity-55"
                          />
                        </div>

                        {uploadErrors[q.id] && (
                          <p className="text-xs text-[#E71D36]">{uploadErrors[q.id]}</p>
                        )}
                      </div>
                    )}
                  </div>
                </article>
              );
            })
          )}

          {/* Submit Footer */}
          {roundQuestions.length > 0 && !isEscaped && !isTrapped && (
            <div className="flex flex-col items-stretch justify-between gap-4 border-t border-white/10 pt-6 sm:flex-row sm:items-center">
              <div className="text-sm text-[#94A3B8]">
                <span className="font-mono tabular-nums text-[#F8FAFC]">
                  {answeredCount} / {roundQuestions.length}
                </span>{' '}
                prompts answered
                {submitError && <p className="mt-1 text-xs text-[#E71D36]">{submitError}</p>}
              </div>
              <button
                type="button"
                disabled={isLocked || submitting}
                onClick={() => void handleManualSubmit()}
                className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#00F0FF] px-7 py-3 text-sm font-semibold text-[#050508] transition-colors hover:bg-[#38f4ff] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Send className="h-4 w-4" />
                <span>{submitting ? 'Submitting...' : 'Submit & Escape'}</span>
              </button>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
