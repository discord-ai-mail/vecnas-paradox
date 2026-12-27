import { useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import type { RoundStatus } from '../types/event';
import { VecnaAvatar, type VecnaMood } from './VecnaAvatar';

export type GateVisualState = 'sealed' | 'cracking' | 'open' | 'paused' | 'closed';

export function deriveGateStateFromRound(status: RoundStatus | undefined): GateVisualState {
  switch (status) {
    case 'live':
      return 'open';
    case 'paused':
      return 'paused';
    case 'closed':
      return 'closed';
    default:
      return 'sealed';
  }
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
  const [enraged, setEnraged] = useState(false);
  const [overrideMood, setOverrideMood] = useState<VecnaMood | null>(null);

  const autoMood: VecnaMood = enraged
    ? 'enraged'
    : hesitating
      ? 'grabbing'
      : tensionLevel >= 0.72
        ? 'cursing'
        : 'stalking';

  const vecnaMood: VecnaMood = enraged ? 'enraged' : (overrideMood ?? autoMood);

  const triggerCursePulse = () => {
    setEnraged(true);
    window.setTimeout(() => setEnraged(false), 650);
  };

  const activeThreat =
    vecnaMood === 'enraged' || vecnaMood === 'grabbing' || vecnaMood === 'cursing';
  const threatMessage = statusText || VECNA_MOOD_TEXT[vecnaMood];

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={triggerCursePulse}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          triggerCursePulse();
        }
      }}
      className={`group relative flex cursor-pointer select-none flex-col items-center justify-between overflow-hidden rounded-xl border p-5 transition-colors ${
        activeThreat ? 'border-[#E71D36]/60' : 'border-white/10 hover:border-[#E71D36]/40'
      } bg-[#050508] ${compact ? 'h-48' : 'h-72 sm:h-80'} ${className}`}
    >
      {/* Ambient crimson aura */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-500"
        style={{
          background: activeThreat
            ? 'radial-gradient(circle at 50% 42%, rgba(231,29,54,0.34), rgba(10,16,26,0.2) 52%, #050508 82%)'
            : vecnaMood === 'banished'
              ? 'radial-gradient(circle at 50% 42%, rgba(71,85,105,0.24), rgba(10,16,26,0.2) 50%, #050508 80%)'
              : 'radial-gradient(circle at 50% 42%, rgba(127,29,29,0.28), rgba(10,16,26,0.2) 50%, #050508 80%)',
        }}
      />

      {/* Miniature Grandfather Clock dial behind right shoulder */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-4 top-4 flex h-12 w-12 items-center justify-center rounded-full border border-[#F59E0B]/40 bg-[#0A101A]/85"
      >
        <span className="anim-clock-hour absolute bottom-1/2 left-1/2 h-2.5 w-[2px] -translate-x-1/2 rounded-full bg-[#F59E0B]" />
        <span className="anim-clock-minute absolute bottom-1/2 left-1/2 h-4 w-[1.5px] -translate-x-1/2 rounded-full bg-[#E71D36]" />
        <span className="h-1.5 w-1.5 rounded-full bg-[#F8FAFC]" />
      </div>

      {/* Circular dynamic VecnaAvatar matching the party characters */}
      <div
        className={`relative z-10 mt-1 flex flex-1 items-center justify-center ${
          enraged ? 'anim-gate-slam' : ''
        }`}
      >
        <VecnaAvatar
          mood={vecnaMood}
          size={compact ? 92 : 128}
          interactive
        />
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
                    className={`rounded-md border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider transition-colors ${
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
 * Pure GPU-composited interactive Mind Flayer shadow-storm creature (ZERO images).
 * Articulated swaying shadow legs, glowing cursor-tracking crimson eyes,
 * and tap-to-unleash lightning flash.
 */
export function MindFlayerCard({ tensionLevel = 0.4, className = '' }: MindFlayerCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [stormBurst, setStormBurst] = useState(false);

  const handleMove = (e: PointerEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width - 0.5) * 2.2));
    const ny = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height - 0.5) * 2.2));
    el.style.setProperty('--mx', `${(nx * 4).toFixed(2)}px`);
    el.style.setProperty('--my', `${(ny * 2.5).toFixed(2)}px`);
  };

  const handleLeave = () => {
    const el = cardRef.current;
    if (!el) return;
    el.style.setProperty('--mx', '0px');
    el.style.setProperty('--my', '0px');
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
      style={{ '--mx': '0px', '--my': '0px' } as CSSProperties}
      className={`group relative flex h-72 cursor-pointer select-none flex-col items-center justify-between overflow-hidden rounded-xl border bg-[#050508] p-5 transition-colors sm:h-80 ${
        highTension ? 'border-[#E71D36]/55' : 'border-white/10 hover:border-[#F59E0B]/45'
      } ${className}`}
    >
      {/* Storm Sky Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at 50% 35%, rgba(231,29,54,0.38) 0%, rgba(45,9,18,0.45) 45%, #050508 82%)',
        }}
      />

      {/* Lightning flash bolts on click */}
      {stormBurst && (
        <div aria-hidden="true" className="anim-bolt-flash pointer-events-none absolute inset-0">
          <span className="absolute left-[24%] top-0 h-[62%] w-[2px] rotate-12 bg-[#FEE2E2] shadow-[0_0_16px_#E71D36]" />
          <span className="absolute right-[26%] top-0 h-[56%] w-[2px] -rotate-14 bg-[#FEE2E2] shadow-[0_0_16px_#E71D36]" />
          <div className="absolute inset-0 bg-[#E71D36]/18" />
        </div>
      )}

      {/* Pure CSS Towering Mind Flayer Spider-Shadow Silhouette */}
      <div className="relative mt-2 flex h-44 w-56 items-center justify-center">
        {/* Left articulated shadow legs */}
        <span
          className="anim-flayer-leg-l absolute left-[28%] top-[28%] h-32 w-2.5 rounded-full bg-gradient-to-b from-[#09090B] via-[#1C0A0E] to-transparent"
          style={{ animationDelay: '0s' }}
        />
        <span
          className="anim-flayer-leg-l absolute left-[22%] top-[34%] h-28 w-2 rounded-full bg-gradient-to-b from-[#09090B] via-[#270A10] to-transparent"
          style={{ animationDelay: '0.6s' }}
        />
        <span
          className="anim-flayer-leg-l absolute left-[36%] top-[38%] h-24 w-2 rounded-full bg-gradient-to-b from-[#09090B] via-[#1C0A0E] to-transparent"
          style={{ animationDelay: '1.1s' }}
        />

        {/* Right articulated shadow legs */}
        <span
          className="anim-flayer-leg-r absolute right-[28%] top-[28%] h-32 w-2.5 rounded-full bg-gradient-to-b from-[#09090B] via-[#1C0A0E] to-transparent"
          style={{ animationDelay: '0.2s' }}
        />
        <span
          className="anim-flayer-leg-r absolute right-[22%] top-[34%] h-28 w-2 rounded-full bg-gradient-to-b from-[#09090B] via-[#270A10] to-transparent"
          style={{ animationDelay: '0.8s' }}
        />
        <span
          className="anim-flayer-leg-r absolute right-[36%] top-[38%] h-24 w-2 rounded-full bg-gradient-to-b from-[#09090B] via-[#1C0A0E] to-transparent"
          style={{ animationDelay: '1.3s' }}
        />

        {/* Billowing smoke crown */}
        <div
          className="anim-vecna-float relative z-10 flex h-24 w-20 flex-col items-center justify-center rounded-[52%_48%_40%_40%/46%_46%_54%_54%] border border-[#E71D36]/30 shadow-[0_0_32px_rgba(231,29,54,0.45)]"
          style={{
            background:
              'radial-gradient(circle at 50% 45%, #18181B 0%, #09090B 68%, #020204 100%)',
          }}
        >
          {/* Glowing crimson cursor-tracking eyes */}
          <div className="flex items-center gap-3">
            <span
              className="anim-vecna-eyes h-2 w-2.5 -rotate-12 rounded-full bg-[#E71D36] shadow-[0_0_12px_#E71D36]"
              style={{ transform: 'translate(var(--mx), var(--my)) rotate(-12deg)' }}
            />
            <span
              className="anim-vecna-eyes h-2 w-2.5 rotate-12 rounded-full bg-[#E71D36] shadow-[0_0_12px_#E71D36]"
              style={{ transform: 'translate(var(--mx), var(--my)) rotate(12deg)' }}
            />
          </div>
          {/* Shadow tendrils below head */}
          <div className="mt-3 flex gap-1.5">
            <span className="h-5 w-1 rounded-full bg-[#1C0A0E]" />
            <span className="h-7 w-1 rounded-full bg-[#09090B]" />
            <span className="h-5 w-1 rounded-full bg-[#1C0A0E]" />
          </div>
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
            : 'Tap to unleash a crimson storm surge.'}
        </p>
      </div>
    </div>
  );
}
