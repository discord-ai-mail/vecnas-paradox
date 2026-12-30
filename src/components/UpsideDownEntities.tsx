import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import type { RoundStatus } from '../types/event';
import { VecnaAvatar, type VecnaMood } from './VecnaAvatar';

export type GateVisualState = 'sealed' | 'cracking' | 'open' | 'paused' | 'closed';

export function deriveGateStateFromRound(
  status: RoundStatus | undefined,
  remainingSeconds?: number
): GateVisualState {
  switch (status) {
    case 'live':
      return typeof remainingSeconds === 'number' && remainingSeconds <= 0
        ? 'closed'
        : 'open';
    case 'paused':
      return 'paused';
    case 'closed':
      return 'closed';
    default:
      return 'sealed';
  }
}

export type RoundDisplayPhase = 'ready' | 'live' | 'paused' | 'ended' | 'completed';

export interface RoundDisplayState {
  phase: RoundDisplayPhase;
  /** Human-readable status for Rest View, Floating Timer, and Admin headers */
  label: string;
  /** Compact uppercase label for Projector header */
  projectorLabel: string;
  /** True only while the timer is actively ticking and players are still playing */
  isActive: boolean;
  /** True once the round is over (closed, time expired, or every player resolved) */
  isOver: boolean;
  /** Derived gate visual state synchronized with timer expiry */
  gateState: GateVisualState;
}

export function deriveRoundDisplayState(
  status: RoundStatus | undefined,
  remainingSeconds: number,
  options?: { allResolved?: boolean; hasParticipants?: boolean }
): RoundDisplayState {
  const hasParticipants = Boolean(options?.hasParticipants);
  const allResolved = hasParticipants && Boolean(options?.allResolved);

  if (status === 'paused') {
    return {
      phase: 'paused',
      label: 'Paused',
      projectorLabel: 'GATE FROZEN',
      isActive: false,
      isOver: false,
      gateState: 'paused',
    };
  }

  const isExpired = status === 'live' && remainingSeconds <= 0;
  const isClosed = status === 'closed';

  if (isClosed || isExpired || (status === 'live' && allResolved)) {
    if (allResolved) {
      return {
        phase: 'completed',
        label: 'Round Completed',
        projectorLabel: 'ROUND COMPLETED',
        isActive: false,
        isOver: true,
        gateState: 'closed',
      };
    }
    return {
      phase: 'ended',
      label: 'Round Ended',
      projectorLabel: 'ROUND ENDED',
      isActive: false,
      isOver: true,
      gateState: 'closed',
    };
  }

  if (status === 'live') {
    return {
      phase: 'live',
      label: 'Live',
      projectorLabel: 'GATE OPEN',
      isActive: true,
      isOver: false,
      gateState: 'open',
    };
  }

  return {
    phase: 'ready',
    label: 'Ready',
    projectorLabel: 'GATE SEALED',
    isActive: false,
    isOver: false,
    gateState: 'sealed',
  };
}

const GATE_COPY: Record<GateVisualState, { label: string; detail: string; accent: string }> = {
  sealed: {
    label: 'Gate Sealed',
    detail: 'Click to crack the barrier open.',
    accent: '#94A3B8',
  },
  cracking: {
    label: 'Gate Cracking',
    detail: 'Red fractures are widening across the wall.',
    accent: '#F59E0B',
  },
  open: {
    label: 'Gate Open',
    detail: 'The tear is wide open. Cross before 00:00.',
    accent: '#E71D36',
  },
  paused: {
    label: 'Gate Frozen',
    detail: 'Time inside the rift is suspended.',
    accent: '#00F0FF',
  },
  closed: {
    label: 'Gate Closed',
    detail: 'The rift slammed shut.',
    accent: '#E71D36',
  },
};

const GATE_CYCLE: GateVisualState[] = ['sealed', 'cracking', 'open', 'paused', 'closed'];

interface RiftGatePortalProps {
  state: GateVisualState;
  compact?: boolean;
  interactive?: boolean;
  onStateChange?: (next: GateVisualState) => void;
  caption?: string;
  className?: string;
}

/**
 * Pure GPU-composited interactive HTML/CSS Dimensional Gate (ZERO images).
 * Click/tap to open, crack, freeze, or slam the Upside Down Gate shut.
 */
export function RiftGatePortal({
  state,
  compact = false,
  interactive = false,
  onStateChange,
  caption,
  className = '',
}: RiftGatePortalProps) {
  const [slamming, setSlamming] = useState(false);
  const copy = GATE_COPY[state];

  const tearWidth =
    state === 'open' ? 116 : state === 'paused' ? 68 : state === 'cracking' ? 28 : 4;
  const shutterOffset =
    state === 'open' ? '100%' : state === 'paused' ? '62%' : state === 'cracking' ? '30%' : '0%';
  const glowColor =
    state === 'paused'
      ? 'rgba(0,240,255,0.65)'
      : state === 'cracking'
        ? 'rgba(245,158,11,0.7)'
        : state === 'open'
          ? 'rgba(231,29,54,0.85)'
          : 'rgba(231,29,54,0.22)';

  const handleClick = () => {
    if (!interactive || !onStateChange) return;
    const idx = GATE_CYCLE.indexOf(state);
    const next = GATE_CYCLE[(idx + 1) % GATE_CYCLE.length];
    if (next === 'closed' || next === 'sealed') {
      setSlamming(true);
      window.setTimeout(() => setSlamming(false), 380);
    }
    onStateChange(next);
  };

  return (
    <div
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      aria-label={interactive ? `Gate state: ${copy.label}. Click to cycle.` : copy.label}
      onClick={handleClick}
      onKeyDown={(e) => {
        if (interactive && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          handleClick();
        }
      }}
      className={`relative select-none overflow-hidden rounded-xl border border-white/10 bg-[#050508] ${
        interactive ? 'cursor-pointer hover:border-white/25' : ''
      } ${compact ? 'h-32' : 'h-72 sm:h-80'} ${slamming ? 'anim-gate-slam' : ''} ${className}`}
    >
      {/* Layered CSS dark Upside Down core visible through the open gate */}
      <div
        aria-hidden="true"
        className="absolute inset-0 transition-opacity duration-500"
        style={{
          opacity: state === 'closed' || state === 'sealed' ? 0.18 : 1,
          background:
            state === 'paused'
              ? 'radial-gradient(ellipse at 50% 50%, #0EA5E9 0%, #082F49 28%, #050508 72%)'
              : 'radial-gradient(ellipse at 50% 50%, #FFEDD5 0%, #F59E0B 14%, #E71D36 36%, #4C0519 62%, #050508 82%)',
        }}
      />

      {/* Creeping CSS vines radiating from the tear */}
      {(state === 'open' || state === 'cracking' || state === 'paused') && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          {[-42, -24, -10, 14, 28, 46].map((deg, idx) => (
            <span
              key={deg}
              className="absolute left-1/2 top-1/2 h-[2px] origin-left rounded-full transition-all duration-700"
              style={{
                width: state === 'open' ? `${95 + (idx % 3) * 32}px` : '44px',
                background:
                  state === 'paused'
                    ? 'linear-gradient(90deg, #00F0FF, rgba(0,240,255,0))'
                    : 'linear-gradient(90deg, #E71D36, rgba(127,29,29,0.2), transparent)',
                transform: `translateY(${(idx - 2.5) * 18}px) rotate(${deg}deg)`,
              }}
            />
          ))}
          {[-42, -24, -10, 14, 28, 46].map((deg, idx) => (
            <span
              key={`l-${deg}`}
              className="absolute right-1/2 top-1/2 h-[2px] origin-right rounded-full transition-all duration-700"
              style={{
                width: state === 'open' ? `${95 + ((idx + 1) % 3) * 30}px` : '44px',
                background:
                  state === 'paused'
                    ? 'linear-gradient(270deg, #00F0FF, rgba(0,240,255,0))'
                    : 'linear-gradient(270deg, #E71D36, rgba(127,29,29,0.2), transparent)',
                transform: `translateY(${(idx - 2.5) * 18}px) rotate(${-deg}deg)`,
              }}
            />
          ))}
        </div>
      )}

      {/* Glowing vertical jagged tear core */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-[50%_46%_54%_48%/38%_62%_38%_62%] transition-all duration-700 ease-out ${
          state === 'open' || state === 'cracking' ? 'anim-gate-breathe' : ''
        }`}
        style={{
          width: `${tearWidth}px`,
          height: state === 'open' ? '82%' : state === 'paused' ? '72%' : '58%',
          background:
            state === 'paused'
              ? 'linear-gradient(180deg, transparent, #00F0FF 25%, #E0F2FE 50%, #00F0FF 75%, transparent)'
              : state === 'sealed' || state === 'closed'
                ? 'linear-gradient(180deg, transparent, rgba(231,29,54,0.6), transparent)'
                : 'linear-gradient(180deg, transparent, #E71D36 18%, #F59E0B 48%, #FFF7ED 52%, #E71D36 82%, transparent)',
          boxShadow: `0 0 ${state === 'open' ? 42 : 20}px ${glowColor}`,
          opacity: state === 'closed' ? 0.35 : 1,
        }}
      />

      {/* Left & Right Chamber Shutter Doors that physically pull open & slam shut */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-1/2 border-r border-white/10 bg-[#0A101A] transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
        style={{
          transform: `translateX(-${shutterOffset})`,
          backgroundImage:
            'repeating-linear-gradient(180deg, rgba(255,255,255,0.03) 0px, rgba(255,255,255,0.03) 1px, transparent 1px, transparent 28px)',
        }}
      >
        <div className="absolute right-0 top-0 h-full w-4 bg-gradient-to-l from-black/80 to-transparent" />
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 w-1/2 border-l border-white/10 bg-[#0A101A] transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
        style={{
          transform: `translateX(${shutterOffset})`,
          backgroundImage:
            'repeating-linear-gradient(180deg, rgba(255,255,255,0.03) 0px, rgba(255,255,255,0.03) 1px, transparent 1px, transparent 28px)',
        }}
      >
        <div className="absolute left-0 top-0 h-full w-4 bg-gradient-to-r from-black/80 to-transparent" />
      </div>

      {/* Floating rift sparks when open */}
      {(state === 'open' || state === 'cracking') && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          {[18, 34, 48, 62, 74, 84].map((x, idx) => (
            <span
              key={x}
              className="anim-spore-drift absolute bottom-8 h-1.5 w-1.5 rounded-full bg-[#FDE68A]"
              style={{
                left: `${x}%`,
                animationDelay: `${idx * 0.9}s`,
                boxShadow: '0 0 8px #E71D36',
              }}
            />
          ))}
        </div>
      )}

      {/* Label footer */}
      <div className="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-[#050508]/95 via-[#050508]/70 to-transparent px-4 pb-3.5 pt-8">
        <div className="flex items-center justify-between gap-2">
          <p
            className="font-mono text-xs font-semibold uppercase tracking-[0.18em]"
            style={{ color: copy.accent }}
          >
            {copy.label}
          </p>
          {interactive && (
            <span className="text-[11px] text-[#94A3B8]">Tap to toggle</span>
          )}
        </div>
        {!compact && <p className="mt-1 text-xs text-[#CBD5E1]">{caption || copy.detail}</p>}
      </div>
    </div>
  );
}

interface VecnaPresenceCardProps {
  tensionLevel: number;
  hesitating?: boolean;
  statusText?: string;
  compact?: boolean;
  className?: string;
}

const VECNA_MOOD_OPTIONS: { id: VecnaMood; label: string }[] = [
  { id: 'stalking', label: 'Stalking' },
  { id: 'grabbing', label: 'Grabbing' },
  { id: 'cursing', label: 'Soul Pull' },
  { id: 'enraged', label: 'Enraged' },
  { id: 'banished', label: 'Blocked' },
];

const VECNA_MOOD_TEXT: Record<VecnaMood, string> = {
  stalking: 'Move your cursor or tap Vecna to wake the curse.',
  grabbing: 'Hesitation detected. Keep moving before the shadow locks on.',
  cursing: 'The vines tighten as the gate approaches 00:00.',
  enraged: 'Four chimes echo. Do not look away from the clock.',
  banished: 'Held back behind the Exit Gate flare.',
};

/**
 * Pure GPU-composited interactive Vecna character card (ZERO images).
 * Renders the circular dynamic VecnaAvatar matching CharacterAvatar,
 * miniature ticking grandfather clock, tap surge reaction, and mood selector.
 */
export function VecnaPresenceCard({
  tensionLevel,
  hesitating = false,
  statusText,
  compact = false,
  className = '',
}: VecnaPresenceCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const pendingRef = useRef<{ rx: number; ry: number } | null>(null);
  const [enraged, setEnraged] = useState(false);
  const [overrideMood, setOverrideMood] = useState<VecnaMood | null>(null);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const autoMood: VecnaMood = enraged
    ? 'enraged'
    : hesitating
      ? 'grabbing'
      : tensionLevel >= 0.72
        ? 'cursing'
        : 'stalking';

  const vecnaMood: VecnaMood = enraged ? 'enraged' : (overrideMood ?? autoMood);

  const flushTilt = () => {
    rafRef.current = null;
    const el = cardRef.current;
    const p = pendingRef.current;
    if (!el || !p) return;
    el.style.setProperty('--vrx', `${p.rx.toFixed(1)}deg`);
    el.style.setProperty('--vry', `${p.ry.toFixed(1)}deg`);
  };

  const handleCardMove = (e: PointerEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width - 0.5) * 2));
    const ny = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height - 0.5) * 2));
    pendingRef.current = { rx: -ny * 10, ry: nx * 12 };
    if (rafRef.current === null) {
      rafRef.current = window.requestAnimationFrame(flushTilt);
    }
  };

  const handleCardLeave = () => {
    pendingRef.current = { rx: 0, ry: 0 };
    if (rafRef.current === null) {
      rafRef.current = window.requestAnimationFrame(flushTilt);
    }
  };

  const triggerCursePulse = () => {
    setEnraged(true);
    window.setTimeout(() => setEnraged(false), 650);
  };

  const activeThreat =
    vecnaMood === 'enraged' || vecnaMood === 'grabbing' || vecnaMood === 'cursing';
  const threatMessage = statusText || VECNA_MOOD_TEXT[vecnaMood];

  return (
    <div
      ref={cardRef}
      role="button"
      tabIndex={0}
      onClick={triggerCursePulse}
      onPointerMove={handleCardMove}
      onPointerLeave={handleCardLeave}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          triggerCursePulse();
        }
      }}
      style={
        {
          perspective: '720px',
          '--vrx': '0deg',
          '--vry': '0deg',
        } as CSSProperties
      }
      className={`group relative flex cursor-pointer select-none flex-col items-center justify-between rounded-xl border p-5 transition-colors ${
        activeThreat ? 'border-[#E71D36]/60' : 'border-white/10 hover:border-[#E71D36]/45'
      } bg-[#050508] ${compact ? 'h-48' : 'h-72 sm:h-80'} ${className}`}
    >
      {/* Clipped Ambient Crimson Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl"
      >
        <div
          className="absolute inset-0 transition-opacity duration-500"
          style={{
            background: activeThreat
              ? 'radial-gradient(circle at 50% 42%, rgba(231,29,54,0.38), rgba(10,16,26,0.22) 52%, #050508 82%)'
              : vecnaMood === 'banished'
                ? 'radial-gradient(circle at 50% 42%, rgba(71,85,105,0.24), rgba(10,16,26,0.2) 50%, #050508 80%)'
                : 'radial-gradient(circle at 50% 42%, rgba(127,29,29,0.32), rgba(10,16,26,0.2) 50%, #050508 80%)',
          }}
        />
      </div>

      {/* 3D Parallax Entity Stage */}
      <div
        className="stage-3d relative z-10 flex w-full flex-1 flex-col items-center justify-center transition-transform duration-200 ease-out"
        style={{
          transform: 'rotateX(var(--vrx)) rotateY(var(--vry))',
        }}
      >
        {/* Floating 3D Grandfather Clock dial behind right shoulder */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-0 top-0 flex h-12 w-12 items-center justify-center rounded-full border border-[#F59E0B]/45 bg-[#0A101A]/90 shadow-[0_0_16px_rgba(245,158,11,0.22)]"
          style={{ transform: 'translateZ(20px)' }}
        >
          <span className="anim-clock-hour absolute bottom-1/2 left-1/2 h-2.5 w-[2px] -translate-x-1/2 rounded-full bg-[#F59E0B]" />
          <span className="anim-clock-minute absolute bottom-1/2 left-1/2 h-4 w-[1.5px] -translate-x-1/2 rounded-full bg-[#E71D36]" />
          <span className="h-1.5 w-1.5 rounded-full bg-[#F8FAFC]" />
        </div>

        {/* Pop-out 3D circular VecnaAvatar */}
        <div
          className={enraged ? 'anim-3d-lunge' : ''}
          style={{ transform: 'translateZ(30px)' }}
        >
          <VecnaAvatar
            mood={vecnaMood}
            size={compact ? 68 : 104}
            interactive
          />
        </div>
      </div>

      {/* Text caption & interactive mood selector */}
      <div className="relative z-10 w-full text-center">
        <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#E71D36]">
          Entity · Ruler of the Rift
        </p>
        <h3 className="mt-0.5 font-display text-lg font-bold text-[#F8FAFC]">Vecna</h3>
        {!compact && (
          <>
            <p className="mt-1 text-xs text-[#CBD5E1]">{threatMessage}</p>
            <div
              className="mt-2.5 flex flex-wrap items-center justify-center gap-1"
              onClick={(e) => e.stopPropagation()}
            >
              {VECNA_MOOD_OPTIONS.map((opt) => {
                const active = vecnaMood === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setOverrideMood(opt.id)}
                    className={`cursor-pointer rounded-md border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider transition-colors ${
                      active
                        ? 'border-[#E71D36] bg-[#E71D36]/20 text-[#FCA5A5]'
                        : 'border-white/10 bg-[#0A101A]/80 text-[#94A3B8] hover:border-white/25 hover:text-[#F8FAFC]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

interface MindFlayerCardProps {
  tensionLevel?: number;
  className?: string;
}

/**
 * Pure GPU-composited multi-layer CSS 3D Mind Flayer shadow-storm sovereign (ZERO WebGL).
 * Six articulated legs separated across 3 real Z-depth planes, floating 3D smoke crown,
 * glowing cursor-tracking crimson eyes, depth-layered lightning surge, and rAF tilt.
 */
export function MindFlayerCard({ tensionLevel = 0.4, className = '' }: MindFlayerCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const pendingRef = useRef<{ rx: number; ry: number; mx: number; my: number } | null>(null);
  const [stormBurst, setStormBurst] = useState(false);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const flushVars = () => {
    rafRef.current = null;
    const el = cardRef.current;
    const p = pendingRef.current;
    if (!el || !p) return;
    el.style.setProperty('--frx', `${p.rx.toFixed(1)}deg`);
    el.style.setProperty('--fry', `${p.ry.toFixed(1)}deg`);
    el.style.setProperty('--mx', `${p.mx.toFixed(2)}px`);
    el.style.setProperty('--my', `${p.my.toFixed(2)}px`);
  };

  const handleMove = (e: PointerEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width - 0.5) * 2.2));
    const ny = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height - 0.5) * 2.2));
    pendingRef.current = {
      rx: -ny * 12,
      ry: nx * 15,
      mx: nx * 4.5,
      my: ny * 2.8,
    };
    if (rafRef.current === null) {
      rafRef.current = window.requestAnimationFrame(flushVars);
    }
  };

  const handleLeave = () => {
    pendingRef.current = { rx: 0, ry: 0, mx: 0, my: 0 };
    if (rafRef.current === null) {
      rafRef.current = window.requestAnimationFrame(flushVars);
    }
  };

  const triggerLightning = () => {
    setStormBurst(true);
    window.setTimeout(() => setStormBurst(false), 580);
  };

  const highTension = stormBurst || tensionLevel >= 0.65;

  return (
    <div
      ref={cardRef}
      role="button"
      tabIndex={0}
      onClick={triggerLightning}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          triggerLightning();
        }
      }}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      style={
        {
          perspective: '720px',
          '--frx': '0deg',
          '--fry': '0deg',
          '--mx': '0px',
          '--my': '0px',
        } as CSSProperties
      }
      className={`group relative flex h-72 cursor-pointer select-none flex-col items-center justify-between rounded-xl border bg-[#050508] p-5 transition-colors sm:h-80 ${
        highTension ? 'border-[#E71D36]/60' : 'border-white/10 hover:border-[#F59E0B]/50'
      } ${className}`}
    >
      {/* Clipped Storm Sky Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl"
      >
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse at 50% 35%, rgba(231,29,54,0.42) 0%, rgba(45,9,18,0.48) 46%, #050508 82%)',
          }}
        />
        {stormBurst && (
          <div className="anim-bolt-flash absolute inset-0 bg-[#E71D36]/20" />
        )}
      </div>

      {/* 3D Towering Mind Flayer Spider-Shadow Stage */}
      <div
        className={`stage-3d relative mt-1 flex h-44 w-56 items-center justify-center transition-transform duration-200 ease-out ${
          stormBurst ? 'anim-3d-lunge' : ''
        }`}
        style={{
          transform: 'rotateX(var(--frx)) rotateY(var(--fry))',
        }}
      >
        {/* Depth Plane A: Far articulated arachnid shadow-smoke tentacles (Z: -18px) */}
        <svg
          viewBox="0 0 220 176"
          className="stage-3d pointer-events-none absolute inset-0 h-full w-full overflow-visible opacity-75"
          style={{ transform: 'translateZ(-18px)' }}
        >
          <path
            d="M86,68 C62,48 34,54 18,92 C12,112 22,140 28,166 C26,138 22,114 32,96 C46,72 68,70 86,80 Z"
            fill="#14070B"
            className="anim-tendril-writhe-a"
          />
          <path
            d="M134,68 C158,48 186,54 202,92 C208,112 198,140 192,166 C194,138 198,114 188,96 C174,72 152,70 134,80 Z"
            fill="#14070B"
            className="anim-tendril-writhe-b"
          />
        </svg>

        {/* Depth Plane B: Mid articulated spider tentacles with wispy curls (Z: 4px) */}
        <svg
          viewBox="0 0 220 176"
          className="stage-3d pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          style={{ transform: 'translateZ(4px)' }}
        >
          <defs>
            <linearGradient id="flayer-leg-org" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#090407" />
              <stop offset="55%" stopColor="#3B0814" />
              <stop offset="100%" stopColor="rgba(5,5,8,0)" />
            </linearGradient>
          </defs>
          <g className="anim-tendril-coil-l">
            <path
              d="M84,60 C54,36 22,52 8,96 C2,120 10,148 16,170 C14,142 12,118 22,96 C35,68 60,58 84,74 Z"
              fill="url(#flayer-leg-org)"
            />
            <path
              d="M28,74 C14,68 4,76 0,92 C7,82 15,79 28,82 Z"
              fill="#2A0710"
            />
          </g>
          <g className="anim-tendril-coil-r">
            <path
              d="M136,60 C166,36 198,52 212,96 C218,120 210,148 204,170 C206,142 208,118 198,96 C185,68 160,58 136,74 Z"
              fill="url(#flayer-leg-org)"
            />
            <path
              d="M192,74 C206,68 216,76 220,92 C213,82 205,79 192,82 Z"
              fill="#2A0710"
            />
          </g>
          {stormBurst && (
            <path
              d="M46,-6 L36,36 L52,44 L34,94 L44,98 L28,136"
              stroke="#FEE2E2"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
              className="anim-bolt-flash"
            />
          )}
        </svg>

        {/* Depth Plane C: Front sweeping jagged spider-smoke tentacles (Z: 24px) */}
        <svg
          viewBox="0 0 220 176"
          className="stage-3d pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          style={{ transform: 'translateZ(24px)' }}
        >
          <path
            d="M82,74 C56,70 36,92 32,126 C29,144 38,162 44,172 C40,152 38,134 45,116 C52,96 66,86 86,86 Z"
            fill="#1D060D"
            stroke="rgba(231,29,54,0.42)"
            strokeWidth="1"
            className="anim-tendril-writhe-b"
          />
          <path
            d="M138,74 C164,70 184,92 188,126 C191,144 182,162 176,172 C180,152 182,134 175,116 C168,96 154,86 134,86 Z"
            fill="#1D060D"
            stroke="rgba(231,29,54,0.42)"
            strokeWidth="1"
            className="anim-tendril-writhe-a"
          />
        </svg>

        {/* Depth Plane D: Floating 3D Sculpted Mind Flayer Cranium Core (Z: 34px-44px) */}
        <div
          className="anim-3d-flayer-head stage-3d relative z-10 flex h-24 w-22 flex-col items-center justify-center rounded-[52%_48%_40%_40%/46%_46%_54%_54%] border border-[#E71D36]/45"
          style={{
            background:
              'radial-gradient(circle at 38% 26%, rgba(255,140,160,0.22) 0%, transparent 45%), radial-gradient(circle at 48% 45%, #3B1820 0%, #14070B 62%, #020204 100%)',
            boxShadow:
              '0 16px 36px rgba(0,0,0,0.88), inset -4px -6px 12px rgba(0,0,0,0.75), inset 3px 3px 8px rgba(255,120,140,0.2)',
          }}
        >
          {/* Side sculpted jagged crest horns */}
          <svg
            viewBox="0 0 110 96"
            className="pointer-events-none absolute -inset-2 h-[calc(100%+16px)] w-[calc(100%+16px)] overflow-visible"
            style={{ transform: 'translateZ(-4px)' }}
          >
            <path d="M16,38 C4,28 2,16 10,8 C10,18 14,26 22,30 Z" fill="#2A0B12" />
            <path d="M94,38 C106,28 108,16 100,8 C100,18 96,26 88,30 Z" fill="#2A0B12" />
          </svg>

          {/* Glowing crimson cursor-tracking eyes floating forward (Z: 10px relative to head) */}
          <div
            className="flex items-center gap-3.5"
            style={{ transform: 'translateZ(10px)' }}
          >
            <span
              className="anim-vecna-eyes h-3 w-3.5 rounded-full bg-[#FF1744] shadow-[0_0_14px_#E71D36,0_0_22px_#FF1744]"
              style={{ transform: 'translate(var(--mx), var(--my)) rotate(-14deg)' }}
            />
            <span
              className="anim-vecna-eyes h-3 w-3.5 rounded-full bg-[#FF1744] shadow-[0_0_14px_#E71D36,0_0_22px_#FF1744]"
              style={{ transform: 'translate(var(--mx), var(--my)) rotate(14deg)' }}
            />
          </div>

          {/* Sculpted Writhing Shadow Jaw Tentacles hanging forward */}
          <svg
            viewBox="0 0 46 40"
            className="mt-1 h-9 w-11 overflow-visible"
            style={{ transform: 'translateZ(8px)' }}
          >
            <path
              d="M13,2 C8,11 4,22 9,33 C11,24 14,14 17,2 Z"
              fill="#1E070D"
              className="anim-tendril-writhe-a"
            />
            <path
              d="M21,2 C18,14 27,25 22,38 C28,27 26,14 25,2 Z"
              fill="#120408"
              className="anim-tendril-writhe-b"
            />
            <path
              d="M33,2 C38,11 42,22 37,33 C35,24 32,14 29,2 Z"
              fill="#1E070D"
              className="anim-tendril-writhe-a"
            />
          </svg>
        </div>

        {/* Depth Plane E: Foreground lightning + storm ash embers (Z: 50px) */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{ transform: 'translateZ(50px)' }}
        >
          <span className="anim-face-sparkle absolute left-[18%] top-[18%] h-1.5 w-1.5 rounded-full bg-[#FDA4AF] shadow-[0_0_8px_#E71D36]" />
          <span
            className="anim-face-sparkle absolute right-[16%] top-[24%] h-1.5 w-1.5 rounded-full bg-[#FDE68A] shadow-[0_0_8px_#F59E0B]"
            style={{ animationDelay: '0.7s' }}
          />
          {stormBurst && (
            <svg viewBox="0 0 220 176" className="anim-bolt-flash absolute inset-0 h-full w-full overflow-visible">
              <path
                d="M174,-12 L186,28 L168,38 L184,84 L170,90 L182,124"
                stroke="#FFF1F2"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            </svg>
          )}
        </div>
      </div>

      {/* Text caption */}
      <div className="relative z-10 w-full text-center">
        <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#F59E0B]">
          Entity · The Storm Sovereign
        </p>
        <h3 className="mt-0.5 font-display text-lg font-bold text-[#F8FAFC]">Mind Flayer</h3>
        <p className="mt-1 text-xs text-[#CBD5E1]">
          {stormBurst
            ? 'Crimson lightning tears across the sky!'
            : 'Move cursor for 3D depth · Tap for storm surge.'}
        </p>
      </div>
    </div>
  );
}
