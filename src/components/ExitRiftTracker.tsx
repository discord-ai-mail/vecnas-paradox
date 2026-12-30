import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { Crown } from 'lucide-react';
import type { ParticipantSession } from '../types/event';
import { CharacterAvatar, deriveAvatarMood } from './CharacterAvatar';
import { DemodogSprite, type DemodogState } from './DemodogSprite';
import { VecnaAvatar, type VecnaMood } from './VecnaAvatar';
import type { GateVisualState } from './UpsideDownEntities';
import { computeRulerVerdict } from '../lib/rulerLogic';
import { SEASON_CONFIGS, detectCurrentSeason } from '../lib/seasonTheme';

interface ExitRiftTrackerProps {
  sessions: ParticipantSession[];
  totalQuestions: number;
  remainingRatio: number; // 1 -> 0
  isLive: boolean;
  gateState?: GateVisualState;
  compact?: boolean;
  highlightSessionId?: string;
  /** Increment to trigger a dramatic live "Release Pack Surge" animation on stage */
  packSurgeNonce?: number;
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
  packSurgeNonce = 0,
}: ExitRiftTrackerProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const prevAnsweredRef = useRef<Record<string, number>>({});
  const prevTrappedRef = useRef<Record<string, boolean>>({});
  const deliveredToFlayerRef = useRef<Set<string>>(new Set());
  const handoverQueueRef = useRef<string[]>([]);
  const handoverTimerRef = useRef<number | null>(null);
  const [handingOverId, setHandingOverId] = useState<string | null>(null);
  const [stormFlash, setStormFlash] = useState(false);
  const [vecnaLunge, setVecnaLunge] = useState(false);
  const [throwFlash, setThrowFlash] = useState(false);
  const [gatePulse, setGatePulse] = useState(false);
  const [escapeBursts, setEscapeBursts] = useState<Record<string, number>>({});
  const [dogPounceId, setDogPounceId] = useState<string | null>(null);
  const [manualGatePreview, setManualGatePreview] = useState(false);
  const [packSurgeActive, setPackSurgeActive] = useState(false);

  // Trigger dramatic pack surge when parent fires packSurgeNonce
  useEffect(() => {
    if (!packSurgeNonce) return;
    setPackSurgeActive(true);
    setVecnaLunge(true);
    setStormFlash(true);
    const t = window.setTimeout(() => {
      setPackSurgeActive(false);
      setVecnaLunge(false);
      setStormFlash(false);
    }, 1400);
    return () => window.clearTimeout(t);
  }, [packSurgeNonce]);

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

  // Non-looping one-shot handover queue:
  // When a participant becomes trapped (timeout / unsubmitted / gate closed), Vecna grabs & hands
  // them ONCE to the Mind Flayer — they stay suspended there without looping while Vecna moves
  // straight on to the next trapped player or remaining sprinting/critical runners.
  useEffect(() => {
    const trappedNowIds = new Set<string>();
    for (const s of sessions) {
      const isNowTrapped =
        s.escape_status === 'trapped_upside_down' ||
        (effectiveGate === 'closed' && s.escape_status !== 'escaped_real_world');
      if (isNowTrapped) {
        trappedNowIds.add(s.id);
        const wasTrapped = prevTrappedRef.current[s.id];
        // First time mounting already trapped -> place directly with Mind Flayer (no fake replay!)
        if (wasTrapped === undefined) {
          deliveredToFlayerRef.current.add(s.id);
        } else if (wasTrapped === false && !deliveredToFlayerRef.current.has(s.id)) {
          if (!handoverQueueRef.current.includes(s.id) && handingOverId !== s.id) {
            handoverQueueRef.current.push(s.id);
          }
        }
      } else {
        deliveredToFlayerRef.current.delete(s.id);
        handoverQueueRef.current = handoverQueueRef.current.filter((id) => id !== s.id);
      }
      prevTrappedRef.current[s.id] = isNowTrapped;
    }

    // Clear stale IDs from sessions no longer present
    for (const id of Array.from(deliveredToFlayerRef.current)) {
      if (!trappedNowIds.has(id)) deliveredToFlayerRef.current.delete(id);
    }

    if (!handingOverId && handoverQueueRef.current.length > 0) {
      const nextId = handoverQueueRef.current.shift()!;
      setHandingOverId(nextId);
      setVecnaLunge(true);
      setThrowFlash(true);
      setStormFlash(true);
      if (handoverTimerRef.current) window.clearTimeout(handoverTimerRef.current);
      handoverTimerRef.current = window.setTimeout(() => {
        deliveredToFlayerRef.current.add(nextId);
        setHandingOverId((cur) => (cur === nextId ? null : cur));
        setVecnaLunge(false);
        setThrowFlash(false);
        setStormFlash(false);
      }, 1150);
    }
  }, [sessions, effectiveGate, handingOverId]);

  useEffect(() => {
    return () => {
      if (handoverTimerRef.current) window.clearTimeout(handoverTimerRef.current);
    };
  }, []);

  const safeTotal = Math.max(1, totalQuestions);
  const vecnaLeftPct = Math.max(compact ? 7.5 : 6, Math.min(maxUpsideDownPct - 6, shadowProgress));
  const shadowWidthPct = Math.min(gateLeftPct, shadowProgress + 4);
  const ruler = computeRulerVerdict(sessions, effectiveGate);

  const runnerData = sessions.map((s, idx) => {
    const hasEscaped = s.escape_status === 'escaped_real_world';
    const isTrappedFinal = s.escape_status === 'trapped_upside_down';
    const isTrappedNow = !hasEscaped && (isTrappedFinal || effectiveGate === 'closed');
    const isBeingHandedOver = isTrappedNow && handingOverId === s.id;
    const isHungOnFlayer = isTrappedNow && !isBeingHandedOver;

    const ratio = hasEscaped
      ? 1
      : totalQuestions > 0
        ? Math.min(0.95, s.answered_count / safeTotal)
        : s.escape_status === 'running'
          ? 0.16
          : 0.05;

    // Ground position pushed toward the Exit Gate by answered questions
    const baseGroundX = 24 + ratio * (maxUpsideDownPct - 24);
    const realWorldX = gateLeftPct + (compact ? 12.5 : 10.5);

    // Deterministic hunt pressure driven strictly by real timer tension, progress & hesitation
    const staggerOffset = ((idx % 4) - 1.5) * 0.05;
    const rawPressure =
      tension * 1.12 -
      ratio * 0.36 +
      (s.idle_hesitation ? 0.16 : 0) +
      staggerOffset +
      (packSurgeActive ? 0.24 : 0);
    const pressure = Math.max(0, Math.min(1.2, rawPressure));

    let dogState: DemodogState = 'released';
    let dogLeftPct = Math.min(maxUpsideDownPct - 4, vecnaLeftPct + 5 + (idx % 3) * 2.5);
    let charLeftPct = hasEscaped ? realWorldX : baseGroundX;
    let isHauling = false;
    let isHeldByVecna = false;

    if (hasEscaped) {
      // Submitted: escaped everything; Demodog recoils stunned by cyan rift blast
      dogState = 'retreating';
      dogLeftPct = Math.max(10, gateLeftPct - 11 - (idx % 3) * 3);
      charLeftPct = realWorldX;
    } else if (isBeingHandedOver) {
      // Active one-shot handover: Vecna is gripping and lifting this victim up to the Mind Flayer right now!
      dogState = 'capturing';
      isHeldByVecna = true;
      dogLeftPct = Math.max(10, flayerLeftPct - 4);
      charLeftPct = Math.max(14, flayerLeftPct);
    } else if (isHungOnFlayer) {
      // Delivered once to Mind Flayer — stays hung there (no looping!) while dogs guard or hunt remaining players
      dogState = 'guarding';
      dogLeftPct = Math.max(
        10,
        Math.min(gateLeftPct - 9, flayerLeftPct + ((idx % 5) - 2) * (compact ? 6 : 8))
      );
    } else if (!isLive && effectiveGate === 'sealed') {
      // Waiting for launch: pack crouches beside Vecna ready to release
      dogState = 'released';
      dogLeftPct = Math.max(7, vecnaLeftPct + 5 + (idx % 3) * 2.5);
    } else if (pressure >= 0.78 || shadowProgress + 4 >= baseGroundX) {
      // Held in crimson vines until submit or close!
      dogState = 'guarding';
      isHeldByVecna = true;
      dogLeftPct = Math.min(maxUpsideDownPct - 5, vecnaLeftPct + 6 + (idx % 2) * 3);
      charLeftPct = Math.min(maxUpsideDownPct - 2, vecnaLeftPct + (compact ? 13 : 11 + (idx % 2) * 3));
    } else if (pressure >= 0.56) {
      // Demodog hauling captured character back toward Vecna
      dogState = 'hauling';
      isHauling = true;
      const haulT = (pressure - 0.56) / 0.22;
      const targetX = vecnaLeftPct + (compact ? 11 : 10);
      charLeftPct = Math.max(targetX, baseGroundX - (baseGroundX - targetX) * haulT);
      dogLeftPct = Math.max(vecnaLeftPct + 5, charLeftPct - (compact ? 5.5 : 4.8));
    } else if (pressure >= 0.36) {
      dogState = 'capturing';
      dogLeftPct = Math.max(vecnaLeftPct + 4, baseGroundX - (compact ? 5 : 4.4));
    } else {
      dogState = 'chasing';
      const chaseT = Math.min(1, pressure / 0.36);
      dogLeftPct = Math.min(
        baseGroundX - 5,
        vecnaLeftPct + 5 + Math.max(0, baseGroundX - vecnaLeftPct - 10) * chaseT
      );
    }

    if (dogPounceId === s.id && !hasEscaped && !isHungOnFlayer) {
      dogState = 'capturing';
    }

    return {
      session: s,
      ratio,
      rawLeftPct: charLeftPct,
      dogLeftPct,
      dogState,
      isHauling,
      hasEscaped,
      isHungOnFlayer,
      isBeingHandedOver,
      isGrabbed: isHeldByVecna,
      escapingNow: Boolean(escapeBursts[s.id]),
    };
  });

  const hungRunners = runnerData.filter((r) => r.isHungOnFlayer);
  const grabbedRunners = runnerData.filter((r) => r.isGrabbed);
  const haulingRunners = runnerData.filter((r) => r.isHauling);
  const activeRunners = runnerData.filter((r) => !r.hasEscaped && !r.isHungOnFlayer && !r.isBeingHandedOver);
  const escapedCount = runnerData.filter((r) => r.hasEscaped).length;
  const vecnaIsGrabbing =
    Boolean(handingOverId) || grabbedRunners.length > 0 || haulingRunners.length > 0 || vecnaLunge;
  const hasFlayerVictims = hungRunners.length > 0;
  const maxRunnerRatio = runnerData.reduce((m, r) => (r.hasEscaped ? m : Math.max(m, r.ratio)), 0);

  const vecnaMood: VecnaMood =
    vecnaIsGrabbing
      ? 'grabbing'
      : ruler.winner === 'characters' && ruler.isFinal
        ? 'banished'
        : hasFlayerVictims && activeRunners.length === 0
          ? 'enraged'
          : tension >= 0.65 || activeRunners.some((r) => r.session.idle_hesitation)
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

  const triggerDogPounce = (sessionId: string) => {
    setDogPounceId(sessionId);
    setStormFlash(true);
    window.setTimeout(() => {
      setDogPounceId((cur) => (cur === sessionId ? null : cur));
      setStormFlash(false);
    }, 680);
  };

  const upsideDownHeaderText = handingOverId
    ? 'Vecna handing trapped player to Mind Flayer!'
    : hasFlayerVictims && activeRunners.length > 0
      ? `Mind Flayer holds ${hungRunners.length} · ${activeRunners.length} still hunted`
      : hasFlayerVictims
        ? `Mind Flayer holds ${hungRunners.length} — not submitted`
        : grabbedRunners.length > 0
          ? `Vecna holding ${grabbedRunners.length} — submit to break free!`
          : haulingRunners.length > 0
            ? `Demodogs hauling ${haulingRunners.length} to Vecna!`
            : sessions.length > 0
              ? `${sessions.length} Demodog${sessions.length === 1 ? '' : 's'} hunting`
              : "Upside Down · Vecna's Shadow";

  let flayerIdx = 0;

  return (
    <div
      className={`relative overflow-hidden rounded-xl border ${
        vecnaIsGrabbing || hasFlayerVictims ? 'border-[#E71D36]/60' : 'border-white/10'
      } bg-[#0A101A]/90 transition-colors duration-300 ${compact ? 'px-4 py-3' : 'px-6 py-5'}`}
    >
      {/* Header row clearly labeling BOTH worlds + Live Dynamic Ruler */}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#94A3B8]">
        <span className="font-medium text-[#E71D36]">{upsideDownHeaderText}</span>
        {sessions.length > 0 ? (
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
              ruler.isFinal ? 'anim-ruler-crown' : ''
            }`}
            style={{
              color: ruler.accent,
              borderColor: `${ruler.accent}55`,
              backgroundColor: `${ruler.accent}14`,
            }}
          >
            <Crown className="h-3 w-3" />
            {ruler.label}
          </span>
        ) : (
          <span className="font-mono tabular-nums text-[#F8FAFC]">
            {isGateOpen || isGatePaused
              ? `Shadow advance ${Math.round((shadowProgress / Math.max(1, maxUpsideDownPct - 4)) * 100)}%`
              : isGateClosed
                ? hasFlayerVictims
                  ? `${hungRunners.length} trapped in trance`
                  : 'Rift closed'
                : gateHeaderLabel}
          </span>
        )}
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
        {/* VICTORY CRACKERS (Strictly ONLY when a team wins — silent world while focused/on edge/sprinting/critical!) */}
        {ruler.isFinal && ruler.winner !== 'awaiting' && (() => {
          const seasonCfg = SEASON_CONFIGS[detectCurrentSeason()];
          const teamColors =
            ruler.winner === 'vecna'
              ? ['#E71D36', '#FF4D6D', '#FDE047', ...seasonCfg.particleColors]
              : ruler.winner === 'demodog'
                ? ['#F59E0B', '#FB923C', '#E71D36', ...seasonCfg.particleColors]
                : ['#00F0FF', '#38BDF8', '#FDE047', ...seasonCfg.particleColors];
          const burstPositions =
            ruler.winner === 'characters'
              ? [82, 88, 93, 85, 91, 87]
              : [16, 28, 42, 54, 64, 34];
          return (
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[29] overflow-hidden">
              {burstPositions.map((bx, i) => {
                const col = teamColors[i % teamColors.length];
                return (
                  <span
                    key={`win-cracker-${i}`}
                    className="anim-escape-burst absolute h-12 w-12 rounded-full border-2"
                    style={{
                      left: `${bx}%`,
                      top: `${24 + (i % 3) * 18}%`,
                      borderColor: col,
                      boxShadow: `0 0 18px ${col}`,
                      animationDelay: `${i * 0.24}s`,
                      animationIterationCount: 'infinite',
                    }}
                  />
                );
              })}
            </div>
          );
        })()}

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
            <svg
              viewBox="0 0 240 68"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-x-0 top-0 h-16 w-full overflow-visible"
            >
              {[18, 56, 98, 142, 184, 220].map((vx, i) => (
                <path
                  key={vx}
                  d={`M${vx},0 C${vx - 7},${16 + (i % 2) * 8} ${vx + 8},${34 + (i % 3) * 8} ${vx - 3},${compact ? 30 : 54 + (i % 3) * 6}`}
                  stroke={i % 2 === 0 ? '#7F1D1D' : '#991B1B'}
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  fill="none"
                  className={i % 2 === 0 ? 'anim-tendril-writhe-a' : 'anim-tendril-writhe-b'}
                  opacity="0.72"
                />
              ))}
            </svg>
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

          {/* Jagged Lightning Flash Burst */}
          {stormFlash && (
            <div className="anim-bolt-flash absolute inset-0 z-[2]">
              <svg viewBox="0 0 300 180" preserveAspectRatio="none" className="h-full w-full">
                <path
                  d="M126,0 L114,42 L134,54 L112,102 L124,108 L106,144"
                  stroke="#FEE2E2"
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                  fill="none"
                />
                <path
                  d="M188,0 L198,34 L178,48 L194,92 L180,98 L192,130"
                  stroke="#FEE2E2"
                  strokeWidth="2"
                  strokeLinejoin="round"
                  fill="none"
                />
              </svg>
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
          <svg viewBox="0 0 210 140" className="relative -mt-4 h-36 w-52 overflow-visible">
            <g className="anim-tendril-coil-l">
              <path
                d="M80,10 C48,0 16,24 8,66 C4,90 12,116 18,136 C16,110 15,86 24,66 C36,42 58,28 82,22 Z"
                fill="#1D060D"
              />
              <path d="M26,44 C12,42 4,48 0,60 C7,52 15,49 26,51 Z" fill="#2A0710" />
            </g>
            <path
              d="M88,12 C62,24 44,64 46,124 C56,82 70,46 92,24 Z"
              fill="#110408"
              className="anim-tendril-writhe-a"
            />
            <path
              d="M122,12 C148,24 166,64 164,124 C154,82 140,46 118,24 Z"
              fill="#110408"
              className="anim-tendril-writhe-b"
            />
            <g className="anim-tendril-coil-r">
              <path
                d="M130,10 C162,0 194,24 202,66 C206,90 198,116 192,136 C194,110 195,86 186,66 C174,42 152,28 128,22 Z"
                fill="#1D060D"
              />
              <path d="M184,44 C198,42 206,48 210,60 C203,52 195,49 184,51 Z" fill="#2A0710" />
            </g>
          </svg>
        </button>

        {/* Sculpted Miniature Vecna advancing on the Upside Down side! */}
        <button
          type="button"
          onClick={triggerVecnaGrab}
          title="Vecna — click to lunge vines toward the Mind Flayer"
          aria-label="Vecna — click to lunge vines"
          className="absolute bottom-3 z-[21] -translate-x-1/2 cursor-pointer border-0 bg-transparent p-0 transition-[left] duration-700 ease-out"
          style={{
            left: `${vecnaLeftPct}%`,
            bottom: compact ? 8 : 16,
          }}
        >
          {/* Dynamic sculpted tapered crimson tendrils emerging from Vecna */}
          <svg
            viewBox="0 0 64 42"
            aria-hidden="true"
            className={`pointer-events-none absolute left-[68%] top-[24%] overflow-visible transition-all duration-300 ${
              vecnaIsGrabbing ? 'anim-tendril-lash h-10 w-14 opacity-95' : 'anim-tendril-writhe-a h-7 w-9 opacity-70'
            }`}
          >
            <path
              d="M0,22 C14,14 28,22 44,11 C52,6 58,8 63,3 C57,11 50,11 43,17 C29,28 15,21 2,27 Z"
              fill="#7F1D1D"
            />
            <path
              d="M2,24 C15,17 29,23 44,13 C52,8 57,9 62,4"
              stroke="#E71D36"
              strokeWidth="1.4"
              strokeLinecap="round"
              fill="none"
              opacity="0.85"
            />
            <path
              d="M4,29 C18,34 32,22 47,29 C53,32 58,28 61,24 C56,30 51,35 45,33 C30,27 17,37 4,33 Z"
              fill="#4C0B16"
            />
          </svg>
          <VecnaAvatar
            mood={vecnaMood}
            size={compact ? 36 : 48}
            label={compact ? undefined : vecnaIsGrabbing ? 'Grabbing!' : 'Vecna'}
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

        {/* Dynamic N-to-N Demodog Pack (1 Demodog per participant chasing, capturing, hauling to Vecna, guarding or retreating!) */}
        {runnerData.map(
          ({ session: s, dogLeftPct, dogState, isHauling, hasEscaped, isHungOnFlayer }, idx) => {
            const dogTopPct = isHungOnFlayer
              ? compact
                ? 76
                : 78 + (idx % 2) * 8
              : hasEscaped
                ? compact
                  ? 72
                  : 72 + (idx % 3) * 8
                : compact
                  ? 62
                  : 50 + (idx % 3) * 14;
            const dogSize = compact ? 22 : sessions.length > 12 ? 26 : 34;

            return (
              <div
                key={`dog-${s.id}`}
                className="absolute transition-[left,top] duration-1000 ease-[cubic-bezier(0.22,1,0.36,1)]"
                style={{
                  left: `${dogLeftPct}%`,
                  top: `${dogTopPct}%`,
                  transform: 'translate(-50%, -50%)',
                  zIndex: dogState === 'capturing' || isHauling ? 24 : 20 + (idx % 3),
                }}
              >
                <DemodogSprite
                  state={dogState}
                  size={dogSize}
                  facing={isHauling || dogState === 'retreating' ? 'left' : 'right'}
                  label={
                    compact
                      ? undefined
                      : dogState === 'capturing'
                        ? 'Caught!'
                        : isHauling
                          ? 'Hauling'
                          : dogState === 'retreating'
                            ? 'Repelled'
                            : undefined
                  }
                  onClick={() => triggerDogPounce(s.id)}
                />
              </div>
            );
          }
        )}

        {/* Participant Characters:
            - Escaped -> Real World side (Right)
            - Hauling -> Pulled back toward Vecna by their Demodog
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
            (
              { session: s, rawLeftPct, hasEscaped, isHungOnFlayer, isGrabbed, isHauling, escapingNow },
              idx
            ) => {
              const mood = isHungOnFlayer
                ? 'trapped_void'
                : isGrabbed || isHauling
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
                const maxOffset = compact ? 30 : 38;
                leftPct = Math.max(
                  10,
                  Math.min(gateLeftPct - 10, flayerLeftPct + Math.max(-maxOffset, Math.min(maxOffset, centered * spread)))
                );
                topPct = compact ? 52 : 48 + (myFlayerIdx % 2) * 12;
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
                      : isGrabbed || isHauling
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
                  {/* Crimson leash line visually linking Demodog -> captured character during haul */}
                  {isHauling && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute right-[85%] top-1/2 h-[2px] w-7 -translate-y-1/2 rounded-full bg-gradient-to-r from-[#E71D36] via-[#FB7185] to-[#FDE68A] shadow-[0_0_8px_#E71D36]"
                    />
                  )}

                  {/* Sculpted organic dark-crimson tendrils suspending & wrapping trapped white-eyed victims */}
                  {isHungOnFlayer && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-[68%] left-1/2 -translate-x-1/2"
                    >
                      <svg
                        viewBox="0 0 40 84"
                        className="anim-tether-sway overflow-visible"
                        style={{ width: compact ? 22 : 30, height: compact ? 38 : 68 }}
                      >
                        <path
                          d="M20,0 C13,20 26,44 19,68 C17,75 18,80 20,84 C23,80 24,74 22,67 C29,43 17,20 20,0 Z"
                          fill="#2D0710"
                        />
                        <path
                          d="M19,2 C13,22 25,45 19,70 C17,76 19,81 21,84"
                          stroke="#991B1B"
                          strokeWidth="1.6"
                          strokeLinecap="round"
                          fill="none"
                          opacity="0.9"
                        />
                        <path
                          d="M14,56 C7,62 9,74 17,78 C12,73 11,64 16,59 Z"
                          fill="#4C0B16"
                        />
                        <path
                          d="M26,60 C33,66 31,77 23,80 C28,75 29,67 24,63 Z"
                          fill="#4C0B16"
                        />
                      </svg>
                    </div>
                  )}

                  {/* Dynamic sculpted organic vines grabbing character when held by Vecna */}
                  {isGrabbed && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-[68%] left-1/2 -translate-x-1/2"
                    >
                      <svg viewBox="0 0 36 56" className="anim-tether-sway h-12 w-8 overflow-visible">
                        <path
                          d="M18,0 C11,16 24,34 17,56 C20,56 22,49 20,42 C26,28 16,14 18,0 Z"
                          fill="#450A0A"
                        />
                        <path
                          d="M14,38 C6,43 8,53 16,55"
                          stroke="#E71D36"
                          strokeWidth="1.6"
                          strokeLinecap="round"
                          fill="none"
                        />
                        <path
                          d="M22,40 C30,45 28,54 20,56"
                          stroke="#E71D36"
                          strokeWidth="1.6"
                          strokeLinecap="round"
                          fill="none"
                        />
                      </svg>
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
                    size={compact ? 22 : sessions.length > 12 ? 30 : 36}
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
                      Held by Vecna
                    </span>
                  )}
                  {isHauling && !compact && (
                    <span className="mt-0.5 block whitespace-nowrap text-center font-mono text-[9px] font-semibold uppercase tracking-wider text-[#FCA5A5]">
                      Dragged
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
