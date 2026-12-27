import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import type { ParticipantSession } from '../types/event';
import { CharacterAvatar, deriveAvatarMood } from './CharacterAvatar';
import { VecnaAvatar, type VecnaMood } from './VecnaAvatar';
import type { GateVisualState } from './UpsideDownEntities';

interface ExitRiftTrackerProps {
  sessions: ParticipantSession[];
  totalQuestions: number;
  remainingRatio: number; // 1 -> 0
  isLive: boolean;
  gateState?: GateVisualState;
  compact?: boolean;
  highlightSessionId?: string;
}

/**
 * Two-world interactive chase lane split by the Dimensional Exit Gate flare:
 * - Left ~78% (Upside Down): Mind Flayer sky, creeping vines, bare trees, ash spores,
 *   and circular dynamic Vecna chasing.
 *   1) When Vecna reaches a live runner, he grabs them on his vine wall and pulls soul orbs.
 *   2) If answers are NOT submitted (timeout / gate closed), Vecna throws & hangs the
 *      character up onto the Mind Flayer — turning them pale with blank white idle eyes!
 * - Center divider (Exit Gate): Living, progress-reactive & clickable rift flare.
 * - Right ~22% (Real World · Outside the Rift): Safe calm twilight area!
 *   Submitted/escaped characters physically cross OUTSIDE the Gate flare onto the Real World side!
 */
export function ExitRiftTracker({
  sessions,
  totalQuestions,
  remainingRatio,
  isLive,
  gateState,
  compact = false,
  highlightSessionId,
}: ExitRiftTrackerProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const prevAnsweredRef = useRef<Record<string, number>>({});
  const prevTrappedRef = useRef<Record<string, boolean>>({});
  const [stormFlash, setStormFlash] = useState(false);
  const [vecnaLunge, setVecnaLunge] = useState(false);
  const [throwFlash, setThrowFlash] = useState(false);
  const [gatePulse, setGatePulse] = useState(false);
  const [escapeBursts, setEscapeBursts] = useState<Record<string, number>>({});
  const [manualGatePreview, setManualGatePreview] = useState(false);

  const effectiveGate: GateVisualState = gateState ?? (isLive ? 'open' : 'sealed');
  const gateLeftPct = compact ? 75 : 79; // Divider separating Upside Down (left) from Real World (right)
  const maxUpsideDownPct = gateLeftPct - (compact ? 6 : 5);
  const flayerLeftPct = gateLeftPct * 0.5;

  const shadowProgress =
    effectiveGate === 'open' || effectiveGate === 'paused'
      ? Math.min(maxUpsideDownPct - 4, Math.max(0, (1 - remainingRatio) * (maxUpsideDownPct - 4)))
      : effectiveGate === 'closed'
        ? maxUpsideDownPct - 2
        : 0;

  const tension = Math.max(0, Math.min(1, 1 - remainingRatio));
  const isGateOpen = effectiveGate === 'open' || manualGatePreview;
  const isGatePaused = effectiveGate === 'paused' && !manualGatePreview;
  const isGateCracking = effectiveGate === 'cracking' && !manualGatePreview;
  const isGateClosed = effectiveGate === 'closed' && !manualGatePreview;

  // Trigger cyan "Break Free" burst & Gate flare whenever answered_count increases
  useEffect(() => {
    const newBursts: Record<string, number> = {};
    let triggeredAny = false;
    for (const s of sessions) {
      const prev = prevAnsweredRef.current[s.id];
      if (typeof prev === 'number' && s.answered_count > prev) {
        newBursts[s.id] = Date.now();
        triggeredAny = true;
      }
      prevAnsweredRef.current[s.id] = s.answered_count;
    }
    if (triggeredAny) {
      setEscapeBursts((cur) => ({ ...cur, ...newBursts }));
      setGatePulse(true);
      const t = window.setTimeout(() => {
        setGatePulse(false);
        setEscapeBursts((cur) => {
          const next = { ...cur };
          for (const k of Object.keys(newBursts)) {
            if (next[k] === newBursts[k]) delete next[k];
          }
          return next;
        });
      }, 620);
      return () => window.clearTimeout(t);
    }
  }, [sessions]);

  // Trigger dramatic throw flash & storm whenever a participant becomes trapped (not submitted)
  useEffect(() => {
    let newlyTrapped = false;
    for (const s of sessions) {
      const isNowTrapped =
        s.escape_status === 'trapped_upside_down' ||
        (effectiveGate === 'closed' && s.escape_status !== 'escaped_real_world');
      if (prevTrappedRef.current[s.id] === false && isNowTrapped) {
        newlyTrapped = true;
      }
      prevTrappedRef.current[s.id] = isNowTrapped;
    }
    if (newlyTrapped) {
      setThrowFlash(true);
      setStormFlash(true);
      const t = window.setTimeout(() => {
        setThrowFlash(false);
        setStormFlash(false);
      }, 950);
      return () => window.clearTimeout(t);
    }
  }, [sessions, effectiveGate]);

  const safeTotal = Math.max(1, totalQuestions);
  const runnerData = sessions.map((s) => {
    const hasEscaped = s.escape_status === 'escaped_real_world';
    const isTrappedFinal = s.escape_status === 'trapped_upside_down';
    const isHungOnFlayer =
      !hasEscaped && (isTrappedFinal || effectiveGate === 'closed');

    const ratio = hasEscaped
      ? 1
      : totalQuestions > 0
        ? Math.min(0.95, s.answered_count / safeTotal)
        : s.escape_status === 'running'
          ? 0.16
          : 0.05;

    // Escaped characters cross RIGHT THROUGH the Exit Gate into the Real World side!
    const upsideDownX = 9 + ratio * (maxUpsideDownPct - 9);
    const realWorldX = gateLeftPct + (compact ? 12.5 : 10.5);
    const rawLeftPct = hasEscaped ? realWorldX : upsideDownX;

    const vecnaReached =
      !hasEscaped &&
      !isHungOnFlayer &&
      isLive &&
      shadowProgress + 5 >= upsideDownX;

    return {
      session: s,
      ratio,
      rawLeftPct,
      hasEscaped,
      isHungOnFlayer,
      isGrabbed: vecnaReached,
      escapingNow: Boolean(escapeBursts[s.id]),
    };
  });

  const hungRunners = runnerData.filter((r) => r.isHungOnFlayer);
  const grabbedRunners = runnerData.filter((r) => r.isGrabbed);
  const escapedCount = runnerData.filter((r) => r.hasEscaped).length;
  const vecnaIsGrabbing = grabbedRunners.length > 0 || vecnaLunge;
  const hasFlayerVictims = hungRunners.length > 0;
  const maxRunnerRatio = runnerData.reduce((m, r) => (r.hasEscaped ? m : Math.max(m, r.ratio)), 0);

  const vecnaMood: VecnaMood =
    vecnaIsGrabbing
      ? 'grabbing'
      : hasFlayerVictims || isGateClosed
        ? 'enraged'
        : escapedCount > 0 && runnerData.every((r) => r.hasEscaped)
          ? 'banished'
          : tension >= 0.65
            ? 'cursing'
            : 'stalking';

  const gateOpenFactor = isGateOpen
    ? Math.max(0.48, Math.min(1, 0.5 + maxRunnerRatio * 0.5 + (gatePulse || escapedCount > 0 ? 0.2 : 0)))
    : isGatePaused
      ? 0.42
      : isGateCracking
        ? 0.22
        : 0;
  const gateShutterPct = `${Math.round(gateOpenFactor * 100)}%`;
  const gateTearWidth = isGateOpen
    ? Math.round((compact ? 12 : 24) + gateOpenFactor * (compact ? 12 : 24))
    : isGatePaused
      ? compact ? 8 : 16
      : isGateCracking
        ? 5
        : 2;

  const handleMove = (e: PointerEvent<HTMLDivElement>) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width - 0.5) * 2));
    const ny = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height - 0.5) * 2));
    el.style.setProperty('--tx', `${(nx * 2.5).toFixed(2)}px`);
    el.style.setProperty('--ty', `${(ny * 1.8).toFixed(2)}px`);
  };

  const handleLeave = () => {
    const el = trackRef.current;
    if (!el) return;
    el.style.setProperty('--tx', '0px');
    el.style.setProperty('--ty', '0px');
  };

  const triggerStorm = () => {
    setStormFlash(true);
    window.setTimeout(() => setStormFlash(false), 540);
  };

  const triggerVecnaGrab = () => {
    setVecnaLunge(true);
    setThrowFlash(true);
    setStormFlash(true);
    window.setTimeout(() => {
      setVecnaLunge(false);
      setThrowFlash(false);
      setStormFlash(false);
    }, 900);
  };

  const triggerGateInteract = () => {
    setGatePulse(true);
    if (!isLive && effectiveGate !== 'closed') {
      setManualGatePreview(true);
      window.setTimeout(() => setManualGatePreview(false), 1200);
    }
    window.setTimeout(() => setGatePulse(false), 560);
  };

  const gateHeaderLabel = isGateOpen
    ? escapedCount > 0
      ? `Gate Open · ${escapedCount} Escaped`
      : 'Gate Open'
    : isGatePaused
      ? 'Gate Frozen'
      : isGateCracking
        ? 'Gate Cracking'
        : isGateClosed
          ? 'Gate Closed'
          : 'Gate Sealed';

  const gateHeaderColor = isGateOpen
    ? 'text-[#00F0FF]'
    : isGatePaused
      ? 'text-[#7DD3FC]'
      : isGateCracking
        ? 'text-[#F59E0B]'
        : isGateClosed
          ? 'text-[#E71D36]'
          : 'text-[#94A3B8]';

  const vecnaLeftPct = Math.max(compact ? 7.5 : 6, Math.min(maxUpsideDownPct - 6, shadowProgress));
  const shadowWidthPct = Math.min(gateLeftPct, shadowProgress + 4);

  const upsideDownHeaderText = hasFlayerVictims
    ? `Mind Flayer holds ${hungRunners.length} — not submitted`
    : grabbedRunners.length > 0
      ? `Vecna grabbed ${grabbedRunners.length} — answer to escape!`
      : "Upside Down · Vecna's Shadow";

  let flayerIdx = 0;

  return (
    <div
      className={`relative overflow-hidden rounded-xl border ${
        vecnaIsGrabbing || hasFlayerVictims ? 'border-[#E71D36]/60' : 'border-white/10'
      } bg-[#0A101A]/90 transition-colors duration-300 ${compact ? 'px-4 py-3' : 'px-6 py-5'}`}
    >
      {/* Header row clearly labeling BOTH worlds separated by the Gate */}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#94A3B8]">
        <span className="font-medium text-[#E71D36]">{upsideDownHeaderText}</span>
        <span className="font-mono tabular-nums text-[#F8FAFC]">
          {isGateOpen || isGatePaused
            ? `Shadow advance ${Math.round((shadowProgress / Math.max(1, maxUpsideDownPct - 4)) * 100)}%`
            : isGateClosed
              ? hasFlayerVictims
                ? `${hungRunners.length} trapped in trance`
                : 'Rift closed'
              : gateHeaderLabel}
        </span>
        <span className={`font-medium ${gateHeaderColor}`}>Real World · {gateHeaderLabel}</span>
      </div>

      {/* Split Two-World Track Lane */}
      <div
        ref={trackRef}
        onPointerMove={handleMove}
        onPointerLeave={handleLeave}
        style={{ '--tx': '0px', '--ty': '0px' } as CSSProperties}
        className={`relative w-full select-none overflow-hidden rounded-lg border border-white/10 bg-[#050508] ${
          compact ? 'h-36' : 'h-72 md:h-80'
        }`}
      >
        {/* LEFT WORLD: Upside Down Dimension (0% -> gateLeftPct) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 overflow-hidden"
          style={{ width: `${gateLeftPct}%` }}
        >
          {/* Storm Sky */}
          <div
            className="absolute inset-0 transition-all duration-700"
            style={{
              background:
                vecnaIsGrabbing || hasFlayerVictims || isGateClosed || tension >= 0.7
                  ? 'linear-gradient(180deg, rgba(153,27,27,0.62) 0%, rgba(35,7,14,0.9) 58%, #050508 100%)'
                  : 'linear-gradient(180deg, rgba(231,29,54,0.22) 0%, rgba(15,23,42,0.78) 56%, #050508 100%)',
            }}
          />

          {/* Bare dead trees */}
          <div className="absolute inset-x-0 bottom-0 flex items-end justify-around opacity-45">
            {[32, 54, 38, 66, 46, 58, 34, 72, 42, 60, 36, 52].map((h, i) => (
              <span
                key={i}
                className="w-1.5 rounded-t-full bg-[#1C0A0F]"
                style={{ height: compact ? `${Math.round(h * 0.45)}px` : `${h}px` }}
              />
            ))}
          </div>

          {/* Floating red/ash spores */}
          {[12, 26, 40, 56, 70, 86].map((x, idx) => (
            <span
              key={x}
              className="anim-spore-drift absolute bottom-2 h-1 w-1 rounded-full bg-[#FDA4AF]"
              style={{
                left: `${x}%`,
                animationDelay: `${idx * 0.9}s`,
                opacity: 0.7,
              }}
            />
          ))}

          {/* Advancing Shadow Area + Hanging Vine Ceiling inside Upside Down */}
          <div
            className="absolute inset-y-0 left-0 transition-[width] duration-700 ease-out"
            style={{
              width: `${Math.min(100, (shadowWidthPct / gateLeftPct) * 100)}%`,
              background:
                'linear-gradient(90deg, rgba(127,29,29,0.74) 0%, rgba(231,29,54,0.42) 78%, rgba(231,29,54,0.12) 100%)',
            }}
          >
            <div
              className="absolute inset-x-0 bottom-0 h-[3px]"
              style={{
                background: 'linear-gradient(90deg, #7F1D1D, #E71D36 80%, #F59E0B 100%)',
                boxShadow: '0 0 12px rgba(231,29,54,0.85)',
              }}
            />
            <div className="absolute inset-x-0 top-0 flex justify-around">
              {[16, 26, 18, 32, 20, 28].map((vh, i) => (
                <span
                  key={i}
                  className="w-[2px] rounded-b-full bg-gradient-to-b from-[#450A0A] via-[#991B1B] to-[#E71D36]/40"
                  style={{ height: compact ? `${Math.round(vh * 0.8)}px` : `${vh * 1.9}px` }}
                />
              ))}
            </div>
          </div>

          {/* Throw Energy Surge when Vecna hurls a trapped victim up to the Mind Flayer */}
          {throwFlash && (
            <div
              aria-hidden="true"
              className="anim-vecna-throw pointer-events-none absolute left-[42%] top-[16%] h-40 w-40 -translate-x-1/2 rounded-full"
              style={{
                background:
                  'radial-gradient(circle, rgba(248,250,252,0.45) 0%, rgba(231,29,54,0.45) 45%, transparent 75%)',
              }}
            />
          )}

          {/* Lightning Flash Burst */}
          {stormFlash && (
            <div className="anim-bolt-flash absolute inset-0 z-[2]">
              <span className="absolute left-[42%] top-0 h-[72%] w-[2px] rotate-12 bg-[#FEE2E2] shadow-[0_0_16px_#E71D36]" />
              <span className="absolute left-[62%] top-0 h-[62%] w-[2px] -rotate-14 bg-[#FEE2E2] shadow-[0_0_16px_#E71D36]" />
              <div className="absolute inset-0 bg-[#E71D36]/22" />
            </div>
          )}

          {!compact && (
            <span className="absolute left-3 top-2 font-mono text-[10px] uppercase tracking-[0.18em] text-[#FCA5A5]/75">
              Upside Down
            </span>
          )}
        </div>

        {/* RIGHT WORLD: Real World / Outside the Rift (gateLeftPct -> 100%) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 overflow-hidden"
          style={{
            left: `${gateLeftPct}%`,
            background:
              'linear-gradient(180deg, rgba(14,116,144,0.34) 0%, rgba(12,74,110,0.44) 52%, rgba(6,32,50,0.92) 100%)',
          }}
        >
          {/* Soft safe daylight/cyan horizon glow */}
          <div
            className="absolute inset-x-0 bottom-0 h-[3px]"
            style={{
              background: 'linear-gradient(90deg, #00F0FF, #38BDF8, #0EA5E9)',
              boxShadow: '0 0 14px rgba(0,240,255,0.65)',
            }}
          />
          {/* Calm floating cyan sparkles */}
          {[28, 56, 78].map((x, idx) => (
            <span
              key={x}
              className="anim-spore-drift absolute bottom-3 h-1 w-1 rounded-full bg-[#A5F3FC]"
              style={{
                left: `${x}%`,
                animationDelay: `${idx * 1.1}s`,
                opacity: 0.65,
              }}
            />
          ))}
          <span
            className={`absolute inset-x-0 text-center font-mono font-semibold uppercase tracking-[0.16em] text-[#7DD3FC] ${
              compact ? 'bottom-1.5 text-[8px]' : 'top-2 text-[10px]'
            }`}
          >
            Real World
          </span>
        </div>

        {/* Towering Interactive Mind Flayer Shadow in the Upside Down Sky */}
        <button
          type="button"
          onClick={triggerStorm}
          title={
            hasFlayerVictims
              ? `Mind Flayer holding ${hungRunners.length} — click for crimson lightning`
              : 'Mind Flayer — click to trigger crimson lightning'
          }
          aria-label="Trigger Mind Flayer lightning flash"
          className={`absolute top-0 z-[5] flex -translate-x-1/2 cursor-pointer flex-col items-center border-0 bg-transparent p-0 transition-opacity duration-700 ${
            compact ? 'origin-top scale-[0.5]' : 'origin-top scale-[0.98]'
          }`}
          style={{
            left: `${flayerLeftPct}%`,
            opacity: hasFlayerVictims
              ? 0.98
              : isGateOpen || vecnaIsGrabbing
                ? 0.56 + tension * 0.36
                : 0.36,
          }}
        >
          <div
            className={`relative z-10 flex h-12 w-16 flex-col items-center justify-center rounded-[52%_48%_40%_40%/46%_46%_54%_54%] bg-[#090407] transition-shadow duration-500 ${
              hasFlayerVictims
                ? 'shadow-[0_0_40px_rgba(231,29,54,0.95),0_0_16px_rgba(248,250,252,0.3)]'
                : 'shadow-[0_0_26px_rgba(231,29,54,0.55)]'
            }`}
            style={{ transform: 'translate(var(--tx), var(--ty))' }}
          >
            <div className="flex items-center gap-3">
              <span
                className={`anim-vecna-eyes rounded-full bg-[#E71D36] -rotate-12 ${
                  hasFlayerVictims
                    ? 'h-2 w-2.5 shadow-[0_0_12px_#E71D36,0_0_6px_#F8FAFC]'
                    : 'h-1.5 w-2 shadow-[0_0_8px_#E71D36]'
                }`}
              />
              <span
                className={`anim-vecna-eyes rounded-full bg-[#E71D36] rotate-12 ${
                  hasFlayerVictims
                    ? 'h-2 w-2.5 shadow-[0_0_12px_#E71D36,0_0_6px_#F8FAFC]'
                    : 'h-1.5 w-2 shadow-[0_0_8px_#E71D36]'
                }`}
              />
            </div>
          </div>
          <div className="relative -mt-4 h-36 w-52">
            <span className="anim-flayer-leg-l absolute left-[12%] top-0 h-36 w-2.5 rounded-full bg-gradient-to-b from-[#090407] via-[#2D0912]/90 to-transparent" />
            <span
              className="anim-flayer-leg-l absolute left-[28%] top-0 h-32 w-2 rounded-full bg-gradient-to-b from-[#090407] via-[#1C0A0E]/90 to-transparent"
              style={{ animationDelay: '0.5s' }}
            />
            <span
              className="anim-flayer-leg-r absolute right-[28%] top-0 h-32 w-2 rounded-full bg-gradient-to-b from-[#090407] via-[#1C0A0E]/90 to-transparent"
              style={{ animationDelay: '0.3s' }}
            />
            <span className="anim-flayer-leg-r absolute right-[12%] top-0 h-36 w-2.5 rounded-full bg-gradient-to-b from-[#090407] via-[#2D0912]/90 to-transparent" />
          </div>
        </button>

        {/* Circular Dynamic Characterized Vecna advancing on the Upside Down side! */}
        <button
          type="button"
          onClick={triggerVecnaGrab}
          title="Vecna — click to lunge vines toward the Mind Flayer"
          aria-label="Vecna — click to lunge vines"
          className="absolute bottom-3 z-[21] -translate-x-1/2 cursor-pointer border-0 bg-transparent p-0 transition-[left] duration-700 ease-out"
          style={{
            left: `${vecnaLeftPct}%`,
            bottom: compact ? 8 : 18,
          }}
        >
          {/* Reaching crimson vine claws */}
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute left-[82%] top-[44%] h-[3.5px] rounded-full bg-gradient-to-r from-[#E71D36] to-[#F59E0B] transition-all duration-300 ${
              vecnaIsGrabbing ? 'anim-claw-reach w-12' : 'w-4'
            }`}
            style={{ boxShadow: '0 0 10px rgba(231,29,54,0.95)' }}
          />
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute left-[80%] top-[58%] h-[2.5px] rounded-full bg-gradient-to-r from-[#991B1B] to-[#E71D36] transition-all duration-300 ${
              vecnaIsGrabbing ? 'anim-claw-reach w-10' : 'w-3'
            }`}
            style={{ animationDelay: '0.2s' }}
          />
          <VecnaAvatar
            mood={vecnaMood}
            size={compact ? 48 : 64}
            label={
              compact
                ? undefined
                : vecnaIsGrabbing
                  ? 'Grabbing!'
                  : hasFlayerVictims
                    ? 'Vecna'
                    : 'Vecna'
            }
            interactive={false}
          />
        </button>

        {/* CENTER DIVIDER: Interactive Dimensional Exit Gate Flare */}
        <button
          type="button"
          onClick={triggerGateInteract}
          title="Exit Gate — click to flare open the rift"
          aria-label={`Exit Gate (${gateHeaderLabel}) — click to interact`}
          className={`absolute inset-y-0 z-[18] -translate-x-1/2 cursor-pointer overflow-hidden border-x bg-[#050508] p-0 transition-all duration-500 ${
            isGateOpen
              ? 'border-[#00F0FF]/80 shadow-[0_0_30px_rgba(0,240,255,0.65)]'
              : isGatePaused
                ? 'border-[#7DD3FC]/55 shadow-[0_0_16px_rgba(56,189,248,0.3)]'
                : isGateClosed
                  ? 'border-[#E71D36]/70'
                  : 'border-white/25 hover:border-[#00F0FF]/55'
          } ${compact ? 'w-10' : 'w-14 md:w-16'}`}
          style={{ left: `${gateLeftPct}%` }}
        >
          <div
            aria-hidden="true"
            className="absolute inset-0 transition-opacity duration-500"
            style={{
              opacity: isGateClosed || effectiveGate === 'sealed' ? 0.16 : 1,
              background: isGatePaused
                ? 'radial-gradient(ellipse at 50% 50%, #E0F2FE 0%, #00F0FF 38%, #082F49 82%)'
                : 'radial-gradient(ellipse at 50% 50%, #FFF7ED 0%, #00F0FF 28%, #E71D36 62%, #050508 92%)',
            }}
          />
          <div
            aria-hidden="true"
            className={`absolute left-1/2 top-1/2 h-[88%] -translate-x-1/2 -translate-y-1/2 rounded-full transition-all duration-500 ${
              isGateOpen || isGateCracking ? 'anim-gate-breathe' : ''
            }`}
            style={{
              width: `${gateTearWidth}px`,
              background: isGatePaused
                ? 'linear-gradient(180deg, transparent, #00F0FF, #E0F2FE, #00F0FF, transparent)'
                : 'linear-gradient(180deg, transparent, #00F0FF, #FFF7ED, #E71D36, transparent)',
              boxShadow: isGateOpen
                ? '0 0 24px rgba(0,240,255,0.95)'
                : '0 0 8px rgba(231,29,54,0.5)',
            }}
          />
          {gatePulse && (
            <span
              aria-hidden="true"
              className="anim-gate-flare pointer-events-none absolute left-1/2 top-1/2 h-14 w-14 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#00F0FF]"
            />
          )}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-1/2 border-r border-white/15 bg-[#0F172A] transition-transform duration-700 ease-out"
            style={{ transform: `translateX(-${gateShutterPct})` }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-1/2 border-l border-white/15 bg-[#0F172A] transition-transform duration-700 ease-out"
            style={{ transform: `translateX(${gateShutterPct})` }}
          />
          <span className="pointer-events-none absolute inset-x-0 bottom-1 text-center font-mono text-[7px] font-semibold uppercase tracking-wider text-[#F8FAFC] drop-shadow">
            {isGateOpen ? 'OPEN' : isGatePaused ? 'HOLD' : isGateClosed ? 'SHUT' : 'TAP'}
          </span>
        </button>

        {/* Participant Characters:
            - Escaped -> Real World side (Right)
            - Grabbed by Vecna -> Hanging Vine Wall next to Vecna (Left)
            - Not Submitted / Trapped -> THROWN & HUNG UP ON MIND FLAYER with blank white idle eyes! */}
        {runnerData.length === 0 ? (
          <div
            className="relative z-10 flex h-full items-center justify-center px-14 text-center text-xs text-[#94A3B8]"
            style={{ width: `${gateLeftPct}%` }}
          >
            Waiting for participants to enter the Upside Down
          </div>
        ) : (
          runnerData.map(
            ({ session: s, rawLeftPct, hasEscaped, isHungOnFlayer, isGrabbed, escapingNow }, idx) => {
              const mood = isHungOnFlayer
                ? 'trapped_void'
                : isGrabbed
                  ? 'cursed_critical'
                  : deriveAvatarMood({
                      escapeStatus: s.escape_status,
                      remainingRatio,
                      idleHesitation: s.idle_hesitation,
                      isLive,
                    });

              let leftPct = rawLeftPct;
              let topPct = compact ? 58 : 48 + (idx % 3) * 14;

              if (hasEscaped) {
                const rowCount = compact ? 1 : 3;
                const lane = idx % rowCount;
                topPct = compact ? 50 : 38 + lane * 22;
              } else if (isHungOnFlayer) {
                // Spread unsubmitted victims right inside the Mind Flayer's hanging shadow tentacles!
                const myFlayerIdx = flayerIdx++;
                const totalFlayer = hungRunners.length;
                const spread = compact ? 10 : Math.min(18, totalFlayer > 1 ? 30 / Math.max(1, totalFlayer - 1) : 0);
                const centered = myFlayerIdx - (totalFlayer - 1) / 2;
                const maxOffset = compact ? 20 : 28;
                leftPct = Math.max(
                  10,
                  Math.min(gateLeftPct - 10, flayerLeftPct + Math.max(-maxOffset, Math.min(maxOffset, centered * spread)))
                );
                topPct = compact ? 40 : 36 + (myFlayerIdx % 2) * 13;
              } else if (isGrabbed) {
                const rowCount = compact ? 1 : 2;
                const lane = idx % rowCount;
                leftPct = Math.min(
                  maxUpsideDownPct - 2,
                  vecnaLeftPct + (compact ? 13 : 11 + (idx % 2) * 3)
                );
                topPct = compact ? 50 : 48 + lane * 18;
              }

              const isHighlighted = highlightSessionId === s.id;

              return (
                <div
                  key={s.id}
                  className={`absolute transition-[left,top] duration-1000 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    isHungOnFlayer
                      ? 'anim-flayer-hang'
                      : isGrabbed
                        ? 'anim-hanging-sway'
                        : ''
                  }`}
                  style={{
                    left: `${leftPct}%`,
                    top: `${topPct}%`,
                    transform: 'translate(-50%, -50%)',
                    zIndex: isHighlighted ? 28 : isHungOnFlayer ? 26 : isGrabbed ? 25 : 22 + (idx % 5),
                    animationDelay: isHungOnFlayer ? `${(idx % 4) * 0.45}s` : undefined,
                  }}
                >
                  {/* Mind Flayer shadow tendril tether suspending unsubmitted white-eyed victims */}
                  {isHungOnFlayer && (
                    <div
                      aria-hidden="true"
                      className="anim-flayer-tether pointer-events-none absolute bottom-[64%] left-1/2 -translate-x-1/2"
                    >
                      <span
                        className="block w-[3.5px] rounded-full bg-gradient-to-b from-[#090407] via-[#7F1D1D] to-[#E2E8F0]"
                        style={{
                          height: compact ? '48px' : '98px',
                          boxShadow: '0 0 10px rgba(231,29,54,0.8)',
                        }}
                      />
                      <span
                        className="absolute -left-2.5 bottom-0 w-[2px] rotate-[16deg] rounded-full bg-gradient-to-b from-[#1C0A0E] via-[#991B1B] to-[#E71D36]"
                        style={{ height: compact ? '38px' : '74px' }}
                      />
                      <span
                        className="absolute -right-2.5 bottom-0 w-[2px] -rotate-[16deg] rounded-full bg-gradient-to-b from-[#1C0A0E] via-[#991B1B] to-[#E71D36]"
                        style={{ height: compact ? '38px' : '74px' }}
                      />
                    </div>
                  )}

                  {/* Hanging vines dropping onto character when grabbed by Vecna */}
                  {isGrabbed && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-[62%] left-1/2 -translate-x-1/2"
                    >
                      <span className="block h-16 w-[3px] rounded-full bg-gradient-to-b from-[#450A0A] via-[#991B1B] to-[#E71D36]" />
                      <span className="absolute -left-2 bottom-0 h-14 w-[2px] rotate-12 rounded-full bg-[#E71D36]/90" />
                      <span className="absolute -right-2 bottom-0 h-14 w-[2px] -rotate-12 rounded-full bg-[#E71D36]/90" />
                    </div>
                  )}

                  {/* Soul-pull orbs streaming from victim back into Vecna */}
                  {isGrabbed && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute left-0 top-1/2 -translate-y-1/2"
                    >
                      {[0, 0.4, 0.8].map((delay, oIdx) => (
                        <span
                          key={oIdx}
                          className="anim-soul-orb absolute h-2 w-2 rounded-full bg-[#FDE68A]"
                          style={{
                            animationDelay: `${delay}s`,
                            boxShadow: '0 0 10px #E71D36, 0 0 16px #00F0FF',
                          }}
                        />
                      ))}
                    </div>
                  )}

                  {/* Answer-triggered cyan break-free burst */}
                  {escapingNow && (
                    <span
                      aria-hidden="true"
                      className="anim-escape-burst pointer-events-none absolute left-1/2 top-1/2 h-12 w-12 rounded-full border-2 border-[#00F0FF] shadow-[0_0_20px_#00F0FF]"
                    />
                  )}

                  <CharacterAvatar
                    character={s.avatar_character}
                    mood={mood}
                    size={compact ? 46 : sessions.length > 14 ? 42 : 54}
                    label={compact ? undefined : s.participant_name}
                    interactive={!isHungOnFlayer}
                  />

                  {hasEscaped && !compact && (
                    <span className="mt-0.5 block whitespace-nowrap text-center font-mono text-[9px] font-semibold uppercase tracking-wider text-[#00F0FF]">
                      Safe
                    </span>
                  )}
                  {isHungOnFlayer && !compact && (
                    <span className="mt-0.5 block whitespace-nowrap text-center font-mono text-[9px] font-semibold uppercase tracking-wider text-[#E2E8F0]">
                      Held by Flayer
                    </span>
                  )}
                  {isGrabbed && !compact && (
                    <span className="mt-0.5 block whitespace-nowrap text-center font-mono text-[9px] font-semibold uppercase tracking-wider text-[#FCD34D]">
                      Trapped!
                    </span>
                  )}
                </div>
              );
            }
          )
        )}
      </div>
    </div>
  );
}
