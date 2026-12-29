import { CinematicVideo } from '../components/cinematic/CinematicVideo';
import { useState } from 'react';
import { ArrowLeft, Crown, Music, VolumeX, Zap } from 'lucide-react';
import type {
  AppView,
  EventRound,
  IncidentEvent,
  ParticipantSession,
} from '../types/event';
import { ExitRiftTracker } from '../components/ExitRiftTracker';
import { deriveGateStateFromRound } from '../components/UpsideDownEntities';
import { formatClock } from '../lib/formatters';
import { computeRulerVerdict } from '../lib/rulerLogic';

interface ProjectorViewProps {
  activeRound: EventRound | undefined;
  sessions: ParticipantSession[];
  totalQuestions: number;
  incidents: IncidentEvent[];
  remainingSeconds: number;
  remainingRatio: number;
  tensionLevel: number;
  audioEnabled: boolean;
  onToggleAudio: () => void;
  onNavigate: (view: AppView) => void;
}

export function ProjectorView({
  activeRound,
  sessions,
  totalQuestions,
  incidents,
  remainingSeconds,
  remainingRatio,
  tensionLevel,
  audioEnabled,
  onToggleAudio,
  onNavigate,
}: ProjectorViewProps) {
  const [packSurgeNonce, setPackSurgeNonce] = useState(0);
  const roundSessions = activeRound
    ? sessions.filter((s) => s.round_id === activeRound.id)
    : sessions;

  const lobbyCount = roundSessions.filter((s) => s.escape_status === 'in_lobby').length;
  const runningCount = roundSessions.filter((s) => s.escape_status === 'running').length;
  const escapedCount = roundSessions.filter((s) => s.escape_status === 'escaped_real_world').length;
  const trappedCount = roundSessions.filter((s) => s.escape_status === 'trapped_upside_down').length;
  const gateState = deriveGateStateFromRound(activeRound?.status);
  const ruler = computeRulerVerdict(roundSessions, gateState);

  const isLive = activeRound?.status === 'live';
  const accentColor =
    tensionLevel > 0.72
      ? '#E71D36'
      : tensionLevel > 0.42
        ? '#F59E0B'
        : '#00F0FF';

  const filteredIncidents = incidents
    .filter(
      (evt) =>
        evt.category === 'timer' ||
        evt.category === 'join' ||
        evt.category === 'escape' ||
        evt.category === 'trapped'
    )
    .slice(-16)
    .map((evt) => ({
      id: evt.id,
      label: evt.category === 'trapped' ? 'TRAP' : evt.category.toUpperCase(),
      tone:
        evt.category === 'escape'
          ? 'text-[#00F0FF]'
          : evt.category === 'trapped'
            ? 'text-[#E71D36]'
            : 'text-[#F59E0B]',
      message: evt.message,
    }));

  const statusItems: { id: string; label: string; tone: string; message: string }[] = [];
  if (runningCount > 0) {
    statusItems.push({
      id: 'running-status',
      label: 'RUNNING',
      tone: 'text-[#F59E0B]',
      message: `${runningCount} active in Round ${activeRound?.round_number ?? 1}`,
    });
  }

  const baseTickerItems =
    filteredIncidents.length > 0 || statusItems.length > 0
      ? [...statusItems, ...filteredIncidents]
      : [
          {
            id: 'standby',
            label: 'TIMER',
            tone: 'text-[#F59E0B]',
            message: activeRound
              ? `Round ${activeRound.round_number} standing by — awaiting Head launch signal`
              : 'Waiting for round configuration',
          },
        ];

  const repeatCount = Math.max(1, Math.ceil(6 / baseTickerItems.length));
  const tickerTrack = Array.from({ length: repeatCount }, (_, r) =>
    baseTickerItems.map((item) => ({ ...item, _rep: r }))
  ).flat();
  const tickerDurationSec = Math.max(58, tickerTrack.length * 8);

  return (
    <div className="vp-projector relative z-10 flex min-h-screen flex-col justify-between overflow-hidden bg-[#050508]/60">
      <CinematicVideo src="/cinematics/upside-down-stage-loop.mp4" poster="/cinematics/upside-down-stage-loop.jpg" loop className="vp-projector__film z-0 opacity-45" />
      {/* Pure CSS Animated Mind Flayer Storm + Vecna Shadow Stage Backdrop (zero images) */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
        <div
          className="absolute inset-0 transition-colors duration-700"
          style={{
            background: `radial-gradient(ellipse at 50% 18%, ${accentColor}26 0%, rgba(25,6,12,0.55) 45%, #050508 82%)`,
          }}
        />
        {/* Subtle looming Mind Flayer spider-shadow legs in the stage sky */}
        <div
          className="absolute left-1/2 top-[-2%] flex -translate-x-1/2 items-start justify-center transition-opacity duration-700"
          style={{ opacity: 0.16 + tensionLevel * 0.34 }}
        >
          <span className="anim-flayer-leg-l mr-20 h-64 w-3 rounded-full bg-gradient-to-b from-[#000] via-[#3B0814] to-transparent" />
          <span className="anim-flayer-leg-l mr-12 h-80 w-4 rounded-full bg-gradient-to-b from-[#000] via-[#450A14] to-transparent" />
          <span className="h-32 w-24 rounded-b-full bg-black shadow-[0_0_60px_rgba(231,29,54,0.45)]" />
          <span className="anim-flayer-leg-r ml-12 h-80 w-4 rounded-full bg-gradient-to-b from-[#000] via-[#450A14] to-transparent" />
          <span className="anim-flayer-leg-r ml-20 h-64 w-3 rounded-full bg-gradient-to-b from-[#000] via-[#3B0814] to-transparent" />
        </div>
        {/* Glowing crimson eyes watching from the stage storm */}
        <div
          className="absolute left-1/2 top-[7%] flex -translate-x-1/2 items-center gap-7 transition-opacity duration-700"
          style={{ opacity: isLive ? 0.35 + tensionLevel * 0.5 : 0.18 }}
        >
          <span className="anim-vecna-eyes h-2.5 w-4 -rotate-12 rounded-full bg-[#E71D36] shadow-[0_0_18px_#E71D36]" />
          <span className="anim-vecna-eyes h-2.5 w-4 rotate-12 rounded-full bg-[#E71D36] shadow-[0_0_18px_#E71D36]" />
        </div>
      </div>

      {/* Minimal top edge controls */}
      <header className="relative z-10 flex items-center justify-between px-8 py-5">
        <div className="flex items-center gap-3 text-xs tracking-[0.22em] text-[#CBD5E1]">
          <span className="font-display text-base font-bold tracking-tight text-[#F8FAFC]">
            Vecna&apos;s Paradox
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono text-[#94A3B8]">
            Round {activeRound?.round_number ?? 1}
          </span>
        </div>

        <div className="flex items-center gap-2.5 opacity-70 transition-opacity hover:opacity-100">
          <button
            type="button"
            onClick={onToggleAudio}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
              audioEnabled
                ? 'border-[#00F0FF]/50 bg-[#00F0FF]/15 text-[#00F0FF]'
                : 'border-white/15 bg-[#0A101A]/80 text-[#E2E8F0] hover:border-white/30'
            }`}
          >
            {audioEnabled ? <Music className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            {audioEnabled ? 'Music On' : 'Play Music'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-[#0A101A]/80 px-3 py-1.5 text-xs text-[#E2E8F0] hover:border-white/30"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Admin
          </button>
        </div>
      </header>

      {/* Center Stage: Giant Clock + Full-width Live Escape Track */}
      <main className="relative z-10 mx-auto flex w-full max-w-[1600px] flex-1 flex-col justify-center gap-10 px-8 py-4">
        <div className="text-center">
          <p className="font-mono text-sm tracking-[0.24em] text-[#94A3B8]">
            {activeRound?.title || 'Round 1'} ·{' '}
            <span style={{ color: accentColor }}>
              {deriveGateStateFromRound(activeRound?.status) === 'open'
                ? 'GATE OPEN'
                : deriveGateStateFromRound(activeRound?.status) === 'paused'
                  ? 'GATE FROZEN'
                  : deriveGateStateFromRound(activeRound?.status) === 'closed'
                    ? 'GATE CLOSED'
                    : 'GATE SEALED'}
            </span>
          </p>
          <div
            className="mt-2 font-mono text-[clamp(4.5rem,12vw,10.5rem)] font-bold leading-none tracking-tight tabular-nums transition-colors duration-500"
            style={{
              color: accentColor,
              textShadow: `0 0 42px ${accentColor}44`,
            }}
          >
            {formatClock(remainingSeconds)}
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-6 text-sm text-[#CBD5E1] tabular-nums">
            <span>
              In Lobby <strong className="font-mono text-[#F8FAFC]">{lobbyCount}</strong>
            </span>
            <span aria-hidden="true" className="text-white/25">
              ·
            </span>
            <span>
              Running <strong className="font-mono text-[#F59E0B]">{runningCount}</strong>
            </span>
            <span aria-hidden="true" className="text-white/25">
              ·
            </span>
            <span>
              Escaped <strong className="font-mono text-[#00F0FF]">{escapedCount}</strong>
            </span>
            <span aria-hidden="true" className="text-white/25">
              ·
            </span>
            <span>
              Trapped <strong className="font-mono text-[#E71D36]">{trappedCount}</strong>
            </span>
          </div>
        </div>

        <ExitRiftTracker
          sessions={roundSessions}
          totalQuestions={totalQuestions}
          remainingRatio={remainingRatio}
          isLive={Boolean(isLive || activeRound?.status === 'paused')}
          gateState={gateState}
          packSurgeNonce={packSurgeNonce}
        />

        {/* Dynamic Ruler Declaration & 1:1 Demodog Pack Control Strip */}
        <div
          className="flex flex-col items-center justify-between gap-4 rounded-xl border bg-[#0A101A]/90 px-6 py-4 backdrop-blur-md transition-colors duration-500 lg:flex-row"
          style={{ borderColor: `${ruler.accent}44` }}
        >
          <div className="flex items-center gap-3.5">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
                ruler.isFinal ? 'anim-ruler-crown' : ''
              }`}
              style={{
                borderColor: `${ruler.accent}66`,
                backgroundColor: `${ruler.accent}18`,
                color: ruler.accent,
                boxShadow: `0 0 22px ${ruler.accent}33`,
              }}
            >
              <Crown className="h-5 w-5" />
            </div>
            <div>
              <p
                className="font-display text-lg font-bold leading-tight"
                style={{ color: ruler.accent }}
              >
                {ruler.label}
              </p>
              <p className="mt-0.5 text-xs text-[#CBD5E1]">{ruler.subtitle}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-4 font-mono text-xs text-[#94A3B8] tabular-nums">
            <span>
              Demodogs <strong className="text-[#E71D36]">{ruler.demodogCount}</strong>
            </span>
            {ruler.total > 0 && (
              <>
                <span aria-hidden="true" className="text-white/20">|</span>
                <span>
                  <strong className="text-[#E71D36]">{ruler.vecnaThreshold}+</strong> Trapped: Vecna
                </span>
                {ruler.demodogTieAt !== null && (
                  <span>
                    <strong className="text-[#F59E0B]">{ruler.demodogTieAt}–{ruler.demodogTieAt}</strong>: Demodog
                  </span>
                )}
                <span>
                  <strong className="text-[#00F0FF]">{ruler.charactersThreshold}+</strong> Escaped: Survivors
                </span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setPackSurgeNonce((n) => n + 1)}
            className="inline-flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg border border-[#E71D36]/55 bg-[#E71D36]/15 px-4 py-2 text-xs font-semibold text-[#FCA5A5] transition-all hover:bg-[#E71D36]/25 hover:text-white"
          >
            <Zap className="h-3.5 w-3.5" />
            Release Pack Surge
          </button>
        </div>
      </main>

      {/* Bottom Auto-Scrolling Live Status Ticker */}
      <footer className="relative z-10 overflow-hidden border-t border-white/10 bg-[#050508]/90 py-3.5">
        <div
          className="anim-ticker flex w-max items-center gap-12 whitespace-nowrap px-6 font-mono text-sm"
          style={{ animationDuration: `${tickerDurationSec}s` }}
        >
          {[...tickerTrack, ...tickerTrack].map((evt, idx) => (
            <span key={`${evt.id}-${evt._rep}-${idx}`} className="inline-flex items-center gap-3 text-[#CBD5E1]">
              <span className={evt.tone}>{evt.label}</span>
              <span>{evt.message}</span>
            </span>
          ))}
        </div>
      </footer>
    </div>
  );
}
