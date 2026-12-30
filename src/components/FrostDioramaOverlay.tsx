import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Crown, X } from 'lucide-react';
import {
  ALL_CHARACTERS,
  CHARACTER_META,
  type AvatarMood,
  type CharacterId,
  type EventRound,
  type IncidentEvent,
  type ParticipantSession,
} from '../types/event';
import { CharacterAvatar, deriveAvatarMood } from './CharacterAvatar';
import { DemodogSprite, type DemodogState } from './DemodogSprite';
import { DemogorgonVinyl } from './ExtraVinylCast';
import { FloatingSideTimer } from './FloatingSideTimer';
import {
  LivingStageCanvas,
  type LiveActorVisual,
  type LivingStageHandle,
  type WallDramaVisual,
} from './LivingStageCanvas';
import { deriveGateStateFromRound } from './UpsideDownEntities';
import { computeRulerVerdict } from '../lib/rulerLogic';
import { SEASON_CHAPTERS } from '../lib/livingScene';
import {
  PONGAL_SEASON_IDS,
  SEASON_CONFIGS,
  detectCurrentSeason,
  type SeasonConfig,
} from '../lib/seasonTheme';

interface FrostDioramaOverlayProps {
  activeRound?: EventRound;
  sessions?: ParticipantSession[];
  totalQuestions?: number;
  incidents?: IncidentEvent[];
  remainingSeconds: number;
  remainingRatio: number;
  tensionLevel: number;
  showTimer?: boolean;
  season?: SeasonConfig;
  pongalPreviewIdx?: number | null;
  onSelectPongalPreview?: (idx: number) => void;
  onExitPongalPreview?: () => void;
  onDismiss: () => void;
}

const MOOD_ORDER: AvatarMood[] = [
  'calm_focus',
  'alert_sweat',
  'panic_sprint',
  'cursed_critical',
  'escaped_joy',
  'trapped_void',
];

const MOOD_LABEL: Record<AvatarMood, string> = {
  calm_focus: 'Focused',
  alert_sweat: 'On edge',
  panic_sprint: 'Sprinting',
  cursed_critical: 'Critical',
  escaped_joy: 'Escaped',
  trapped_void: 'Trapped',
};

const MOOD_COLOR: Record<AvatarMood, string> = {
  calm_focus: '#38BDF8',
  alert_sweat: '#F59E0B',
  panic_sprint: '#FB923C',
  cursed_critical: '#E71D36',
  escaped_joy: '#00F0FF',
  trapped_void: '#FB7185',
};

interface StagePlayerActor {
  key: string;
  sessionId?: string;
  participantName: string;
  character: CharacterId;
  mood: AvatarMood;
  answeredCount: number;
  isLiveSession: boolean;
  baseXPct: number;
  laneBottomPx: number;
  scale: number;
  facing: 1 | -1;
}

/** Map every live mood to a distinct spatial zone on stage so player results read instantly */
function computeStageSlot(
  mood: AvatarMood,
  indexInMood: number,
  totalInMood: number,
  progressRatio: number
): { xPct: number; laneBottomPx: number; scale: number; facing: 1 | -1 } {
  const spread = totalInMood > 1 ? indexInMood / (totalInMood - 1) : 0.5;
  const depthOffset = (indexInMood % 3) * 14;
  if (mood === 'escaped_joy') {
    return {
      xPct: 10 + spread * 19,
      laneBottomPx: 42 + depthOffset,
      scale: 1.0 - (indexInMood % 3) * 0.05,
      facing: 1,
    };
  }
  if (mood === 'calm_focus') {
    return {
      xPct: 24 + spread * 20,
      laneBottomPx: 46 + depthOffset,
      scale: 0.98 - (indexInMood % 3) * 0.04,
      facing: 1,
    };
  }
  if (mood === 'alert_sweat') {
    return {
      xPct: 40 + spread * 16,
      laneBottomPx: 40 + depthOffset,
      scale: 1.0 - (indexInMood % 3) * 0.04,
      facing: indexInMood % 2 === 0 ? 1 : -1,
    };
  }
  if (mood === 'panic_sprint') {
    // Further answered progress sprints closer toward the safe left side!
    const anchor = 56 - Math.min(28, progressRatio * 28);
    return {
      xPct: Math.max(18, Math.min(62, anchor + (spread - 0.5) * 12)),
      laneBottomPx: 36 + depthOffset,
      scale: 1.02 - (indexInMood % 3) * 0.04,
      facing: -1,
    };
  }
  if (mood === 'cursed_critical') {
    return {
      xPct: 58 + spread * 11,
      laneBottomPx: 48 + depthOffset,
      scale: 1.0 - (indexInMood % 3) * 0.04,
      facing: -1,
    };
  }
  // trapped_void -> inside Upside Down right zone (76%..93%)
  return {
    xPct: 77 + spread * 15,
    laneBottomPx: 66 + depthOffset,
    scale: 0.94 - (indexInMood % 3) * 0.05,
    facing: -1,
  };
}

/**
 * Living seasonal Rest View synchronized directly to real participant results,
 * Projector status counts, Majority Ruler Verdict, and the live timer.
 * Every chosen character physically acts out its player's real status:
 * Focused, On edge, Sprinting, Critical, Escaped, or Trapped.
 */
export function FrostDioramaOverlay({
  activeRound,
  sessions = [],
  totalQuestions = 0,
  incidents = [],
  remainingSeconds,
  remainingRatio,
  tensionLevel,
  showTimer = false,
  season: controlledSeason,
  pongalPreviewIdx = null,
  onSelectPongalPreview,
  onExitPongalPreview,
  onDismiss,
}: FrostDioramaOverlayProps) {
  const season = controlledSeason ?? SEASON_CONFIGS[detectCurrentSeason()];
  const chapters = SEASON_CHAPTERS[season.id] ?? SEASON_CHAPTERS.hawkins;

  const stageRef = useRef<LivingStageHandle | null>(null);
  const liveActorsRef = useRef<LiveActorVisual[]>([]);
  const wallDramaRef = useRef<WallDramaVisual | null>(null);
  const actorDomRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const dogDomRefs = useRef<Array<HTMLDivElement | null>>([]);
  const [dogSpriteStates, setDogSpriteStates] = useState<DemodogState[]>(['guarding']);

  const [chapterIndex, setChapterIndex] = useState(0);
  const [chapterProgress, setChapterProgress] = useState(0);
  const chapterStartRef = useRef(performance.now());

  const [selectedActorKey, setSelectedActorKey] = useState<string | null>(null);
  // Only used when 0 live participants have joined yet so user can preview moods interactively
  const [previewMoodByChar, setPreviewMoodByChar] = useState<Partial<Record<CharacterId, AvatarMood>>>({});

  const roundSessions = useMemo(
    () => (activeRound ? sessions.filter((s) => s.round_id === activeRound.id) : sessions),
    [activeRound, sessions]
  );

  const isLiveRound = activeRound?.status === 'live';
  const hasRealSessions = roundSessions.length > 0;

  const gateState = deriveGateStateFromRound(activeRound?.status);
  const ruler = useMemo(
    () => computeRulerVerdict(roundSessions, gateState),
    [roundSessions, gateState]
  );

  // Build dynamic cast list strictly from real participant results (or clean resting cast when empty)
  const stageActors = useMemo<StagePlayerActor[]>(() => {
    if (hasRealSessions) {
      const enriched = roundSessions.map((s) => {
        const mood = deriveAvatarMood({
          escapeStatus: s.escape_status,
          remainingRatio,
          idleHesitation: s.idle_hesitation,
          isLive: isLiveRound,
        });
        return { session: s, mood };
      });

      const byMood = new Map<AvatarMood, typeof enriched>();
      for (const item of enriched) {
        const arr = byMood.get(item.mood) ?? [];
        arr.push(item);
        byMood.set(item.mood, arr);
      }

      const result: StagePlayerActor[] = [];
      for (const [mood, list] of byMood.entries()) {
        list.forEach(({ session }, idx) => {
          const prog = totalQuestions > 0 ? session.answered_count / totalQuestions : 0;
          const slot = computeStageSlot(mood, idx, list.length, prog);
          result.push({
            key: session.id,
            sessionId: session.id,
            participantName: session.participant_name,
            character: session.avatar_character,
            mood,
            answeredCount: session.answered_count,
            isLiveSession: true,
            baseXPct: slot.xPct,
            laneBottomPx: slot.laneBottomPx,
            scale: slot.scale,
            facing: slot.facing,
          });
        });
      }
      return result;
    }

    // Empty round: calm resting roster where clicking any character lets you preview its 6 statuses
    return ALL_CHARACTERS.map((charId, idx) => {
      const mood = previewMoodByChar[charId] ?? 'calm_focus';
      const slot = computeStageSlot(mood, idx, ALL_CHARACTERS.length, 0.45);
      return {
        key: `idle-${charId}`,
        participantName: charId,
        character: charId,
        mood,
        answeredCount: 0,
        isLiveSession: false,
        baseXPct: slot.xPct,
        laneBottomPx: slot.laneBottomPx,
        scale: slot.scale,
        facing: slot.facing,
      };
    });
  }, [hasRealSessions, roundSessions, remainingRatio, isLiveRound, totalQuestions, previewMoodByChar]);

  const stageActorsRef = useRef(stageActors);
  stageActorsRef.current = stageActors;

  // Live mood counts synchronized to ProjectorView
  const statusCounts = useMemo(() => {
    const counts: Record<AvatarMood, number> = {
      calm_focus: 0,
      alert_sweat: 0,
      panic_sprint: 0,
      cursed_critical: 0,
      escaped_joy: 0,
      trapped_void: 0,
    };
    if (hasRealSessions) {
      stageActors.forEach((a) => {
        counts[a.mood] += 1;
      });
    }
    return counts;
  }, [hasRealSessions, stageActors]);

  const latestIncident = useMemo(() => {
    const meaningful = incidents.filter(
      (evt) => evt.category === 'join' || evt.category === 'escape' || evt.category === 'trapped' || evt.category === 'timer'
    );
    return meaningful[meaningful.length - 1] ?? null;
  }, [incidents]);

  // Victory winner is STRICTLY null while any player is Focused, On edge, Sprinting, or Critical (silent world until win!)
  const victoryWinner = useMemo<'vecna' | 'demodog' | 'characters' | null>(() => {
    if (hasRealSessions) {
      if (!ruler.isFinal || ruler.winner === 'awaiting') return null;
      return ruler.winner;
    }
    // Empty-round preview: celebrate ONLY once every character is resolved as Escaped or Trapped
    const stillActive = stageActors.some(
      (a) =>
        a.mood === 'calm_focus' ||
        a.mood === 'alert_sweat' ||
        a.mood === 'panic_sprint' ||
        a.mood === 'cursed_critical'
    );
    if (stillActive || stageActors.length === 0) return null;
    const trappedN = stageActors.filter((a) => a.mood === 'trapped_void').length;
    const half = stageActors.length / 2;
    if (trappedN > half) return 'vecna';
    if (trappedN === half) return 'demodog';
    return 'characters';
  }, [hasRealSessions, ruler.isFinal, ruler.winner, stageActors]);

  const victoryWinnerRef = useRef(victoryWinner);
  victoryWinnerRef.current = victoryWinner;

  // Reset seasonal chapter clock on season change
  useEffect(() => {
    setChapterIndex(0);
    setChapterProgress(0);
    chapterStartRef.current = performance.now();
  }, [season.id]);

  // Advance seasonal atmosphere chapters smoothly in the background
  useEffect(() => {
    let rafId = 0;
    const step = (now: number) => {
      const currentChapter = chapters[chapterIndex] ?? chapters[0];
      const elapsed = now - chapterStartRef.current;
      const prog = Math.min(1, elapsed / currentChapter.durationMs);
      setChapterProgress(prog);
      if (elapsed >= currentChapter.durationMs) {
        const nextIdx = (chapterIndex + 1) % chapters.length;
        chapterStartRef.current = now;
        setChapterIndex(nextIdx);
        setChapterProgress(0);
        if (nextIdx === chapters.length - 1 && victoryWinnerRef.current) {
          stageRef.current?.triggerMajorDrama();
        }
      }
      rafId = window.requestAnimationFrame(step);
    };
    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [chapters, chapterIndex]);

  // Number of dynamic hunter Demodogs released (1 per active sprinting/critical/trapped player, max 6)
  const desiredDogCount = useMemo(() => {
    const activeThreat =
      statusCounts.panic_sprint + statusCounts.cursed_critical + statusCounts.trapped_void;
    if (hasRealSessions) {
      return Math.max(1, Math.min(6, activeThreat > 0 ? activeThreat : 1));
    }
    const previewThreat = stageActors.filter(
      (a) => a.mood === 'panic_sprint' || a.mood === 'cursed_critical' || a.mood === 'trapped_void'
    ).length;
    return Math.max(1, Math.min(6, previewThreat > 0 ? previewThreat : 1));
  }, [hasRealSessions, statusCounts, stageActors]);

  const desiredDogCountRef = useRef(desiredDogCount);
  desiredDogCountRef.current = desiredDogCount;

  // 60fps real-time physics for participants, wall-break fissures, Demodog release chase,
  // Vecna breach → stalk → grab → drag through wall, and Mind Flayer handover for ANY N players!
  useEffect(() => {
    let rafId = 0;
    let lastNow = performance.now();
    const posState: Record<string, { x: number; y: number; phase: number; facing: 1 | -1 }> = {};
    const dogPos: Array<{ x: number; y: number; facing: 1 | -1 }> = [];
    const dogStateCache: DemodogState[] = [];
    let lastDogUiSync = 0;

    // Live Vecna & Mind Flayer capture queue state machine (strictly one-shot per trapped player — zero looping!)
    let knownTrappedKeys = new Set<string>();
    const pendingQueue: string[] = [];
    const heldByFlayer = new Map<string, number>(); // key -> slot index
    let activeTargetKey: string | null = null;
    let activePhase: 'idle' | 'breach' | 'stalk' | 'grab' | 'drag' | 'handover' = 'idle';
    let phaseElapsed = 0;
    let grabFired = false;
    let breachFired = false;
    let handoverFired = false;

    const vecna = {
      x: 78,
      y: 0,
      facing: -1 as 1 | -1,
      handoverGlow: 0,
    };
    const wall = {
      breach: 0,
      shake: 0,
      impactFlash: 0,
      flayerPulse: 0,
      lastWallPound: 0,
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;
      const actors = stageActorsRef.current;
      const visuals: LiveActorVisual[] = [];

      const sprinting = actors.filter((a) => a.mood === 'panic_sprint');
      const critical = actors.filter((a) => a.mood === 'cursed_critical');
      const trapped = actors.filter((a) => a.mood === 'trapped_void');
      const onEdge = actors.filter((a) => a.mood === 'alert_sweat');
      const trappedSet = new Set(trapped.map((a) => a.key));

      // Keep queue & held map strictly synced to current N trapped players
      for (const k of Array.from(heldByFlayer.keys())) {
        if (!trappedSet.has(k)) heldByFlayer.delete(k);
      }
      for (let i = pendingQueue.length - 1; i >= 0; i--) {
        if (!trappedSet.has(pendingQueue[i])) pendingQueue.splice(i, 1);
      }
      for (const k of Array.from(knownTrappedKeys)) {
        if (!trappedSet.has(k)) knownTrappedKeys.delete(k);
      }
      // Enqueue any newly trapped player right away (at front so user sees instant reaction!)
      for (const tActor of trapped) {
        if (!knownTrappedKeys.has(tActor.key)) {
          knownTrappedKeys.add(tActor.key);
          pendingQueue.unshift(tActor.key);
        }
      }
      if (activeTargetKey && !trappedSet.has(activeTargetKey)) {
        activeTargetKey = null;
        activePhase = 'idle';
        phaseElapsed = 0;
      }

      // Start next un-captured trapped player in Vecna's one-shot breach → stalk → grab → drag → handover cycle.
      // Once handed over to the Mind Flayer, players STAY held (no looping!) so Vecna focuses on remaining players.
      if (!activeTargetKey && pendingQueue.length > 0) {
        activeTargetKey = pendingQueue.shift() ?? null;
        if (activeTargetKey) {
          activePhase = 'breach';
          phaseElapsed = 0;
          breachFired = false;
          grabFired = false;
          handoverFired = false;
          // Place victim on the left-side threshold just outside the seam so Vecna physically drags them THROUGH the wall!
          if (!posState[activeTargetKey]) {
            posState[activeTargetKey] = { x: 60, y: 0, phase: 0, facing: -1 };
          } else {
            posState[activeTargetKey].x = 58 + (trapped.findIndex((a) => a.key === activeTargetKey) % 3) * 3;
            posState[activeTargetKey].y = 0;
          }
        }
      }

      // Wall breach pressure driven by live sprinting, critical & trapped players
      const hasAnyThreat = sprinting.length > 0 || critical.length > 0 || trapped.length > 0;
      const targetBreach =
        trapped.length > 0
          ? 0.92
          : critical.length > 0
            ? 0.72
            : sprinting.length > 0
              ? 0.58
              : onEdge.length > 0
                ? 0.22
                : 0.04;
      wall.breach += (targetBreach - wall.breach) * Math.min(1, dt * 2.4);
      wall.shake = Math.max(0, wall.shake - dt * 1.9);
      wall.impactFlash = Math.max(0, wall.impactFlash - dt * 2.2);
      wall.flayerPulse = Math.max(0, wall.flayerPulse - dt * 1.5);
      vecna.handoverGlow = Math.max(0, vecna.handoverGlow - dt * 1.4);

      const currentWinner = victoryWinnerRef.current;

      // Periodic wall-pound tremor & spark burst ONLY while active runners are sprinting/critical (never on win or after last capture!)
      if (!currentWinner && (sprinting.length > 0 || critical.length > 0) && now - wall.lastWallPound > 1950) {
        wall.lastWallPound = now;
        wall.shake = Math.max(wall.shake, sprinting.length > 0 ? 0.65 : 0.42);
        wall.impactFlash = Math.max(wall.impactFlash, 0.45);
        stageRef.current?.triggerWallImpact(72, 92, '#E71D36');
      }

      // Advance active Vecna capture choreography
      let vecnaArmTarget: { xPct: number; yPx: number } | null = null;
      let vecnaMode: WallDramaVisual['vecna']['mode'] = 'lurk';
      const activeTargetActor = activeTargetKey ? trapped.find((a) => a.key === activeTargetKey) ?? null : null;

      if (activeTargetActor && activeTargetKey) {
        phaseElapsed += dt;
        const tp = posState[activeTargetKey] ?? { x: 60, y: 0, phase: 0, facing: -1 as 1 | -1 };
        posState[activeTargetKey] = tp;

        if (activePhase === 'breach') {
          vecnaMode = 'breach';
          vecna.facing = -1;
          vecna.x += (69.5 - vecna.x) * Math.min(1, dt * 4.2);
          vecna.y = Math.sin(now * 0.008) * 3;
          wall.shake = Math.max(wall.shake, 0.85);
          if (!breachFired && phaseElapsed > 0.16) {
            breachFired = true;
            wall.impactFlash = 0.9;
            stageRef.current?.triggerWallImpact(72, 96, '#E71D36');
          }
          if (phaseElapsed >= 0.85) {
            activePhase = 'stalk';
            phaseElapsed = 0;
          }
        } else if (activePhase === 'stalk') {
          vecnaMode = 'stalk';
          const goalX = Math.max(54, tp.x + 5.5);
          vecna.facing = -1;
          vecna.x += (goalX - vecna.x) * Math.min(1, dt * 3.8);
          vecna.y = 0;
          vecnaArmTarget = { xPct: tp.x, yPx: tp.y + 8 };
          if (phaseElapsed >= 0.95) {
            activePhase = 'grab';
            phaseElapsed = 0;
          }
        } else if (activePhase === 'grab') {
          vecnaMode = 'grab';
          vecna.facing = -1;
          vecna.x += (tp.x + 5.2 - vecna.x) * Math.min(1, dt * 5.0);
          vecnaArmTarget = { xPct: tp.x, yPx: tp.y };
          if (!grabFired) {
            grabFired = true;
            wall.shake = 0.72;
            wall.impactFlash = 0.7;
            stageRef.current?.triggerWallImpact(tp.x, 36, '#FF4D6D');
          }
          if (phaseElapsed >= 0.85) {
            activePhase = 'drag';
            phaseElapsed = 0;
          }
        } else if (activePhase === 'drag') {
          vecnaMode = 'drag';
          const p = Math.min(1, phaseElapsed / 1.35);
          // Smooth pull dragging the trapped participant straight back through the cracked seam (→ 86%)
          const ease = p * p * (3 - 2 * p);
          vecna.facing = -1; // dragging backward while staring at the players!
          vecna.x = tp.x + 5.2;
          const targetDragX = 60 + ease * 25.5;
          tp.x += (targetDragX - tp.x) * Math.min(1, dt * 8.5);
          if (Math.abs(tp.x - 72) < 2.2) {
            wall.shake = Math.max(wall.shake, 0.92);
            wall.impactFlash = Math.max(wall.impactFlash, 0.65);
          }
          vecnaArmTarget = { xPct: tp.x, yPx: tp.y };
          if (phaseElapsed >= 1.35) {
            activePhase = 'handover';
            phaseElapsed = 0;
          }
        } else if (activePhase === 'handover') {
          vecnaMode = 'handover';
          vecna.facing = 1;
          vecna.x += (82.5 - vecna.x) * Math.min(1, dt * 4.0);
          vecna.handoverGlow = 0.95;
          vecnaArmTarget = { xPct: tp.x, yPx: tp.y };
          if (!handoverFired && phaseElapsed > 0.35) {
            handoverFired = true;
            wall.flayerPulse = 1.0;
            wall.impactFlash = 0.85;
            stageRef.current?.triggerWallImpact(87, 134, '#FF4D6D');
          }
          if (phaseElapsed >= 1.1) {
            const slotIdx = heldByFlayer.size;
            heldByFlayer.set(activeTargetKey, slotIdx);
            activeTargetKey = null;
            activePhase = 'idle';
            phaseElapsed = 0;
          }
        }
      } else if (critical.length > 0) {
        // Focus on the closest remaining critical player across the cracked seam with reaching grab vine
        vecnaMode = 'stalk';
        vecna.facing = -1;
        vecna.x += (70.0 - vecna.x) * Math.min(1, dt * 2.4);
        const nearestCrit = critical.reduce((best, cur) => {
          const bx = posState[best.key]?.x ?? 0;
          const cx = posState[cur.key]?.x ?? 0;
          return cx > bx ? cur : best;
        }, critical[0]);
        const targetPos = posState[nearestCrit.key];
        if (targetPos) {
          vecnaArmTarget = { xPct: targetPos.x, yPx: targetPos.y };
        }
      } else if (sprinting.length > 0) {
        // Watch the nearest sprinting player from the breached wall while Demodogs give chase
        vecnaMode = 'breach';
        vecna.facing = -1;
        vecna.x += (71.2 - vecna.x) * Math.min(1, dt * 2.6);
      } else if (currentWinner === 'vecna') {
        // Vecna WON (> half captured): celebrate victoriously with arms raised while crackers burst!
        vecnaMode = 'celebrate';
        vecna.facing = -1;
        vecna.x += (81.5 - vecna.x) * Math.min(1, dt * 2.4);
        vecna.y = 14 + Math.sin(now * 0.005) * 6;
        vecna.handoverGlow = 0.85;
      } else if (currentWinner === 'characters') {
        // Real World Win: Vecna retreats silently back into the shadows
        vecnaMode = 'lurk';
        vecna.facing = 1;
        vecna.x += (91 - vecna.x) * Math.min(1, dt * 1.4);
        vecna.y = 0;
      } else if (trapped.length > 0) {
        // All trapped victims are already handed to the Mind Flayer; Vecna stands guard silently (no looping!)
        vecnaMode = 'lurk';
        vecna.facing = -1;
        vecna.x += (79.5 - vecna.x) * Math.min(1, dt * 1.6);
        vecna.y = 0;
      } else {
        vecnaMode = 'lurk';
        vecna.facing = -1;
        vecna.x += (81.5 - vecna.x) * Math.min(1, dt * 1.5);
        vecna.y = 0;
      }

      // Compute Mind Flayer target anchors for every held / handed-over player
      const flayerTargets: WallDramaVisual['flayer']['targets'] = [];

      // Update EVERY player actor's 60fps transform
      for (let i = 0; i < actors.length; i++) {
        const a = actors[i];
        if (!posState[a.key]) {
          posState[a.key] = { x: a.baseXPct, y: 0, phase: i * 1.13, facing: a.facing };
        }
        const ps = posState[a.key];
        const t = now * 0.001 + ps.phase;

        let targetX = a.baseXPct;
        let offsetY = 0;
        let tiltDeg = 0;
        let facing: 1 | -1 = a.facing;
        let sx = 1;
        let sy = 1;

        if (a.mood === 'trapped_void') {
          if (activeTargetKey === a.key) {
            if (activePhase === 'breach' || activePhase === 'stalk') {
              // Struggling at the edge of the cracked wall while Vecna advances
              targetX = ps.x + Math.sin(t * 9) * 0.35;
              offsetY = Math.abs(Math.sin(t * 14)) * 4;
              tiltDeg = Math.sin(t * 16) * 6;
              facing = -1;
            } else if (activePhase === 'grab') {
              targetX = ps.x;
              offsetY = 38 + Math.sin(t * 12) * 4;
              tiltDeg = Math.sin(t * 18) * 10;
              facing = 1;
            } else if (activePhase === 'drag') {
              // Physically dragged through the wall! (ps.x directly driven by drag phase)
              targetX = ps.x;
              offsetY = 44 + Math.sin(t * 10) * 6;
              tiltDeg = -18 + Math.sin(t * 15) * 6;
              facing = -1;
            } else {
              // handover: hoisted high straight into the Mind Flayer's descending tendrils
              const lift = Math.min(1, phaseElapsed / 0.85);
              targetX = 87.2 + Math.sin(t * 2) * 1.1;
              offsetY = 48 + lift * 84;
              tiltDeg = Math.sin(t * 7) * 8;
              facing = 1;
              flayerTargets.push({ xPct: ps.x, yPx: ps.y, active: true });
            }
          } else {
            // Held aloft beneath the Mind Flayer in the Upside Down (supports ANY N trapped players!)
            const slotIdx = heldByFlayer.get(a.key) ?? (i % 6);
            const col = slotIdx % 4;
            const row = Math.floor(slotIdx / 4) % 2;
            targetX = 80.5 + col * 4.4 + Math.sin(t * 1.1) * 1.1;
            offsetY = 92 + row * 28 + Math.sin(t * 1.8 + slotIdx) * 8;
            tiltDeg = Math.sin(t * 1.2 + slotIdx) * 9;
            facing = -1;
            flayerTargets.push({ xPct: ps.x, yPx: ps.y, active: false });
          }
        } else if (a.mood === 'panic_sprint') {
          // Real energetic sprint running away from the breached wall & chasing Demodog!
          const strideWave = Math.sin(t * 2.35);
          targetX = Math.max(12, Math.min(62, a.baseXPct + strideWave * 11));
          facing = Math.cos(t * 2.35) >= 0 ? 1 : -1;
          offsetY = Math.abs(Math.sin(t * 11.2)) * 9.5;
          tiltDeg = facing * 12;
          sx = 0.96 + Math.abs(Math.sin(t * 11.2)) * 0.06;
          sy = 1.04 - Math.abs(Math.sin(t * 11.2)) * 0.06;
        } else if (a.mood === 'cursed_critical') {
          targetX = a.baseXPct + Math.sin(t * 2.9) * 0.9;
          offsetY = 16 + Math.sin(t * 3.4) * 5;
          tiltDeg = Math.sin(t * 14) * 4;
          facing = 1;
        } else if (a.mood === 'alert_sweat') {
          targetX = a.baseXPct + Math.sin(t * 1.9) * 2.0;
          facing = Math.cos(t * 1.6) >= 0 ? 1 : -1;
          offsetY = Math.abs(Math.sin(t * 4.2)) * 2.6;
          tiltDeg = Math.sin(t * 5.2) * 2.8;
        } else if (a.mood === 'escaped_joy') {
          targetX = a.baseXPct + Math.sin(t * 0.7) * 1.1;
          // Jump joyfully during Real World Win celebration; calm relief while others are still racing
          if (currentWinner === 'characters') {
            offsetY = Math.abs(Math.sin(t * 7.2)) * 18;
            tiltDeg = Math.sin(t * 6.5) * 6;
          } else {
            offsetY = Math.abs(Math.sin(t * 2.2)) * 3.0;
            tiltDeg = Math.sin(t * 1.4) * 1.5;
          }
        } else {
          targetX = a.baseXPct;
          offsetY = Math.sin(t * 1.5) * 1.6;
        }

        const isDragged = activeTargetKey === a.key && activePhase === 'drag';
        if (!isDragged) {
          ps.x += (targetX - ps.x) * (a.mood === 'panic_sprint' ? 0.14 : 0.09);
        }
        ps.y += (offsetY - ps.y) * 0.14;
        ps.facing = facing;

        const el = actorDomRefs.current[a.key];
        if (el) {
          el.style.left = `${ps.x.toFixed(2)}%`;
          el.style.bottom = `${a.laneBottomPx}px`;
          el.style.transform = `translate3d(0, ${(-ps.y).toFixed(1)}px, 0) translateX(-50%) scale(${(a.scale * sx).toFixed(3)}, ${(a.scale * sy).toFixed(3)}) rotate(${tiltDeg.toFixed(2)}deg)`;
          const inner = el.firstElementChild as HTMLElement | null;
          if (inner) {
            inner.style.transform = facing === -1 ? 'scaleX(-1)' : 'none';
          }
        }

        visuals.push({
          key: a.key,
          xPct: ps.x,
          yPx: ps.y,
          mood: a.mood,
          accent: CHARACTER_META[a.character]?.accent ?? season.accent,
          facing,
        });
      }

      // Dynamic Demodog pack: released out of the breached wall to chase sprinting players!
      const chaseTargets = [...sprinting, ...critical, ...trapped];
      const nextDogStates: DemodogState[] = [];
      let dogStateChanged = false;
      const activeDogCount = desiredDogCountRef.current;
      const dogEls = dogDomRefs.current;
      for (let d = 0; d < activeDogCount; d++) {
        const el = dogEls[d];
        if (!dogPos[d]) {
          dogPos[d] = { x: 84 + d * 2.5, y: 0, facing: -1 };
        }
        const dp = dogPos[d];
        const prey = chaseTargets.length > 0 ? chaseTargets[d % chaseTargets.length] : null;
        let goalX = 88 + (d % 2) * 3;
        let goalY = 0;
        let dState: DemodogState = 'guarding';

        if (currentWinner === 'demodog') {
          // Demodog & Demogorgon exact-half tie win: leap & celebrate!
          goalX = 76 + (d % 3) * 5.2;
          goalY = Math.abs(Math.sin(now * 0.011 + d * 1.1)) * 18;
          dp.facing = d % 2 === 0 ? -1 : 1;
          dState = 'capturing';
        } else if (prey && prey.mood === 'panic_sprint') {
          const pp = posState[prey.key];
          if (pp) {
            // Sprint right behind the escaping player across the dimensional breach!
            goalX = Math.max(16, Math.min(72, pp.x + 7.5 + (d % 2) * 2.5));
            goalY = Math.abs(Math.sin(now * 0.014 + d)) * 6;
            dp.facing = goalX < dp.x ? -1 : 1;
            dState = 'chasing';
          }
        } else if (prey && prey.mood === 'cursed_critical') {
          const pp = posState[prey.key];
          if (pp) {
            goalX = pp.x + 6 + Math.sin(now * 0.004 + d) * 3;
            goalY = Math.abs(Math.sin(now * 0.01 + d)) * 4;
            dp.facing = goalX < dp.x ? -1 : 1;
            dState = 'capturing';
          }
        } else if (prey && prey.mood === 'trapped_void') {
          goalX = activePhase === 'breach' ? 66 : 75 + (d % 3) * 3.5;
          goalY = Math.abs(Math.sin(now * 0.009 + d)) * 4;
          dp.facing = -1;
          dState = 'capturing';
        } else if (onEdge.length > 0) {
          goalX = 76 + Math.sin(now * 0.002 + d) * 2.5;
          dp.facing = -1;
          dState = 'chasing';
        }

        dp.x += (goalX - dp.x) * Math.min(1, dt * (dState === 'chasing' ? 3.8 : 2.2));
        dp.y += (goalY - dp.y) * Math.min(1, dt * 8);

        if (el) {
          el.style.left = `${dp.x.toFixed(2)}%`;
          el.style.bottom = `${36 + (d % 2) * 14}px`;
          el.style.transform = `translate3d(0, ${(-dp.y).toFixed(1)}px, 0) translateX(-50%)`;
          const inner = el.firstElementChild as HTMLElement | null;
          if (inner) {
            inner.style.transform = dp.facing === 1 ? 'scaleX(-1)' : 'none';
          }
        }
        nextDogStates.push(dState);
        if (dogStateCache[d] !== dState) dogStateChanged = true;
      }

      if (dogStateChanged && now - lastDogUiSync > 240) {
        lastDogUiSync = now;
        for (let d = 0; d < nextDogStates.length; d++) dogStateCache[d] = nextDogStates[d];
        setDogSpriteStates(nextDogStates);
      }

      // Push live frame telemetry to LivingStageCanvas (0 React re-renders!)
      liveActorsRef.current = visuals;
      const totalPlayers = Math.max(1, actors.length);
      wallDramaRef.current = {
        breachLevel: wall.breach,
        wallShake: wall.shake,
        impactFlash: wall.impactFlash,
        vecna: {
          active: hasAnyThreat || onEdge.length > 0 || currentWinner === 'vecna',
          xPct: vecna.x,
          yPx: vecna.y,
          facing: vecna.facing,
          mode: vecnaMode,
          armTarget: vecnaArmTarget,
          handoverGlow: vecna.handoverGlow,
        },
        flayer: {
          intensity: Math.min(1, 0.25 + ((trapped.length + critical.length * 0.6) / totalPlayers) * 0.9),
          pulse: wall.flayerPulse,
          targets: flayerTargets,
        },
      };

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [season.accent]);

  // Escape closes overlay cleanly
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedActorKey) setSelectedActorKey(null);
        else onDismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onDismiss, selectedActorKey]);

  const handleJumpChapter = useCallback((idx: number) => {
    chapterStartRef.current = performance.now();
    setChapterIndex(idx);
    setChapterProgress(0);
    if (victoryWinnerRef.current) {
      stageRef.current?.triggerMajorDrama();
    }
  }, []);

  const handleActorClick = useCallback(
    (actor: StagePlayerActor) => {
      setSelectedActorKey((prev) => (prev === actor.key ? null : actor.key));
      const sx = (actor.baseXPct / 100) * window.innerWidth;
      const sy = window.innerHeight - actor.laneBottomPx - 32;
      if (victoryWinnerRef.current) {
        stageRef.current?.triggerActionAt(sx, sy);
      }
    },
    []
  );

  const handleCyclePreviewMood = useCallback((charId: CharacterId, nextMood: AvatarMood) => {
    setPreviewMoodByChar((prev) => ({ ...prev, [charId]: nextMood }));
  }, []);

  const selectedActor = useMemo(
    () => stageActors.find((a) => a.key === selectedActorKey) ?? null,
    [stageActors, selectedActorKey]
  );

  const currentChapter = chapters[chapterIndex] ?? chapters[0];
  const anyCriticalOrTrapped =
    statusCounts.cursed_critical > 0 || statusCounts.trapped_void > 0;

  // Always show timer in Rest View whenever a round exists (matching Admin & Projector!)
  const showSideTimer = Boolean(showTimer && activeRound);

  return (
    <div
      role="dialog"
      aria-label="Live seasonal player stage"
      className="fixed inset-0 z-50 select-none overflow-hidden"
    >
      {/* Full-screen living seasonal canvas with silent world until win & team+seasonal crackers on victory */}
      <LivingStageCanvas
        season={season}
        chapter={currentChapter}
        chapterIndex={chapterIndex}
        chapterProgress={chapterProgress}
        stageRef={stageRef}
        liveActorsRef={liveActorsRef}
        wallDramaRef={wallDramaRef}
        celebrationWinner={victoryWinner}
      />

      {/* Minimal Top-Left Brand & Active Round Info */}
      <div className="pointer-events-none absolute left-5 top-5 z-20 sm:left-7 sm:top-6">
        <h2 className="font-display text-lg font-semibold tracking-tight text-[#F8FAFC]/95 drop-shadow-[0_2px_12px_rgba(0,0,0,0.45)] sm:text-xl">
          Vecna&apos;s Paradox
        </h2>
        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] font-medium">
          <span style={{ color: season.accent }}>
            {season.tamilLabel ? `${season.tamilLabel} · ${season.label}` : season.label}
          </span>
          {activeRound && (
            <span className="font-mono text-[#CBD5E1]/75">
              · Round {activeRound.round_number} ({activeRound.status})
            </span>
          )}
        </div>

        {/* Live Projector-Synced Mood Summary Strip */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {hasRealSessions ? (
            MOOD_ORDER.filter((m) => statusCounts[m] > 0).map((m) => (
              <span
                key={m}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#050c17]/70 px-2.5 py-0.5 font-mono text-[10px] font-semibold backdrop-blur-md"
                style={{ color: MOOD_COLOR[m] }}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ background: MOOD_COLOR[m] }}
                />
                {MOOD_LABEL[m]} {statusCounts[m]}
              </span>
            ))
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-[#050c17]/60 px-2.5 py-0.5 font-mono text-[10px] text-[#CBD5E1]/75 backdrop-blur-md">
              Click any character to preview live play statuses
            </span>
          )}

          {hasRealSessions && (
            <span
              className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold backdrop-blur-md"
              style={{
                borderColor: `${ruler.accent}70`,
                color: ruler.accent,
                background: 'rgba(5,12,23,0.72)',
              }}
            >
              <Crown className="h-3 w-3" />
              {ruler.label}
            </span>
          )}
        </div>
      </div>

      {/* Subtle Latest Live Event Pulse (Projector-synced, only when a real event exists) */}
      {latestIncident && (
        <div className="pointer-events-none fixed left-1/2 top-5 z-20 hidden -translate-x-1/2 lg:block">
          <div className="rounded-full border border-white/12 bg-[#050c17]/68 px-3.5 py-1 font-mono text-[10px] text-[#E2E8F0]/90 backdrop-blur-md">
            <span
              className="mr-2 font-bold uppercase"
              style={{
                color:
                  latestIncident.category === 'escape'
                    ? '#00F0FF'
                    : latestIncident.category === 'trapped'
                      ? '#E71D36'
                      : '#F59E0B',
              }}
            >
              {latestIncident.category}
            </span>
            {latestIncident.message}
          </div>
        </div>
      )}

      {/* Top-Right Live Timer (Always shown in Rest View when round exists) */}
      <div className="absolute right-5 top-5 z-20 sm:right-7 sm:top-6">
        {showSideTimer && activeRound && (
          <FloatingSideTimer
            round={activeRound}
            remainingSeconds={remainingSeconds}
            remainingRatio={remainingRatio}
            tensionLevel={tensionLevel}
            placement="overlay"
          />
        )}
      </div>

      {/* REAL LIVE PARTICIPANT CHARACTERS (Driven by live Supabase sessions & timer!) */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-10 h-60 w-full">
        {stageActors.map((actor) => {
          const isSelected = selectedActorKey === actor.key;
          const moodColor = MOOD_COLOR[actor.mood];
          return (
            <div
              key={actor.key}
              ref={(el) => {
                actorDomRefs.current[actor.key] = el;
              }}
              className="pointer-events-auto absolute -translate-x-1/2 cursor-pointer will-change-transform"
              style={{
                left: `${actor.baseXPct}%`,
                bottom: `${actor.laneBottomPx}px`,
                zIndex: isSelected ? 90 : Math.round(80 - actor.laneBottomPx * 0.4),
              }}
              onClick={() => handleActorClick(actor)}
            >
              <div>
                <CharacterAvatar
                  character={actor.character}
                  mood={actor.mood}
                  size={actor.isLiveSession ? 40 : 38}
                  showMoodRing
                  interactive
                />
              </div>

              {/* Compact player tag beneath feet showing real name + status dot */}
              <div className="mt-0.5 flex items-center justify-center gap-1 whitespace-nowrap rounded-full bg-[#050c17]/78 px-1.5 py-[1px] font-mono text-[9px] font-medium text-[#F8FAFC]/90 backdrop-blur-sm">
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ background: moodColor }}
                />
                <span className="max-w-[78px] truncate">
                  {actor.isLiveSession ? actor.participantName : actor.character}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Dynamic Upside Down Creatures: Demogorgon + Released Hunter Demodog Pack */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-10 h-56">
        <div
          className={`absolute bottom-[46px] left-[92%] -translate-x-1/2 transition-transform duration-700 ${
            victoryWinner === 'demodog' ? 'animate-bounce' : ''
          }`}
          style={{
            transform:
              victoryWinner === 'demodog'
                ? 'translateX(-50%) scale(1.22)'
                : anyCriticalOrTrapped
                  ? 'translateX(-50%) scale(1.08)'
                  : 'translateX(-50%)',
          }}
        >
          <DemogorgonVinyl size={54} />
        </div>
        {Array.from({ length: desiredDogCount }).map((_, idx) => (
          <div
            key={`hunter-dog-${idx}`}
            ref={(el) => {
              dogDomRefs.current[idx] = el;
            }}
            className="absolute bottom-[36px] -translate-x-1/2 will-change-transform"
            style={{ left: `${86 + idx * 2}%`, zIndex: 25 + idx }}
          >
            <div>
              <DemodogSprite state={dogSpriteStates[idx] ?? 'guarding'} size={idx === 0 ? 44 : 38} facing="left" />
            </div>
          </div>
        ))}
      </div>

      {/* Selected Player Inspection Card (Real data OR interactive mood preview when empty) */}
      {selectedActor && (
        <div className="fixed bottom-20 left-1/2 z-40 w-[min(360px,92vw)] -translate-x-1/2 rounded-2xl border border-white/15 bg-[#060f1d]/92 p-3.5 shadow-[0_18px_48px_rgba(0,0,0,0.65)] backdrop-blur-xl">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <CharacterAvatar character={selectedActor.character} mood={selectedActor.mood} size={42} showMoodRing />
              <div>
                <p className="font-display text-sm font-semibold text-[#F8FAFC]">
                  {selectedActor.isLiveSession ? selectedActor.participantName : selectedActor.character}
                </p>
                <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px]">
                  <span style={{ color: MOOD_COLOR[selectedActor.mood] }} className="font-semibold">
                    {MOOD_LABEL[selectedActor.mood]}
                  </span>
                  <span className="text-[#94A3B8]">· {selectedActor.character}</span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedActorKey(null)}
              aria-label="Close character details"
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[#94A3B8] hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {selectedActor.isLiveSession ? (
            <div className="mt-3">
              <div className="flex items-center justify-between font-mono text-[10px] text-[#CBD5E1]">
                <span>Progress</span>
                <span className="tabular-nums">
                  {selectedActor.answeredCount} / {totalQuestions || '?'}
                </span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/12">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${totalQuestions > 0 ? Math.min(100, Math.round((selectedActor.answeredCount / totalQuestions) * 100)) : 0}%`,
                    background: MOOD_COLOR[selectedActor.mood],
                  }}
                />
              </div>
            </div>
          ) : (
            <div className="mt-3">
              <p className="mb-1.5 font-mono text-[10px] text-[#94A3B8]">
                Preview status interaction for {selectedActor.character}:
              </p>
              <div className="flex flex-wrap gap-1">
                {MOOD_ORDER.map((m) => {
                  const active = selectedActor.mood === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => handleCyclePreviewMood(selectedActor.character, m)}
                      className={`cursor-pointer rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium transition-colors ${
                        active ? 'bg-white/15 text-white' : 'border-white/10 text-[#CBD5E1]/70 hover:text-white'
                      }`}
                      style={active ? { borderColor: MOOD_COLOR[m], color: MOOD_COLOR[m] } : undefined}
                    >
                      {MOOD_LABEL[m]}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Clean Bottom Bar: Seasonal Chapter Scrubber + optional Pongal Preview pills + Return */}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-30 flex flex-wrap items-center justify-center gap-2.5 px-4">
        <div className="pointer-events-auto flex items-center gap-1 rounded-full border border-white/15 bg-[#050c17]/75 px-2.5 py-1.5 backdrop-blur-md">
          {chapters.map((ch, idx) => {
            const active = idx === chapterIndex;
            const past = idx < chapterIndex;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => handleJumpChapter(idx)}
                className="flex cursor-pointer items-center gap-2 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors hover:text-white"
                style={{ color: active ? '#F8FAFC' : 'rgba(226,232,240,0.58)' }}
              >
                <span className="relative h-1 w-7 overflow-hidden rounded-full bg-white/18">
                  <span
                    className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-100"
                    style={{
                      width: past ? '100%' : active ? `${Math.round(chapterProgress * 100)}%` : '0%',
                      background: season.accent,
                    }}
                  />
                </span>
                <span className="hidden sm:inline">{ch.label}</span>
              </button>
            );
          })}
        </div>

        {pongalPreviewIdx !== null && onSelectPongalPreview && (
          <div className="pointer-events-auto inline-flex flex-wrap items-center gap-0.5 rounded-full border border-[#FBBF24]/35 bg-[#120b05]/80 p-1 backdrop-blur-md">
            {PONGAL_SEASON_IDS.map((sid, idx) => {
              const cfg = SEASON_CONFIGS[sid];
              const active = pongalPreviewIdx === idx;
              const shortName = cfg.label.replace(' Pongal', '').replace(' Thirunaal', '');
              return (
                <button
                  key={sid}
                  type="button"
                  onClick={() => onSelectPongalPreview(idx)}
                  className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    active ? 'bg-white/15 text-white' : 'text-[#FDE68A]/70 hover:text-white'
                  }`}
                  style={active ? { color: cfg.accent } : undefined}
                >
                  {shortName}
                </button>
              );
            })}
            {onExitPongalPreview && (
              <button
                type="button"
                onClick={onExitPongalPreview}
                title="Exit Pongal preview"
                aria-label="Exit Pongal preview"
                className="ml-0.5 inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-[#FDE68A]/70 transition-colors hover:bg-white/10 hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={onDismiss}
          className="pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/20 bg-[#050c17]/80 px-4 py-1.5 text-[12px] font-medium text-[#F8FAFC] shadow-[0_8px_24px_rgba(0,0,0,0.45)] backdrop-blur-md transition-all hover:border-white/40 hover:bg-[#0c1b2e]"
        >
          <ArrowLeft className="h-3.5 w-3.5" style={{ color: season.accent }} />
          Return
        </button>
      </div>
    </div>
  );
}
