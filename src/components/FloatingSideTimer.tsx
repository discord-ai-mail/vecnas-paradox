import { Clock, Pause } from 'lucide-react';
import type { EventRound } from '../types/event';
import { formatClock } from '../lib/formatters';

interface FloatingSideTimerProps {
  round: EventRound;
  remainingSeconds: number;
  remainingRatio: number;
  tensionLevel: number;
  /** Optional click handler to jump to the active screen */
  onClick?: () => void;
  /** Placement variant */
  placement?: 'side' | 'overlay';
}

export function FloatingSideTimer({
  round,
  remainingSeconds,
  remainingRatio,
  tensionLevel,
  onClick,
  placement = 'side',
}: FloatingSideTimerProps) {
  const isPaused = round.status === 'paused';
  const isLive = round.status === 'live';
  const isClosed = round.status === 'closed';
  const statusLabel = isPaused
    ? 'Paused'
    : isLive
      ? 'Live'
      : isClosed
        ? 'Closed'
        : 'Ready';
  const accentColor = isPaused
    ? '#F59E0B'
    : !isLive
      ? '#94A3B8'
      : tensionLevel > 0.72
        ? '#E71D36'
        : tensionLevel > 0.42
          ? '#F59E0B'
          : '#00F0FF';

  const progressPct = Math.max(0, Math.min(100, remainingRatio * 100));

  const wrapperClass =
    placement === 'overlay'
      ? 'relative'
      : 'fixed right-4 top-20 z-40 sm:right-6';

  const Container = onClick ? 'button' : 'div';

  return (
    <div className={wrapperClass}>
      <Container
        {...(onClick ? { type: 'button' as const, onClick } : {})}
        className={`group flex min-w-[168px] flex-col gap-1.5 overflow-hidden rounded-2xl border border-[#BAE6FD]/25 bg-[#071322]/85 px-4 py-3 text-left shadow-[0_12px_40px_rgba(0,0,0,0.6),0_0_24px_rgba(125,211,252,0.12)] backdrop-blur-xl transition-all ${
          onClick ? 'cursor-pointer hover:border-[#7DD3FC]/55 hover:bg-[#09192c]/90' : ''
        }`}
        aria-label={`Round ${round.round_number} timer: ${formatClock(remainingSeconds)}`}
      >
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#BAE6FD]">
            {isPaused ? (
              <Pause className="h-3 w-3 text-[#F59E0B]" />
            ) : (
              <span
                className={`h-2 w-2 rounded-full ${isLive ? 'animate-pulse' : ''}`}
                style={{ backgroundColor: accentColor, boxShadow: `0 0 8px ${accentColor}` }}
              />
            )}
            R{round.round_number} · {statusLabel}
          </span>
          <Clock className="h-3.5 w-3.5 text-[#7DD3FC]/70" />
        </div>

        <div
          className="font-mono text-3xl font-bold leading-none tracking-tight tabular-nums"
          style={{
            color: accentColor,
            textShadow: `0 0 22px ${accentColor}55`,
          }}
        >
          {formatClock(remainingSeconds)}
        </div>

        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{
              width: `${progressPct}%`,
              backgroundColor: accentColor,
              boxShadow: `0 0 10px ${accentColor}88`,
            }}
          />
        </div>
      </Container>
    </div>
  );
}
