import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { ArrowLeft, PartyPopper, Snowflake, Sun } from 'lucide-react';
import type { CharacterId, EventRound } from '../types/event';
import { CharacterAvatar } from './CharacterAvatar';
import { DemodogSprite, type DemodogState } from './DemodogSprite';
import {
  BillyVinyl,
  BrennerVinyl,
  DemogorgonVinyl,
  JoyceVinyl,
  WheelerFamilyVinyl,
} from './ExtraVinylCast';
import { FloatingSideTimer } from './FloatingSideTimer';
import {
  SEASON_CONFIGS,
  SEASON_IDS,
  detectCurrentSeason,
  type SeasonId,
  type SeasonMode,
} from '../lib/seasonTheme';

interface FrostDioramaOverlayProps {
  activeRound?: EventRound;
  remainingSeconds: number;
  remainingRatio: number;
  tensionLevel: number;
  showTimer?: boolean;
  seasonMode?: SeasonMode;
  onSeasonModeChange?: (mode: SeasonMode) => void;
  onDismiss: () => void;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  rot: number;
  vrot: number;
  life: number;
  maxLife: number;
  kind: 'ambient' | 'spark' | 'steam' | 'ember' | 'ripple' | 'fw' | 'pop';
  color: string;
}

interface EmoteBubble {
  id: number;
  xPct: number;
  yPx: number;
  text: string;
  accent: string;
  expiresAt: number;
}

interface HeroActorState {
  id: CharacterId;
  mood: 'calm_focus' | 'escaped_joy' | 'alert_sweat';
  size: number;
  xPct: number;
  facing: 'left' | 'right';
  minX: number;
  maxX: number;
  durationMs: number;
  yOffset: number;
  activity: 'walk' | 'hop' | 'wave';
}

const CAST_QUOTES: Record<SeasonId, Record<string, string>> = {
  christmas: {
    Mike: 'Snowball incoming!',
    Eleven: 'Frosty Eggos!',
    Dustin: 'Merry Christmas!',
    Max: 'Racing through the snow!',
    Lucas: 'Gotcha!',
    Steve: 'Hot cocoa duty!',
    Eddie: 'Jingle metal!',
    Hopper: 'Watch the ice.',
    Brenner: 'Snowfall anomaly.',
    Joyce: 'Lights look magical!',
    Billy: 'Cool jacket weather.',
    Wheelers: 'Cocoa by the tree!',
    Demogorgon: 'Brrr… SKREE!',
    Demodog: 'CHOMP!',
  },
  new_year: {
    Mike: 'Happy 2027!',
    Eleven: 'Look at the sky!',
    Dustin: 'Light the crackers!',
    Max: 'Best year ever!',
    Lucas: '3… 2… 1… BOOM!',
    Steve: 'Poppetti time!',
    Eddie: '2027 rocks!',
    Hopper: 'To a safe year.',
    Brenner: '2027 begins.',
    Joyce: 'So bright!',
    Billy: 'Nice fireworks.',
    Wheelers: 'Happy New Year!',
    Demogorgon: 'Too loud!',
    Demodog: 'BARK!',
  },
  pongal: {
    Mike: 'Happy Pongal!',
    Eleven: 'Sweet pongal!',
    Dustin: 'Pongalo Pongal!',
    Max: 'Love the kolam!',
    Lucas: 'Sugarcane feast!',
    Steve: 'Watch the pot boil!',
    Eddie: 'Golden vibes!',
    Hopper: 'Good harvest.',
    Brenner: 'Heat rising.',
    Joyce: 'Warm sunrise!',
    Billy: 'Fresh morning.',
    Wheelers: 'Pongalo Pongal!',
    Demogorgon: 'Too sunny!',
    Demodog: 'SNIFF!',
  },
  hawkins: {
    Mike: 'Friends don’t lie!',
    Eleven: 'Eggos?',
    Dustin: 'Over & out!',
    Max: 'Running up that hill!',
    Lucas: 'Bullseye!',
    Steve: 'Babysitter duty!',
    Eddie: 'Natural 20!',
    Hopper: 'Door open 3 inches.',
    Brenner: 'Subject ready.',
    Joyce: 'Follow the lights!',
    Billy: 'Nice ride.',
    Wheelers: 'Dinner at six!',
    Demogorgon: 'SKREEE!',
    Demodog: 'SNAP!',
  },
};

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

/**
 * Interactive seasonal Real World vs Upside Down vinyl diorama rest screen.
 * Every character roams, bounces, glides, and plays organically across the scene
 * alongside interactive Christmas tree/snowball play, New Year 2027 sky-burst crackers
 * & poppetti, and Pongal sunrise/sugarcane/kolam/boiling clay pot.
 */
export function FrostDioramaOverlay({
  activeRound,
  remainingSeconds,
  remainingRatio,
  tensionLevel,
  showTimer = false,
  seasonMode: controlledMode,
  onSeasonModeChange,
  onDismiss,
}: FrostDioramaOverlayProps) {
  const autoSeason = detectCurrentSeason();
  const [internalMode, setInternalMode] = useState<SeasonMode>('auto');
  const seasonMode = controlledMode ?? internalMode;
  const setSeasonMode = onSeasonModeChange ?? setInternalMode;

  const activeSeasonId: SeasonId = seasonMode === 'auto' ? autoSeason : seasonMode;
  const season = SEASON_CONFIGS[activeSeasonId];

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const particlesRef = useRef<Particle[]>([]);
  const pointerRef = useRef({ nx: 0, ny: 0, active: false });
  const emoteSeqRef = useRef(1);
  const seasonRef = useRef(season);
  seasonRef.current = season;

  const [emotes, setEmotes] = useState<EmoteBubble[]>([]);
  const [jumpingId, setJumpingId] = useState<string | null>(null);
  const [dogState, setDogState] = useState<DemodogState>('chasing');
  const [dogPosPct, setDogPosPct] = useState(86);
  const [dogFacing, setDogFacing] = useState<'left' | 'right'>('left');
  const [pongalBoil, setPongalBoil] = useState(false);
  const [yearRevealKey, setYearRevealKey] = useState(1);

  // Actively moving playing-round vinyl cast!
  const [heroes, setHeroes] = useState<HeroActorState[]>([
    { id: 'Hopper', mood: 'calm_focus', size: 40, xPct: 21, facing: 'right', minX: 16, maxX: 29, durationMs: 3600, yOffset: 0, activity: 'walk' },
    { id: 'Mike', mood: 'calm_focus', size: 39, xPct: 30, facing: 'right', minX: 22, maxX: 43, durationMs: 2800, yOffset: 2, activity: 'walk' },
    { id: 'Eleven', mood: 'escaped_joy', size: 39, xPct: 36, facing: 'right', minX: 25, maxX: 49, durationMs: 3000, yOffset: 0, activity: 'hop' },
    { id: 'Dustin', mood: 'escaped_joy', size: 39, xPct: 43, facing: 'right', minX: 36, maxX: 50, durationMs: 2600, yOffset: 0, activity: 'wave' },
    { id: 'Max', mood: 'calm_focus', size: 38, xPct: 50, facing: 'left', minX: 40, maxX: 62, durationMs: 2400, yOffset: 4, activity: 'walk' },
    { id: 'Lucas', mood: 'calm_focus', size: 38, xPct: 56, facing: 'left', minX: 49, maxX: 63, durationMs: 2600, yOffset: 0, activity: 'wave' },
    { id: 'Steve', mood: 'calm_focus', size: 40, xPct: 62, facing: 'left', minX: 52, maxX: 69, durationMs: 3100, yOffset: 0, activity: 'walk' },
    { id: 'Eddie', mood: 'escaped_joy', size: 39, xPct: 67, facing: 'left', minX: 56, maxX: 70, durationMs: 2900, yOffset: 0, activity: 'hop' },
  ]);

  // Extra vinyl cast gently patrolling too
  const [billyPos, setBillyPos] = useState({ xPct: 57, facing: 'right' as 'left' | 'right', durationMs: 3400 });
  const [brennerPos, setBrennerPos] = useState({ xPct: 68, facing: 'left' as 'left' | 'right', durationMs: 3900 });

  // Escape key returns cleanly
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onDismiss]);

  // Periodic 2027 reveal in New Year mode
  useEffect(() => {
    if (!season.hasYearReveal) return;
    setYearRevealKey((k) => k + 1);
    const id = window.setInterval(() => setYearRevealKey((k) => k + 1), 9500);
    return () => window.clearInterval(id);
  }, [season.hasYearReveal]);

  // Organic autonomous movement for every character (non-looping!)
  useEffect(() => {
    let alive = true;
    const timers: number[] = [];

    const roamHero = (heroId: CharacterId) => {
      const wait = rand(1800, 4200);
      const t = window.setTimeout(() => {
        if (!alive) return;
        setHeroes((prev) =>
          prev.map((h) => {
            if (h.id !== heroId) return h;
            const nextX = rand(h.minX, h.maxX);
            const activities: HeroActorState['activity'][] = ['walk', 'hop', 'wave'];
            return {
              ...h,
              xPct: nextX,
              facing: nextX >= h.xPct ? 'right' : 'left',
              durationMs: Math.round(rand(2200, 4000)),
              activity: activities[Math.floor(Math.random() * activities.length)],
            };
          })
        );
        roamHero(heroId);
      }, wait);
      timers.push(t);
    };

    heroes.forEach((h) => roamHero(h.id));

    const roamBilly = () => {
      const t = window.setTimeout(() => {
        if (!alive) return;
        setBillyPos((cur) => {
          const nextX = rand(49, 64);
          return { xPct: nextX, facing: nextX >= cur.xPct ? 'right' : 'left', durationMs: Math.round(rand(2600, 4200)) };
        });
        roamBilly();
      }, rand(2400, 4600));
      timers.push(t);
    };

    const roamBrenner = () => {
      const t = window.setTimeout(() => {
        if (!alive) return;
        setBrennerPos((cur) => {
          const nextX = rand(64, 70.5);
          return { xPct: nextX, facing: nextX >= cur.xPct ? 'right' : 'left', durationMs: Math.round(rand(3000, 4600)) };
        });
        roamBrenner();
      }, rand(2800, 5000));
      timers.push(t);
    };

    roamBilly();
    roamBrenner();

    return () => {
      alive = false;
      timers.forEach((t) => window.clearTimeout(t));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Prune expired emote bubbles
  useEffect(() => {
    const id = window.setInterval(() => {
      const now = performance.now();
      setEmotes((prev) => {
        const next = prev.filter((e) => e.expiresAt > now);
        return next.length === prev.length ? prev : next;
      });
    }, 240);
    return () => window.clearInterval(id);
  }, []);

  // Autonomous prowling Demodog movement inside the Upside Down zone (76%..95%)
  useEffect(() => {
    let alive = true;
    let timer: number | null = null;
    const step = () => {
      if (!alive) return;
      const nextX = rand(76, 95);
      setDogPosPct((cur) => {
        setDogFacing(nextX >= cur ? 'right' : 'left');
        return nextX;
      });
      setDogState(Math.random() < 0.3 ? 'capturing' : Math.random() < 0.65 ? 'chasing' : 'guarding');
      timer = window.setTimeout(step, rand(1600, 3400));
    };
    timer = window.setTimeout(step, 1000);
    return () => {
      alive = false;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, []);

  const spawnEmote = useCallback((xPct: number, yPx: number, text: string, accent = '#BAE6FD') => {
    const id = emoteSeqRef.current++;
    setEmotes((prev) => [
      ...prev.slice(-5),
      { id, xPct, yPx, text, accent, expiresAt: performance.now() + 1900 },
    ]);
  }, []);

  const spawnBurstAtScreen = useCallback(
    (sx: number, sy: number, count: number, colors: string[], kind: Particle['kind'] = 'spark', speed = 105) => {
      for (let i = 0; i < count; i++) {
        const ang = rand(0, Math.PI * 2);
        const spd = rand(speed * 0.28, speed);
        particlesRef.current.push({
          x: sx,
          y: sy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - (kind === 'fw' ? 14 : 32),
          r: kind === 'fw' ? rand(2.2, 3.8) : kind === 'pop' ? rand(3, 5) : rand(1.8, 3.6),
          rot: rand(0, Math.PI * 2),
          vrot: rand(-6, 6),
          life: 0,
          maxLife: kind === 'fw' ? rand(1.0, 1.7) : kind === 'pop' ? rand(1.5, 2.4) : rand(0.6, 1.25),
          kind,
          color: colors[i % colors.length],
        });
      }
    },
    []
  );

  const triggerSeasonalCelebration = () => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    if (season.id === 'new_year') {
      for (let b = 0; b < 3; b++) {
        spawnBurstAtScreen(width * (0.18 + b * 0.22), height * rand(0.18, 0.34), 34, season.particleColors, 'fw', 175);
      }
      // Side poppetti cannons
      for (let i = 0; i < 24; i++) {
        particlesRef.current.push({
          x: width * 0.08,
          y: height * 0.85,
          vx: rand(120, 290),
          vy: -rand(260, 440),
          r: rand(3.2, 5.2),
          rot: rand(0, Math.PI * 2),
          vrot: rand(-9, 9),
          life: 0,
          maxLife: rand(1.7, 2.6),
          kind: 'pop',
          color: season.particleColors[i % season.particleColors.length],
        });
      }
      setYearRevealKey((k) => k + 1);
      spawnEmote(36, 220, 'Happy New Year 2027!', '#FDE047');
    } else if (season.id === 'pongal') {
      setPongalBoil(true);
      window.setTimeout(() => setPongalBoil(false), 650);
      spawnBurstAtScreen(width * 0.39, height - 160, 26, ['#FDE047', '#FB923C', '#FFFBEB', '#4ADE80'], 'spark', 135);
      spawnEmote(39, 196, 'Pongalo Pongal!', '#FDE047');
    } else if (season.id === 'christmas') {
      spawnBurstAtScreen(width * 0.36, height * 0.26, 36, ['#FFFFFF', '#BAE6FD', '#7DD3FC', '#FDE68A'], 'spark', 125);
      spawnEmote(36, 178, 'Merry Christmas!', '#7DD3FC');
    } else {
      spawnBurstAtScreen(width * 0.38, height * 0.56, 28, season.particleColors, 'spark', 110);
      spawnEmote(38, 178, 'Hawkins Forever!', season.accent);
    }
  };

  const triggerActorReaction = (id: string, xPct: number, accent: string, customText?: string) => {
    setJumpingId(id);
    window.setTimeout(() => setJumpingId((c) => (c === id ? null : c)), 480);
    const sx = (xPct / 100) * window.innerWidth;
    const sy = window.innerHeight * 0.72;
    spawnBurstAtScreen(sx, sy, 16, [accent, '#F8FAFC', season.secondary], 'spark', 98);
    spawnEmote(xPct, 134, customText || CAST_QUOTES[activeSeasonId]?.[id] || 'Hello!', accent);
  };

  // Re-seed ambient particles whenever season changes
  useEffect(() => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const count = season.particleKind === 'fireflies' ? 46 : season.particleKind === 'snow' ? 96 : 74;
    particlesRef.current = Array.from({ length: count }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx:
        season.particleKind === 'fireflies'
          ? rand(-14, 14)
          : season.particleKind === 'petals'
            ? rand(-18, 26)
            : rand(-16, 24),
      vy:
        season.particleKind === 'fireflies'
          ? rand(-10, 10)
          : season.particleKind === 'confetti'
            ? rand(30, 72)
            : rand(20, 48),
      r:
        season.particleKind === 'snow'
          ? i % 6 === 0
            ? rand(3.2, 5.2)
            : rand(1.1, 2.6)
          : season.particleKind === 'confetti'
            ? rand(2.5, 4.8)
            : season.particleKind === 'petals'
              ? rand(2.5, 4.8)
              : rand(1.2, 2.6),
      rot: rand(0, Math.PI * 2),
      vrot: rand(-3.5, 3.5),
      life: 0,
      maxLife: 999999,
      kind: 'ambient',
      color: season.particleColors[i % season.particleColors.length],
    }));
  }, [season]);

  // Unified high-FPS canvas loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    let lastTime = performance.now();
    let nextFirework = lastTime + 900;
    let nextSteam = lastTime + 240;
    let nextEmber = lastTime + 200;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const curSeason = seasonRef.current;

      if (!prefersReduced) {
        if (curSeason.hasFireworks && now >= nextFirework) {
          const fx = rand(width * 0.12, width * 0.64);
          const fy = rand(height * 0.12, height * 0.4);
          spawnBurstAtScreen(fx, fy, 30, curSeason.particleColors, 'fw', 142);
          nextFirework = now + rand(1100, 2500);
        }

        if (curSeason.hasPongalPot && now >= nextSteam) {
          particlesRef.current.push({
            x: width * 0.39 + rand(-8, 8),
            y: height - 196,
            vx: rand(-8, 12),
            vy: -rand(24, 42),
            r: rand(4, 8),
            rot: 0,
            vrot: 0,
            life: 0,
            maxLife: rand(1.4, 2.2),
            kind: 'steam',
            color: 'rgba(255,251,235,0.6)',
          });
          nextSteam = now + rand(200, 440);
        }

        if (now >= nextEmber) {
          particlesRef.current.push({
            x: rand(width * 0.74, width * 0.98),
            y: rand(height * 0.56, height * 0.92),
            vx: rand(-14, 14),
            vy: -rand(16, 38),
            r: rand(1.5, 3),
            rot: 0,
            vrot: 0,
            life: 0,
            maxLife: rand(1.4, 2.6),
            kind: 'ember',
            color: Math.random() < 0.7 ? '#FB7185' : '#7DD3FC',
          });
          nextEmber = now + rand(200, 400);
        }
      }

      ctx.clearRect(0, 0, width, height);
      const next: Particle[] = [];
      const wind = pointerRef.current.active ? pointerRef.current.nx * 28 : 0;

      for (const p of particlesRef.current) {
        if (p.kind === 'ambient') {
          if (!prefersReduced) {
            p.x += (p.vx + (curSeason.particleKind === 'fireflies' ? 0 : wind)) * dt;
            p.y += p.vy * dt;
            p.rot += p.vrot * dt;

            if (curSeason.particleKind === 'fireflies') {
              if (p.x < 10 || p.x > width - 10) p.vx *= -1;
              if (p.y < 10 || p.y > height - 10) p.vy *= -1;
            } else {
              if (p.y > height + 12) {
                p.y = -12;
                p.x = Math.random() * width;
              }
              if (p.x > width + 14) p.x = -14;
              if (p.x < -14) p.x = width + 14;
            }
          }

          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          if (curSeason.particleKind === 'confetti') {
            ctx.fillStyle = p.color;
            ctx.globalAlpha = 0.88;
            ctx.fillRect(-p.r, -p.r * 0.45, p.r * 2, p.r * 0.9);
          } else if (curSeason.particleKind === 'petals') {
            ctx.fillStyle = p.color;
            ctx.globalAlpha = 0.82;
            ctx.beginPath();
            ctx.ellipse(0, 0, p.r * 1.15, p.r * 0.6, 0, 0, Math.PI * 2);
            ctx.fill();
          } else if (curSeason.particleKind === 'fireflies') {
            const pulse = 0.45 + Math.sin(now * 0.004 + p.rot) * 0.4;
            const g = ctx.createRadialGradient(0, 0, 0, 0, 0, p.r * 3.8);
            g.addColorStop(0, p.color);
            g.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.globalAlpha = Math.max(0.15, pulse);
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(0, 0, p.r * 3.8, 0, Math.PI * 2);
            ctx.fill();
          } else if (p.r > 3.1) {
            const g = ctx.createRadialGradient(0, 0, 0, 0, 0, p.r * 1.6);
            g.addColorStop(0, 'rgba(255,255,255,0.92)');
            g.addColorStop(1, 'rgba(186,230,253,0)');
            ctx.globalAlpha = 0.48;
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(0, 0, p.r * 1.6, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.fillStyle = p.color;
            ctx.globalAlpha = 0.82;
            ctx.beginPath();
            ctx.arc(0, 0, p.r, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
          next.push(p);
          continue;
        }

        p.life += dt;
        if (p.life >= p.maxLife) continue;
        const t = p.life / p.maxLife;
        const alpha = 1 - t;

        if (p.kind === 'ripple') {
          ctx.strokeStyle = p.color;
          ctx.globalAlpha = alpha * 0.72;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r + t * 54, 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 1;
          next.push(p);
          continue;
        }

        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vrot * dt;

        if (p.kind === 'pop') {
          p.vx *= 0.985;
          p.vy += 290 * dt;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.r, -p.r * 0.45, p.r * 2, p.r * 0.9);
          ctx.restore();
        } else {
          if (p.kind === 'spark' || p.kind === 'fw') p.vy += 108 * dt;
          if (p.kind === 'fw') p.vx *= 0.97;
          if (p.kind === 'steam') p.r += dt * 7;

          ctx.globalAlpha = Math.max(0, alpha * (p.kind === 'steam' ? 0.48 : 0.94));
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        next.push(p);
      }
      particlesRef.current = next;

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('resize', resize);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [spawnBurstAtScreen]);

  const handleStagePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('[data-interactive-actor="true"]')) return;
    particlesRef.current.push({
      x: e.clientX,
      y: e.clientY,
      vx: 0,
      vy: 0,
      r: 6,
      rot: 0,
      vrot: 0,
      life: 0,
      maxLife: 0.9,
      kind: 'ripple',
      color: season.accent,
    });
    spawnBurstAtScreen(
      e.clientX,
      e.clientY,
      season.hasFireworks ? 28 : 14,
      season.particleColors,
      season.hasFireworks ? 'fw' : 'spark',
      season.hasFireworks ? 145 : 78
    );
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    pointerRef.current.active = true;
    pointerRef.current.nx = (e.clientX / window.innerWidth - 0.5) * 2;
    pointerRef.current.ny = (e.clientY / window.innerHeight - 0.5) * 2;
  };

  const showSideTimer = Boolean(
    showTimer && activeRound && (activeRound.status === 'live' || activeRound.status === 'paused')
  );

  return (
    <div
      role="dialog"
      aria-label="Seasonal Real World and Upside Down vinyl diorama"
      onPointerMove={handlePointerMove}
      onPointerDown={handleStagePointerDown}
      className="fixed inset-0 z-50 select-none overflow-hidden backdrop-blur-lg transition-all duration-700"
      style={{
        background: season.bgGradient,
        boxShadow: season.rimShadow,
      }}
    >
      {/* Subtle Upside Down crimson wash on the right 28% */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-y-0 right-0 w-[28%]"
        style={{
          background:
            'linear-gradient(90deg, rgba(231,29,54,0) 0%, rgba(76,5,25,0.42) 30%, rgba(25,6,14,0.82) 100%)',
        }}
      />

      {/* Glowing Dimensional Rift Tear dividing Real World & Upside Down */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-y-0 left-[72%] z-10 w-[3px] -translate-x-1/2"
        style={{
          background:
            'linear-gradient(180deg, transparent 0%, #00F0FF 28%, #FFF7ED 50%, #E71D36 74%, transparent 100%)',
          boxShadow: '0 0 22px rgba(231,29,54,0.85), 0 0 18px rgba(0,240,255,0.65)',
        }}
      />

      {/* Christmas Frosted Glass Corner Web */}
      {season.hasFrostWeb && (
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full opacity-60"
          viewBox="0 0 1440 900"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path d="M0 164 L108 72 L212 0 M0 86 L76 30 L132 0" stroke="rgba(224,242,254,0.58)" strokeWidth="1.2" fill="none" />
          <path d="M1440 165 L1318 68 L1240 0 M1374 0 L1396 92 L1440 132" stroke="rgba(253,164,175,0.42)" strokeWidth="1.2" fill="none" />
        </svg>
      )}

      {/* Draping Seasonal Fairy Lights (Christmas / New Year / Hawkins) */}
      {season.hasFairyLights && (
        <svg
          className="pointer-events-none absolute left-0 top-0 h-20 w-[72%]"
          viewBox="0 0 900 80"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path d="M0,16 Q150,58 300,20 T600,24 T900,14" stroke="rgba(226,232,240,0.3)" strokeWidth="1.6" fill="none" />
          {[
            { x: 95, y: 34, c: season.buntingColors[0] },
            { x: 185, y: 39, c: season.buntingColors[1] },
            { x: 270, y: 24, c: season.buntingColors[2] },
            { x: 375, y: 40, c: season.buntingColors[3] },
            { x: 475, y: 42, c: season.buntingColors[0] },
            { x: 565, y: 28, c: season.buntingColors[1] },
            { x: 675, y: 42, c: season.buntingColors[2] },
            { x: 785, y: 34, c: season.buntingColors[3] },
          ].map((b, idx) => (
            <circle
              key={idx}
              cx={b.x}
              cy={b.y}
              r="4.5"
              fill={b.c}
              className="anim-season-bulb"
              style={{
                animationDelay: `${idx * 0.25}s`,
                filter: `drop-shadow(0 0 9px ${b.c})`,
              }}
            />
          ))}
        </svg>
      )}

      {/* Pongal Mango-Leaf Thoranam Bunting along top */}
      {season.hasThoranam && (
        <svg
          viewBox="0 0 900 48"
          preserveAspectRatio="none"
          className="pointer-events-none absolute left-0 top-0 h-12 w-[72%] opacity-85"
          aria-hidden="true"
        >
          <line x1="0" y1="6" x2="900" y2="6" stroke="#FBBF24" strokeWidth="2" />
          {Array.from({ length: 16 }, (_, i) => (
            <g key={i} transform={`translate(${26 + i * 56}, 6)`}>
              <path d="M0,0 C-9,14 -8,32 0,39 C8,32 9,14 0,0 Z" fill={i % 2 === 0 ? '#16A34A' : '#22C55E'} />
              {i % 2 === 1 && <circle cx="0" cy="6" r="5" fill="#FBBF24" />}
            </g>
          ))}
        </svg>
      )}

      {/* New Year Grand 2027 Sky-Burst Reveal */}
      {season.hasYearReveal && (
        <div
          key={yearRevealKey}
          className="anim-year-reveal pointer-events-none absolute left-[36%] top-[18%] z-10 -translate-x-1/2 text-center"
        >
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.42em] text-[#FDE047]">
            Happy New Year
          </p>
          <div
            className="mt-1 font-display text-6xl font-bold tracking-[0.14em] text-transparent sm:text-8xl"
            style={{
              backgroundImage: 'linear-gradient(120deg, #FEF08A 0%, #FFFFFF 42%, #38BDF8 100%)',
              WebkitBackgroundClip: 'text',
              backgroundClip: 'text',
              filter: 'drop-shadow(0 0 36px rgba(253,224,71,0.55))',
            }}
          >
            {season.revealYear}
          </div>
        </div>
      )}

      {/* Unified real-time seasonal particle canvas */}
      <canvas ref={canvasRef} className="pointer-events-none absolute inset-0" aria-hidden="true" />

      {/* Top-Left Brand + Seasonal Greeting */}
      <div className="pointer-events-none absolute left-6 top-6 z-20 sm:left-8 sm:top-7">
        <p
          className="font-mono text-[10px] font-semibold uppercase tracking-[0.26em]"
          style={{ color: season.accent }}
        >
          Buildathon · {season.greeting}
        </p>
        <h2 className="mt-0.5 font-display text-xl font-semibold tracking-tight text-[#F0F9FF] sm:text-2xl">
          Vecna&apos;s Paradox
        </h2>
      </div>

      {/* Top-Right Medium Live Timer (strictly Admin / Projector only) */}
      <div className="absolute right-6 top-6 z-20 flex flex-col items-end gap-2 sm:right-8 sm:top-7">
        {showSideTimer && activeRound && (
          <div data-interactive-actor="true">
            <FloatingSideTimer
              round={activeRound}
              remainingSeconds={remainingSeconds}
              remainingRatio={remainingRatio}
              tensionLevel={tensionLevel}
              placement="overlay"
            />
          </div>
        )}
      </div>

      {/* World Headers above each half */}
      <div className="pointer-events-none absolute inset-x-0 bottom-[268px] z-10 hidden items-center px-8 font-mono text-[10px] uppercase tracking-[0.22em] sm:flex">
        <span className="w-[72%] text-left" style={{ color: season.accent }}>
          Real World · {season.label}
        </span>
        <span className="w-[28%] text-right text-[#FDA4AF]">Upside Down</span>
      </div>

      {/* Low-Poly Mountain Horizon + Seasonal Props */}
      <svg
        viewBox="0 0 1440 280"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-x-0 bottom-12 h-64 w-full"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="smLeft" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={season.mtnLeftTop} />
            <stop offset="100%" stopColor={season.mtnLeftBottom} />
          </linearGradient>
          <linearGradient id="smRight" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={season.mtnRightTop} />
            <stop offset="100%" stopColor={season.mtnRightBottom} />
          </linearGradient>
        </defs>

        {/* Pongal warm rising golden sun */}
        {season.hasPongalPot && (
          <g>
            <circle cx="380" cy="145" r="78" fill="rgba(253,224,71,0.16)" />
            <circle cx="380" cy="145" r="46" fill="rgba(251,191,36,0.48)" />
          </g>
        )}

        {/* Real World low-poly peaks */}
        <polygon points="0,226 150,92 220,226" fill="url(#smLeft)" />
        <polygon points="150,92 220,226 320,226" fill="url(#smRight)" />
        <polygon points="340,226 470,84 540,226" fill="url(#smLeft)" />
        <polygon points="470,84 540,226 660,226" fill="url(#smRight)" />
        <polygon points="710,226 845,100 915,226" fill="url(#smLeft)" />
        <polygon points="845,100 915,226 1020,226" fill="url(#smRight)" />
        {/* Upside Down dark jagged peaks */}
        <polygon points="1038,226 1165,86 1245,226" fill="rgba(76,5,25,0.68)" />
        <polygon points="1220,226 1350,74 1440,226" fill="rgba(45,8,20,0.88)" />

        {/* Glossy beveled ground horizon */}
        <rect x="0" y="226" width="1036" height="54" fill={season.groundTop} />
        <line x1="0" y1="226" x2="1036" y2="226" stroke={season.groundBevel} strokeWidth="2.8" />
        <rect x="1036" y="226" width="404" height="54" fill="rgba(76,5,25,0.52)" />
        <line x1="1036" y1="226" x2="1440" y2="226" stroke="#E71D36" strokeWidth="2.8" />

        {/* Glowing Hawkins Lab dome behind Brenner */}
        <g transform="translate(888, 134)" opacity="0.8">
          <rect x="0" y="34" width="96" height="58" rx="6" fill="#1E293B" stroke="#64748B" strokeWidth="1.2" />
          <path d="M18,34 C18,10 78,10 78,34 Z" fill="#334155" stroke="#94A3B8" strokeWidth="1.2" />
          {[14, 38, 62].map((x, i) => (
            <rect key={x} x={x} y="50" width="18" height="16" rx="2" fill={i === 1 ? '#67E8F9' : '#FDE68A'} opacity="0.85" />
          ))}
        </g>

        {/* Christmas Decorated Holiday Pine Tree */}
        {season.hasChristmasTree && (
          <g transform="translate(152, 86)">
            <rect x="34" y="114" width="14" height="26" rx="2" fill="#78350F" />
            <polygon points="41,10 78,66 4,66" fill="#166534" stroke="#86EFAC" strokeWidth="0.9" />
            <polygon points="41,38 84,96 -2,96" fill="#15803D" stroke="#86EFAC" strokeWidth="0.9" />
            <polygon points="41,66 90,118 -8,118" fill="#14532D" stroke="#BAE6FD" strokeWidth="1.1" />
            <circle cx="41" cy="8" r="6" fill="#FDE047" style={{ filter: 'drop-shadow(0 0 10px #FDE047)' }} />
            {[
              { x: 24, y: 58, c: '#FB7185' },
              { x: 56, y: 62, c: '#7DD3FC' },
              { x: 18, y: 90, c: '#FDE047' },
              { x: 46, y: 88, c: '#FB7185' },
              { x: 64, y: 94, c: '#4ADE80' },
              { x: 30, y: 110, c: '#7DD3FC' },
              { x: 56, y: 110, c: '#FDE047' },
            ].map((o, i) => (
              <circle
                key={i}
                cx={o.x}
                cy={o.y}
                r="4"
                fill={o.c}
                className="anim-season-bulb"
                style={{ animationDelay: `${i * 0.28}s` }}
              />
            ))}
          </g>
        )}

        {/* Pongal Festival Props: Swaying Sugarcane + Kolam */}
        {season.hasPongalPot && (
          <g>
            <path d="M98,226 Q90,152 80,96" stroke="#22C55E" strokeWidth="6" strokeLinecap="round" fill="none" />
            <path d="M80,96 Q54,88 44,110 M80,96 Q98,74 120,86" stroke="#4ADE80" strokeWidth="3.5" strokeLinecap="round" fill="none" />
            <path d="M180,226 Q188,158 196,104" stroke="#16A34A" strokeWidth="6" strokeLinecap="round" fill="none" />
            <path d="M196,104 Q218,94 232,114 M196,104 Q180,82 162,92" stroke="#4ADE80" strokeWidth="3.5" strokeLinecap="round" fill="none" />
            <g transform="translate(560, 254)">
              <ellipse rx="78" ry="14" fill="none" stroke="#FFFBEB" strokeWidth="1.6" strokeDasharray="4 3" />
              <ellipse rx="46" ry="9" fill="none" stroke="#F43F5E" strokeWidth="1.6" />
              <circle r="5" fill="#FDE047" />
            </g>
          </g>
        )}
      </svg>

      {/* Playful Snowball / Confetti / Petal Toss Arc between Dustin & Lucas */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed bottom-[104px] left-[41%] z-20 hidden sm:block"
      >
        <div
          className="anim-toss-arc h-3.5 w-3.5 rounded-full shadow-lg"
          style={{
            background:
              season.id === 'christmas'
                ? '#F0F9FF'
                : season.id === 'pongal'
                  ? '#FBBF24'
                  : season.id === 'new_year'
                    ? '#FDE047'
                    : '#00F0FF',
            boxShadow: `0 0 12px ${season.accent}`,
          }}
        />
      </div>

      {/* Musical note floating above Eddie */}
      <div
        aria-hidden="true"
        className="anim-season-float-note pointer-events-none fixed bottom-[132px] left-[66%] z-20 hidden font-display text-sm font-bold text-[#FDE047] sm:block"
      >
        ♪
      </div>

      {/* Interactive Pongal Boiling Clay Pot button */}
      {season.hasPongalPot && (
        <button
          type="button"
          data-interactive-actor="true"
          onClick={triggerSeasonalCelebration}
          className={`fixed bottom-[152px] left-[39%] z-20 flex -translate-x-1/2 cursor-pointer flex-col items-center border-0 bg-transparent p-0 transition-transform ${
            pongalBoil ? 'scale-115' : 'hover:scale-105'
          }`}
          title="Click the Pongal pot!"
        >
          <svg viewBox="0 0 64 56" className="h-14 w-16" aria-hidden="true">
            <path d="M18,22 Q32,10 46,22 Q48,29 40,30 Q32,26 24,30 Q16,29 18,22 Z" fill="#FFFBEB" />
            <ellipse cx="32" cy="20" rx="14" ry="5" fill="#FEF08A" />
            <ellipse cx="32" cy="36" rx="20" ry="16" fill="#B45309" stroke="#FDE68A" strokeWidth="1.2" />
            <path d="M14,34 Q32,42 50,34" stroke="#FDE047" strokeWidth="2.2" fill="none" />
            <path d="M16,41 Q32,47 48,41" stroke="#F43F5E" strokeWidth="1.8" fill="none" />
          </svg>
        </button>
      )}

      {/* Floating cute speech bubbles */}
      <div className="pointer-events-none fixed inset-x-0 bottom-14 z-30 h-56 w-full">
        {emotes.map((em) => (
          <div
            key={em.id}
            className="absolute -translate-x-1/2 -translate-y-full rounded-full border bg-[#050c17]/90 px-2.5 py-0.5 font-mono text-[11px] font-bold shadow-[0_8px_20px_rgba(0,0,0,0.45)] backdrop-blur-md"
            style={{
              left: `${em.xPct}%`,
              bottom: `${em.yPx}px`,
              color: em.accent,
              borderColor: `${em.accent}66`,
            }}
          >
            {em.text}
          </div>
        ))}
      </div>

      {/* LIVE MOVING & PLAYING CAST ON REAL WORLD SIDE */}
      <div className="fixed inset-x-0 bottom-[70px] z-20 hidden w-full sm:block">
        {/* Wheeler Family Trio (Karen, Ted, Nancy) gently swaying */}
        <div className="anim-season-wave absolute bottom-0 left-[6.5%] -translate-x-1/2">
          <div className={jumpingId === 'Wheelers' ? 'anim-face-pop' : ''}>
            <WheelerFamilyVinyl
              size={34}
              onClick={() => triggerActorReaction('Wheelers', 6.5, '#FDA4AF')}
            />
          </div>
        </div>

        {/* Joyce Byers gently waving her glowing fairy lights */}
        <div className="anim-season-wave absolute bottom-0 left-[14.5%] -translate-x-1/2" style={{ animationDelay: '0.5s' }}>
          <div className={jumpingId === 'Joyce' ? 'anim-face-pop' : ''}>
            <JoyceVinyl
              size={40}
              onClick={() => triggerActorReaction('Joyce', 14.5, '#FDE68A')}
            />
          </div>
        </div>

        {/* Playing-round CharacterAvatar Vinyl Cast (autonomously roaming, hopping & waving!) */}
        {heroes.map((hero) => (
          <button
            key={hero.id}
            type="button"
            data-interactive-actor="true"
            onClick={() => triggerActorReaction(hero.id, hero.xPct, season.accent)}
            style={{
              left: `${hero.xPct}%`,
              bottom: `${hero.yOffset}px`,
              transition: `left ${hero.durationMs}ms cubic-bezier(0.22, 1, 0.36, 1)`,
            }}
            className="absolute -translate-x-1/2 cursor-pointer border-0 bg-transparent p-0 focus:outline-none"
          >
            <div
              className={
                jumpingId === hero.id
                  ? 'anim-face-pop'
                  : hero.activity === 'hop'
                    ? 'anim-season-hop'
                    : hero.activity === 'wave'
                      ? 'anim-season-wave'
                      : 'anim-season-walk'
              }
              style={{
                transform: hero.facing === 'left' ? 'scaleX(-1)' : undefined,
              }}
            >
              <CharacterAvatar
                character={hero.id}
                mood={hero.mood}
                size={hero.size}
                label={hero.id}
                interactive
              />
            </div>
          </button>
        ))}

        {/* Billy Hargrove smoothly cruising */}
        <div
          className="absolute opacity-95"
          style={{
            left: `${billyPos.xPct}%`,
            bottom: 58,
            transform: 'translateX(-50%)',
            transition: `left ${billyPos.durationMs}ms cubic-bezier(0.22, 1, 0.36, 1)`,
          }}
        >
          <div className={jumpingId === 'Billy' ? 'anim-face-pop' : 'anim-season-walk'}>
            <BillyVinyl
              size={36}
              onClick={() => triggerActorReaction('Billy', billyPos.xPct, '#93C5FD')}
            />
          </div>
        </div>

        {/* Dr. Brenner patrolling outside Hawkins Research Lab */}
        <div
          className="absolute"
          style={{
            left: `${brennerPos.xPct}%`,
            bottom: 58,
            transform: 'translateX(-50%)',
            transition: `left ${brennerPos.durationMs}ms cubic-bezier(0.22, 1, 0.36, 1)`,
          }}
        >
          <div className={jumpingId === 'Brenner' ? 'anim-face-pop' : 'anim-season-wave'}>
            <BrennerVinyl
              size={38}
              onClick={() => triggerActorReaction('Brenner', brennerPos.xPct, '#CBD5E1')}
            />
          </div>
        </div>
      </div>

      {/* Compact mobile Real World cast strip */}
      <div className="fixed bottom-[72px] left-2 right-[30%] z-20 flex items-end justify-around gap-1 sm:hidden">
        <div className="anim-season-wave">
          <JoyceVinyl size={28} label="Joyce" onClick={() => triggerActorReaction('Joyce', 14, '#FDE68A')} />
        </div>
        <div className="anim-season-walk">
          <CharacterAvatar character="Mike" mood="calm_focus" size={28} interactive />
        </div>
        <div className="anim-season-hop">
          <CharacterAvatar character="Eleven" mood="escaped_joy" size={28} interactive />
        </div>
        <div className="anim-season-wave">
          <BrennerVinyl size={28} label="Brenner" onClick={() => triggerActorReaction('Brenner', 56, '#CBD5E1')} />
        </div>
      </div>

      {/* UPSIDE DOWN LIVE CAST (Full Demogorgon Vinyl + Autonomous Prowling Demodog) */}
      <div className="fixed inset-x-0 bottom-[70px] z-20">
        <div className="anim-season-sway absolute bottom-1 left-[82%] -translate-x-1/2 sm:left-[83%]">
          <div className={jumpingId === 'Demogorgon' ? 'anim-face-pop' : ''}>
            <DemogorgonVinyl
              size={60}
              onClick={() => triggerActorReaction('Demogorgon', 83, '#FB7185')}
            />
          </div>
        </div>

        <div
          className="absolute bottom-0 -translate-x-1/2 transition-[left] duration-1000 ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{ left: `${dogPosPct}%` }}
        >
          <div className={jumpingId === 'Demodog' ? 'anim-face-pop' : ''}>
            <DemodogSprite
              state={dogState}
              size={44}
              facing={dogFacing}
              label="Demodog"
              onClick={() => {
                setDogState('capturing');
                triggerActorReaction('Demodog', dogPosPct, '#E71D36');
              }}
            />
          </div>
        </div>
      </div>

      {/* Bottom Bar: Seasonal Preview Switcher + Celebrate Action + Return Button */}
      <div className="pointer-events-none fixed inset-x-0 bottom-3.5 z-30 flex flex-wrap items-center justify-center gap-2 px-4">
        {/* <button
          type="button"
          data-interactive-actor="true"
          onClick={triggerSeasonalCelebration}
          className="pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 rounded-full border bg-[#050c17]/85 px-3.5 py-1.5 font-mono text-[10px] font-semibold shadow-lg backdrop-blur-md transition-transform hover:scale-105"
          style={{ color: season.accent, borderColor: `${season.accent}66` }}
        > 
          {season.id === 'new_year' ? (
            <PartyPopper className="h-3.5 w-3.5" />
          ) : season.id === 'pongal' ? (
            <Sun className="h-3.5 w-3.5" />
          ) : (
            <Snowflake className="h-3.5 w-3.5" />
          )}
          {season.id === 'new_year'
            ? 'Launch 2027'
            : season.id === 'pongal'
              ? 'Boil Pongal'
              : season.id === 'christmas'
                ? 'Snow Flurry'
                : 'Spark'}
        </button> */}

        <div
          data-interactive-actor="true"
          className="pointer-events-auto inline-flex items-center gap-0.5 rounded-full border border-white/15 bg-[#050c17]/80 p-1 backdrop-blur-md"
        >
          <button
            type="button"
            onClick={() => setSeasonMode('auto')}
            className={`cursor-pointer rounded-full px-2.5 py-1 font-mono text-[10px] font-medium transition-colors ${
              seasonMode === 'auto'
                ? 'bg-white/15 text-white'
                : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            Auto
          </button>
          {SEASON_IDS.map((sid) => {
            const active = seasonMode === sid;
            const cfg = SEASON_CONFIGS[sid];
            return (
              <button
                key={sid}
                type="button"
                onClick={() => setSeasonMode(sid)}
                className={`cursor-pointer rounded-full px-2.5 py-1 font-mono text-[10px] font-medium transition-colors ${
                  active
                    ? 'bg-white/15 text-white'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
                style={active ? { color: cfg.accent } : undefined}
              >
                {cfg.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          data-interactive-actor="true"
          onClick={onDismiss}
          className="pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/20 bg-[#050c17]/85 px-4 py-1.5 font-mono text-[11px] font-medium text-[#F8FAFC] shadow-[0_8px_24px_rgba(0,0,0,0.45)] backdrop-blur-md transition-all hover:border-white/40 hover:bg-[#0c1b2e]"
        >
          <ArrowLeft className="h-3.5 w-3.5" style={{ color: season.accent }} />
          Return
        </button>
      </div>
    </div>
  );
}
