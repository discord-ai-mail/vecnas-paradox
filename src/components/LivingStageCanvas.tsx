import { useEffect, useRef } from 'react';
import type { AvatarMood } from '../types/event';
import type { SeasonConfig } from '../lib/seasonTheme';
import type { SceneChapter } from '../lib/livingScene';

export interface LiveActorVisual {
  key: string;
  xPct: number;
  yPx: number; // height offset upward from groundY (positive = floating)
  mood: AvatarMood;
  accent: string;
  facing: 1 | -1;
}

export interface WallDramaVisual {
  breachLevel: number; // 0..1 widening tear & branching cracks across the dimensional wall
  wallShake: number; // 0..1 tremor when Demodog / Vecna slams the wall
  impactFlash: number; // 0..1 impact glow on breach or handover
  vecna: {
    active: boolean;
    xPct: number;
    yPx: number;
    facing: 1 | -1;
    mode: 'lurk' | 'breach' | 'stalk' | 'grab' | 'drag' | 'handover' | 'celebrate';
    armTarget: { xPct: number; yPx: number } | null;
    handoverGlow: number;
  };
  flayer: {
    intensity: number; // 0..1 scales looming presence with trapped/critical count
    pulse: number; // 0..1 flashes crimson on soul handover
    targets: Array<{ xPct: number; yPx: number; active: boolean }>;
  };
}

export interface LivingStageHandle {
  triggerActionAt: (x: number, y: number) => void;
  triggerMajorDrama: () => void;
  triggerWallImpact: (xPct?: number, yPx?: number, color?: string) => void;
}

interface LivingStageCanvasProps {
  season: SeasonConfig;
  chapter: SceneChapter;
  chapterIndex: number;
  chapterProgress: number; // 0..1 within current chapter
  stageRef: React.MutableRefObject<LivingStageHandle | null>;
  liveActorsRef?: React.MutableRefObject<LiveActorVisual[]>;
  wallDramaRef?: React.MutableRefObject<WallDramaVisual | null>;
  /** Strictly silent world when null (focused/on edge/sprinting/critical); bursts crackers on win! */
  celebrationWinner?: 'vecna' | 'demodog' | 'characters' | null;
  onStageClick?: (x: number, y: number) => void;
  onActorFocus?: (xPct: number) => void;
}

interface HexRGB {
  r: number;
  g: number;
  b: number;
}

function hexToRgb(hex: string): HexRGB {
  const clean = hex.replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function mixRgb(a: HexRGB, b: HexRGB, t: number): string {
  const k = Math.max(0, Math.min(1, t));
  return `rgb(${Math.round(a.r + (b.r - a.r) * k)}, ${Math.round(a.g + (b.g - a.g) * k)}, ${Math.round(a.b + (b.b - a.b) * k)})`;
}

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

interface SkyParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
  depth: number; // 0.3..1.0 parallax
  phase: number;
  color: string;
  rot: number;
  vrot: number;
}

interface BurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  maxLife: number;
  color: string;
  gravity: number;
  drag: number;
  kind: 'spark' | 'smoke' | 'petal' | 'foam' | 'ring';
}

interface RocketShell {
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetY: number;
  color: string;
  trail: Array<{ x: number; y: number }>;
}

interface SkyLantern {
  x: number;
  y: number;
  vy: number;
  size: number;
  phase: number;
  hue: string;
  life: number;
  maxLife: number;
}

interface YearDot {
  tx: number;
  ty: number;
  x: number;
  y: number;
  phase: number;
  color: string;
}

function buildYearDots(cx: number, cy: number, scale: number, colors: string[]): YearDot[] {
  const off = document.createElement('canvas');
  off.width = 420;
  off.height = 140;
  const octx = off.getContext('2d');
  if (!octx) return [];
  octx.fillStyle = '#FFFFFF';
  octx.font = '700 104px "Space Grotesk", sans-serif';
  octx.textAlign = 'center';
  octx.textBaseline = 'middle';
  octx.fillText('2027', 210, 72);
  const data = octx.getImageData(0, 0, off.width, off.height).data;
  const dots: YearDot[] = [];
  const step = 6;
  for (let y = 0; y < off.height; y += step) {
    for (let x = 0; x < off.width; x += step) {
      if (data[(y * off.width + x) * 4 + 3] > 140) {
        const tx = cx + (x - 210) * scale;
        const ty = cy + (y - 72) * scale;
        dots.push({
          tx,
          ty,
          x: tx + rand(-80, 80),
          y: ty + rand(-80, 80),
          phase: rand(0, Math.PI * 2),
          color: colors[dots.length % colors.length],
        });
      }
    }
  }
  return dots;
}

export function LivingStageCanvas({
  season,
  chapter,
  chapterIndex,
  chapterProgress,
  stageRef,
  liveActorsRef,
  wallDramaRef,
  celebrationWinner = null,
  onStageClick,
}: LivingStageCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const seasonRef = useRef(season);
  const chapterRef = useRef(chapter);
  const chapterIdxRef = useRef(chapterIndex);
  const chapterProgRef = useRef(chapterProgress);
  const actorsRef = useRef(liveActorsRef);
  actorsRef.current = liveActorsRef;
  const dramaRef = useRef(wallDramaRef);
  dramaRef.current = wallDramaRef;
  const winnerRef = useRef<'vecna' | 'demodog' | 'characters' | null>(celebrationWinner);
  winnerRef.current = celebrationWinner;

  seasonRef.current = season;
  chapterRef.current = chapter;
  chapterIdxRef.current = chapterIndex;
  chapterProgRef.current = chapterProgress;

  // Live simulation refs
  const pointerRef = useRef({ x: 0, y: 0, vx: 0, nx: 0, ny: 0, active: false });
  const skyColorRef = useRef({
    top: hexToRgb(chapter.skyTop),
    mid: hexToRgb(chapter.skyMid),
    hor: hexToRgb(chapter.skyHorizon),
    celX: chapter.celestialX,
    celY: chapter.celestialY,
    celR: chapter.celestialR,
    ray: chapter.rayIntensity,
    glow: chapter.groundGlow,
    drama: chapter.dramaIntensity,
  });

  const fxStateRef = useRef({
    flash: 0, // explosion / lightning illumination
    bellAngle: 0,
    bellVel: 0,
    potSurge: 0,
    lampBoost: 0,
    boltAlpha: 0,
    boltPts: [] as Array<{ x: number; y: number }>,
    cartX: 0.08,
    kolamProg: 0,
    verseProg: 0,
  });

  const skyParticlesRef = useRef<SkyParticle[]>([]);
  const burstsRef = useRef<BurstParticle[]>([]);
  const rocketsRef = useRef<RocketShell[]>([]);
  const lanternsRef = useRef<SkyLantern[]>([]);
  const yearDotsRef = useRef<YearDot[]>([]);
  const starsRef = useRef<Array<{ x: number; y: number; r: number; p: number }>>([]);
  const paddyRef = useRef<Array<{ x: number; h: number; bend: number; vel: number; phase: number }>>([]);

  // Seed season-specific ambient layers whenever season changes
  useEffect(() => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const count =
      season.particleKind === 'snow' ? 110 : season.particleKind === 'petals' ? 58 : season.particleKind === 'confetti' ? 54 : 52;

    skyParticlesRef.current = Array.from({ length: count }, (_, i) => {
      const depth = rand(0.35, 1.0);
      return {
        x: Math.random() * w,
        y: Math.random() * h,
        vx:
          season.particleKind === 'snow'
            ? rand(-14, 18) * depth
            : season.particleKind === 'petals'
              ? rand(8, 34) * depth
              : rand(-10, 14),
        vy:
          season.particleKind === 'snow'
            ? rand(18, 52) * depth
            : season.particleKind === 'petals'
              ? rand(12, 32) * depth
              : season.particleKind === 'confetti'
                ? rand(22, 54) * depth
                : rand(-8, 12),
        r:
          season.particleKind === 'snow'
            ? depth > 0.78
              ? rand(2.6, 4.6)
              : rand(1.0, 2.3)
            : rand(2.2, 4.4) * depth,
        alpha: rand(0.35, 0.85) * depth,
        depth,
        phase: Math.random() * Math.PI * 2,
        color: season.particleColors[i % season.particleColors.length],
        rot: rand(0, Math.PI * 2),
        vrot: rand(-2.8, 2.8),
      };
    });

    starsRef.current = Array.from({ length: 78 }, () => ({
      x: Math.random(),
      y: Math.random() * 0.58,
      r: rand(0.6, 1.8),
      p: Math.random() * Math.PI * 2,
    }));

    paddyRef.current = Array.from({ length: 92 }, (_, i) => ({
      x: (i / 91) * 0.73,
      h: rand(44, 78),
      bend: 0,
      vel: 0,
      phase: i * 0.28,
    }));

    burstsRef.current = [];
    rocketsRef.current = [];
    lanternsRef.current = [];
    fxStateRef.current.kolamProg = 0;
    fxStateRef.current.verseProg = 0;
    fxStateRef.current.potSurge = 0;
    fxStateRef.current.bellAngle = 0;
    fxStateRef.current.bellVel = 0;
    fxStateRef.current.lampBoost = 0;

    if (season.id === 'new_year' || Boolean(season.pongalVariant)) {
      const scale = Math.min(1.0, Math.max(0.56, w / 1180));
      yearDotsRef.current = buildYearDots(w * 0.36, h * 0.25, scale, ['#FEF08A', '#FFFFFF', '#38BDF8', '#FB7185']);
    } else {
      yearDotsRef.current = [];
    }
  }, [season]);

  // Attach interactive methods for parent clicks / chapter triggers
  useEffect(() => {
    const launchRocket = (sx: number, targetY: number, color?: string) => {
      const cur = seasonRef.current;
      rocketsRef.current.push({
        x: sx,
        y: window.innerHeight - 64,
        vx: rand(-35, 35),
        vy: -rand(460, 620),
        targetY,
        color: color ?? cur.particleColors[Math.floor(Math.random() * cur.particleColors.length)],
        trail: [],
      });
    };

    const spawnRing = (x: number, y: number, color: string, r = 10, maxLife = 1.2) => {
      burstsRef.current.push({
        x,
        y,
        vx: 0,
        vy: 0,
        r,
        life: 0,
        maxLife,
        color,
        gravity: 0,
        drag: 1,
        kind: 'ring',
      });
    };

    const spawnBurst = (
      x: number,
      y: number,
      count: number,
      colors: string[],
      speed: number,
      kind: BurstParticle['kind'] = 'spark',
      gravity = 110
    ) => {
      for (let i = 0; i < count; i++) {
        const ang = rand(0, Math.PI * 2);
        const spd = rand(speed * 0.3, speed);
        burstsRef.current.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - (kind === 'petal' ? 35 : 0),
          r: kind === 'petal' ? rand(3, 5.2) : kind === 'foam' ? rand(4, 8) : rand(1.6, 3.4),
          life: 0,
          maxLife: kind === 'petal' ? rand(1.8, 3.2) : rand(0.85, 1.7),
          color: colors[i % colors.length],
          gravity,
          drag: kind === 'spark' ? 0.965 : 0.985,
          kind,
        });
      }
    };

    stageRef.current = {
      triggerWallImpact: (xPct = 72, yPx = 88, color = '#E71D36') => {
        const w = window.innerWidth;
        const h = window.innerHeight;
        const ix = (xPct / 100) * w;
        const iy = h - 66 - yPx;
        fxStateRef.current.flash = Math.min(0.85, fxStateRef.current.flash + 0.35);
        spawnRing(ix, iy, color, 10, 1.0);
        spawnBurst(ix, iy, 22, [color, '#FB7185', '#FFFFFF', '#00F0FF'], 185, 'spark', 90);
      },
      triggerActionAt: (x: number, y: number) => {
        const cur = seasonRef.current;
        const w = window.innerWidth;
        const h = window.innerHeight;
        // Clicking directly on the dimensional seam slams sparks off the barrier
        if (Math.abs(x - w * 0.72) < 92) {
          fxStateRef.current.flash = Math.min(0.8, fxStateRef.current.flash + 0.42);
          spawnRing(w * 0.72, y, '#E71D36', 10, 1.15);
          spawnBurst(w * 0.72, y, 26, ['#E71D36', '#FB7185', '#00F0FF', '#FFFFFF'], 195, 'spark', 95);
          return;
        }
        if (cur.id === 'new_year') {
          launchRocket(x, Math.max(h * 0.12, Math.min(y, h * 0.38)));
        } else if (cur.pongalVariant === 'kaanum') {
          lanternsRef.current.push({
            x,
            y: Math.min(y, h - 100),
            vy: -rand(32, 54),
            size: rand(11, 15),
            phase: rand(0, Math.PI * 2),
            hue: ['#FB7185', '#FDE047', '#FB923C'][Math.floor(Math.random() * 3)],
            life: 0,
            maxLife: rand(8, 12),
          });
          spawnRing(x, y, '#FDE047', 6, 0.9);
        } else if (cur.pongalVariant === 'maatu') {
          fxStateRef.current.bellVel += 14 * (Math.random() > 0.5 ? 1 : -1);
          spawnRing(w * 0.25, h - 150, '#FDE047', 12, 1.3);
          spawnRing(w * 0.25, h - 150, '#FB923C', 22, 1.1);
          spawnBurst(x, y, 22, cur.particleColors, 120, 'petal', 75);
        } else if (cur.pongalVariant === 'thiruvalluvar') {
          fxStateRef.current.lampBoost = 1;
          spawnRing(w * 0.29, h - 165, '#FCD34D', 10, 1.4);
          spawnBurst(x, y, 20, ['#FEF3C7', '#FCD34D', '#F59E0B'], 85, 'spark', -18);
        } else if (cur.pongalVariant === 'suriya') {
          fxStateRef.current.potSurge = 1;
          spawnBurst(w * 0.37, h - 168, 22, ['#FFFBEB', '#FEF08A'], 125, 'foam', 165);
          spawnBurst(x, y, 22, cur.particleColors, 115, 'petal', 65);
          spawnRing(w * 0.37, h - 168, '#FDE047', 12, 1.1);
        } else if (cur.pongalVariant === 'ulavar') {
          spawnBurst(x, y, 28, ['#FDE047', '#4ADE80', '#FEF08A'], 135, 'petal', 55);
          spawnRing(x, y, '#4ADE80', 10, 1.0);
        } else if (cur.id === 'christmas') {
          spawnBurst(x, y, 28, ['#FFFFFF', '#E0F2FE', '#BAE6FD'], 120, 'spark', 40);
          spawnRing(x, y, '#7DD3FC', 8, 1.0);
        } else {
          fxStateRef.current.boltAlpha = 0.9;
          fxStateRef.current.flash = 0.45;
          spawnRing(x, y, '#00F0FF', 8, 0.9);
          spawnBurst(x, y, 24, ['#00F0FF', '#FFFFFF', '#FB7185'], 140, 'spark', 45);
        }
      },
      triggerMajorDrama: () => {
        const cur = seasonRef.current;
        const w = window.innerWidth;
        const h = window.innerHeight;
        if (cur.id === 'new_year') {
          launchRocket(w * 0.18, h * 0.22, '#FDE047');
          window.setTimeout(() => launchRocket(w * 0.36, h * 0.17, '#38BDF8'), 240);
          window.setTimeout(() => launchRocket(w * 0.54, h * 0.24, '#FB7185'), 460);
        } else if (cur.pongalVariant === 'suriya') {
          fxStateRef.current.potSurge = 1;
          spawnBurst(w * 0.37, h - 168, 28, ['#FFFBEB', '#FEF08A'], 140, 'foam', 165);
          spawnRing(w * 0.37, h - 168, '#FBBF24', 16, 1.3);
        } else if (cur.pongalVariant === 'maatu') {
          fxStateRef.current.bellVel += 18;
          spawnRing(w * 0.25, h - 150, '#FDE047', 12, 1.4);
          window.setTimeout(() => spawnRing(w * 0.25, h - 150, '#F43F5E', 18, 1.2), 200);
          spawnBurst(w * 0.25, h - 190, 28, cur.particleColors, 120, 'petal', 70);
        } else if (cur.pongalVariant === 'thiruvalluvar') {
          fxStateRef.current.lampBoost = 1;
          fxStateRef.current.verseProg = 0.05;
          spawnRing(w * 0.29, h - 165, '#FCD34D', 12, 1.5);
        } else if (cur.pongalVariant === 'ulavar') {
          paddyRef.current.forEach((st) => {
            st.vel += rand(1.4, 3.2);
          });
          spawnBurst(w * 0.2, h - 120, 32, ['#FDE047', '#4ADE80'], 160, 'petal', 40);
        } else if (cur.pongalVariant === 'kaanum') {
          for (let i = 0; i < 6; i++) {
            window.setTimeout(() => {
              lanternsRef.current.push({
                x: w * rand(0.14, 0.62),
                y: h - 96,
                vy: -rand(30, 52),
                size: rand(11, 16),
                phase: rand(0, Math.PI * 2),
                hue: ['#FB7185', '#FDE047', '#FB923C'][i % 3],
                life: 0,
                maxLife: rand(9, 13),
              });
            }, i * 190);
          }
        } else if (cur.id === 'christmas') {
          spawnBurst(w * 0.22, h * 0.25, 36, ['#FFFFFF', '#BAE6FD', '#FDE68A'], 135, 'spark', 35);
          fxStateRef.current.flash = 0.22;
        } else {
          fxStateRef.current.boltAlpha = 1;
          fxStateRef.current.flash = 0.52;
          spawnRing(w * 0.72, h * 0.55, '#E71D36', 18, 1.0);
          spawnRing(w * 0.72, h * 0.55, '#00F0FF', 10, 0.9);
        }
      },
    };
  }, [stageRef]);

  // Main 60fps canvas loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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
      if (seasonRef.current.id === 'new_year' || Boolean(seasonRef.current.pongalVariant)) {
        const scale = Math.min(1.0, Math.max(0.56, width / 1180));
        yearDotsRef.current = buildYearDots(width * 0.36, height * 0.25, scale, ['#FEF08A', '#FFFFFF', '#38BDF8', '#FB7185']);
      }
    };
    resize();

    const onMove = (e: PointerEvent) => {
      const dx = e.clientX - pointerRef.current.x;
      pointerRef.current.vx = dx;
      pointerRef.current.x = e.clientX;
      pointerRef.current.y = e.clientY;
      pointerRef.current.nx = (e.clientX / width - 0.5) * 2;
      pointerRef.current.ny = (e.clientY / height - 0.5) * 2;
      pointerRef.current.active = true;
    };

    const onResize = () => resize();
    window.addEventListener('pointermove', onMove);
    window.addEventListener('resize', onResize);

    const spawnLightningBolt = () => {
      const sx = width * rand(0.62, 0.9);
      const pts = [{ x: sx, y: 0 }];
      let cx = sx;
      let cy = 0;
      const steps = 8;
      for (let i = 1; i <= steps; i++) {
        cx += rand(-55, 55);
        cy += (height * 0.62) / steps;
        pts.push({ x: cx, y: cy });
      }
      fxStateRef.current.boltPts = pts;
      fxStateRef.current.boltAlpha = 0.95;
      fxStateRef.current.flash = Math.max(fxStateRef.current.flash, 0.38);
    };

    let rafId = 0;
    let lastTime = performance.now();
    let rocketTimer = 0.9;
    let lanternTimer = 1.2;
    let boltTimer = 2.6;
    let foamTimer = 0.2;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const cur = seasonRef.current;
      const ch = chapterRef.current;
      const cIdx = chapterIdxRef.current;
      const cProg = chapterProgRef.current;
      const st = fxStateRef.current;
      const ptr = pointerRef.current;
      ptr.vx *= 0.85;

      // Smoothly ease sky & atmosphere toward active chapter
      const sc = skyColorRef.current;
      const lerpAmt = Math.min(1, dt * 1.4);
      const tTop = hexToRgb(ch.skyTop);
      const tMid = hexToRgb(ch.skyMid);
      const tHor = hexToRgb(ch.skyHorizon);
      sc.top.r += (tTop.r - sc.top.r) * lerpAmt;
      sc.top.g += (tTop.g - sc.top.g) * lerpAmt;
      sc.top.b += (tTop.b - sc.top.b) * lerpAmt;
      sc.mid.r += (tMid.r - sc.mid.r) * lerpAmt;
      sc.mid.g += (tMid.g - sc.mid.g) * lerpAmt;
      sc.mid.b += (tMid.b - sc.mid.b) * lerpAmt;
      sc.hor.r += (tHor.r - sc.hor.r) * lerpAmt;
      sc.hor.g += (tHor.g - sc.hor.g) * lerpAmt;
      sc.hor.b += (tHor.b - sc.hor.b) * lerpAmt;
      sc.celX += (ch.celestialX - sc.celX) * lerpAmt;
      sc.celY += (ch.celestialY - sc.celY) * lerpAmt;
      sc.celR += (ch.celestialR - sc.celR) * lerpAmt;
      sc.ray += (ch.rayIntensity - sc.ray) * lerpAmt;
      sc.glow += (ch.groundGlow - sc.glow) * lerpAmt;
      sc.drama += (ch.dramaIntensity - sc.drama) * lerpAmt;

      // Update reactive prop physics
      st.flash = Math.max(0, st.flash - dt * 1.4);
      st.potSurge = Math.max(0, st.potSurge - dt * 0.48);
      st.lampBoost = Math.max(0, st.lampBoost - dt * 0.42);
      st.boltAlpha = Math.max(0, st.boltAlpha - dt * 2.2);
      st.kolamProg = Math.min(1, st.kolamProg + dt * 0.14);
      st.verseProg = Math.min(1, st.verseProg + dt * (cIdx === 2 ? 0.18 : 0.08));
      st.cartX = (st.cartX + dt * 0.018) % 0.84;

      // Pendulum bell spring physics
      const bellAcc = -38 * st.bellAngle - 2.6 * st.bellVel + Math.sin(now * 0.0022) * (0.6 + sc.drama * 1.8);
      st.bellVel += bellAcc * dt;
      st.bellAngle += st.bellVel * dt;

      const pxShift = ptr.active ? ptr.nx * 14 : Math.sin(now * 0.0004) * 6;
      const groundY = height - 66;
      const seamX = width * 0.72;

      // ─── 1. LIVING SKY GRADIENT ───
      const skyGrad = ctx.createLinearGradient(0, 0, 0, height);
      skyGrad.addColorStop(0, mixRgb(sc.top, { r: 255, g: 240, b: 200 }, st.flash * 0.14));
      skyGrad.addColorStop(0.55, mixRgb(sc.mid, { r: 255, g: 210, b: 140 }, st.flash * 0.18));
      skyGrad.addColorStop(1, mixRgb(sc.hor, { r: 255, g: 230, b: 170 }, st.flash * 0.22));
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, width, height);

      // Subtle Upside-Down crimson depth tint on right 28%
      const rightWash = ctx.createLinearGradient(seamX - 80, 0, width, 0);
      rightWash.addColorStop(0, 'rgba(30,6,18,0)');
      rightWash.addColorStop(0.45, 'rgba(56,8,24,0.45)');
      rightWash.addColorStop(1, 'rgba(18,4,12,0.88)');
      ctx.fillStyle = rightWash;
      ctx.fillRect(seamX - 80, 0, width - seamX + 80, height);

      // Twinkling starfield in dark/dusk chapters
      if (sc.celY < 0.56 || cur.id === 'christmas' || cur.id === 'new_year' || cur.id === 'hawkins' || cur.pongalVariant === 'kaanum' || cur.pongalVariant === 'thiruvalluvar') {
        const starAlphaBase = cur.pongalVariant === 'suriya' ? Math.max(0, 0.55 - sc.drama * 0.5) : 0.7;
        if (starAlphaBase > 0.05) {
          for (const star of starsRef.current) {
            const tw = 0.35 + Math.sin(now * 0.002 + star.p) * 0.35;
            ctx.fillStyle = `rgba(255,250,235,${(starAlphaBase * tw).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(star.x * width - pxShift * 0.18, star.y * height, star.r, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Northern Lights Aurora ribbons in Christmas
      if (cur.id === 'christmas') {
        ctx.save();
        for (let band = 0; band < 3; band++) {
          ctx.beginPath();
          const baseY = height * (0.14 + band * 0.07);
          ctx.moveTo(0, baseY);
          for (let x = 0; x <= width * 0.74; x += 28) {
            const wy =
              baseY +
              Math.sin(x * 0.0045 + now * 0.0007 + band * 1.6) * 28 +
              Math.cos(x * 0.009 - now * 0.0005) * 14;
            ctx.lineTo(x, wy);
          }
          ctx.lineTo(width * 0.74, baseY + 120);
          ctx.lineTo(0, baseY + 120);
          ctx.closePath();
          const ag = ctx.createLinearGradient(0, baseY - 20, 0, baseY + 100);
          ag.addColorStop(0, 'rgba(56,189,248,0)');
          ag.addColorStop(0.35, band === 1 ? 'rgba(52,211,153,0.14)' : 'rgba(125,211,252,0.13)');
          ag.addColorStop(1, 'rgba(56,189,248,0)');
          ctx.fillStyle = ag;
          ctx.fill();
        }
        ctx.restore();
      }

      // ─── 2. CELESTIAL BODY & VOLUMETRIC DIAGONAL LIGHT SHAFTS ───
      const celX = width * sc.celX - pxShift * 0.25;
      const celY = height * sc.celY;
      const celHalo = ctx.createRadialGradient(celX, celY, sc.celR * 0.3, celX, celY, sc.celR * 4.4);
      celHalo.addColorStop(0, ch.celestialColor);
      celHalo.addColorStop(0.24, cur.id === 'hawkins' && cIdx === 2 ? 'rgba(231,29,54,0.34)' : 'rgba(253,224,71,0.22)');
      celHalo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = ch.celestialGlow;
      ctx.fillStyle = celHalo;
      ctx.beginPath();
      ctx.arc(celX, celY, sc.celR * 4.4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = ch.celestialColor;
      ctx.globalAlpha = 0.88 * ch.celestialGlow;
      ctx.beginPath();
      ctx.arc(celX, celY, sc.celR * 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      // Rotating volumetric sunbeams / moonbeams sweeping softly across scene
      if (sc.ray > 0.08) {
        ctx.save();
        ctx.translate(celX, celY);
        const rayCount = 7;
        for (let i = 0; i < rayCount; i++) {
          const ang = (i / rayCount) * Math.PI * 1.15 - Math.PI * 0.05 + Math.sin(now * 0.00035 + i) * 0.08;
          ctx.save();
          ctx.rotate(ang);
          const rg = ctx.createLinearGradient(0, 0, 0, height * 0.95);
          rg.addColorStop(0, `rgba(254,243,199,${(sc.ray * 0.12).toFixed(3)})`);
          rg.addColorStop(1, 'rgba(254,243,199,0)');
          ctx.fillStyle = rg;
          ctx.beginPath();
          ctx.moveTo(-18, 0);
          ctx.lineTo(18, 0);
          ctx.lineTo(130, height * 0.95);
          ctx.lineTo(-130, height * 0.95);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      }

      // ─── 3. NEW YEAR 2027 SPARKLER CONSTELLATION (follows into Jan 14–18 Pongal main days; silent until win!) ───
      const activeWinner = winnerRef.current;
      const showYearConstellation = cur.id === 'new_year' || Boolean(cur.pongalVariant);
      if (!prefersReduced && showYearConstellation) {
        // Draw living 2027 particle constellation softly behind Pongal days and boldly during New Year; rockets burst ONLY on win!
        const baseAlpha = cur.id === 'new_year' ? 1 : 0.42;
        const targetForm =
          (activeWinner ? 1 : cIdx === 2 ? 0.85 : cIdx === 1 ? 0.3 + cProg * 0.4 : 0.14) * baseAlpha;
        if (yearDotsRef.current.length > 0 && targetForm > 0.08) {
          for (const d of yearDotsRef.current) {
            d.x += (d.tx - d.x) * Math.min(1, dt * 2.6);
            d.y += (d.ty - d.y) * Math.min(1, dt * 2.6);
            const shimmer = 0.55 + Math.sin(now * 0.006 + d.phase) * 0.4;
            ctx.fillStyle = d.color;
            ctx.globalAlpha = targetForm * shimmer;
            ctx.beginPath();
            ctx.arc(d.x, d.y + Math.sin(now * 0.002 + d.phase) * 1.4, 2.0, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        }
      }

      // ─── 3b. VICTORY CRACKERS & SEASONAL CELEBRATION (Strictly ONLY when a team wins!) ───
      if (!prefersReduced && activeWinner) {
        rocketTimer -= dt;
        if (rocketTimer <= 0) {
          const teamColors =
            activeWinner === 'vecna'
              ? ['#E71D36', '#FF4D6D', '#FDE047', '#FB7185']
              : activeWinner === 'demodog'
                ? ['#F59E0B', '#FB923C', '#E71D36', '#FDE047']
                : ['#00F0FF', '#38BDF8', '#FDE047', '#4ADE80'];
          const blended = [...teamColors, ...cur.particleColors];
          const xMin = activeWinner === 'vecna' ? 0.72 : activeWinner === 'demodog' ? 0.64 : 0.1;
          const xMax = activeWinner === 'vecna' ? 0.94 : activeWinner === 'demodog' ? 0.92 : 0.64;
          const color = blended[Math.floor(Math.random() * blended.length)];
          rocketsRef.current.push({
            x: width * rand(xMin, xMax),
            y: groundY - 8,
            vx: rand(-42, 42),
            vy: -rand(440, 620),
            targetY: height * rand(0.14, 0.36),
            color,
            trail: [],
          });
          // Extra festive cracker burst petals/sparks matching the active season + winning team
          if (Math.random() < 0.72) {
            const bx = width * rand(xMin, xMax);
            const by = height * rand(0.24, 0.56);
            const pKind = cur.pongalVariant ? 'petal' : 'spark';
            for (let k = 0; k < 18; k++) {
              const ang = (k / 18) * Math.PI * 2 + rand(-0.1, 0.1);
              const spd = rand(52, 165);
              burstsRef.current.push({
                x: bx,
                y: by,
                vx: Math.cos(ang) * spd,
                vy: Math.sin(ang) * spd,
                r: rand(2.0, 3.6),
                life: 0,
                maxLife: rand(0.95, 1.5),
                color: blended[k % blended.length],
                gravity: 68,
                drag: 0.96,
                kind: pKind,
              });
            }
          }
          rocketTimer = rand(0.48, 1.05);
        }
      }

      // ─── 4. HAWKINS LIGHTING & VOLUMETRIC FLASHLIGHTS ───
      if (!prefersReduced && cur.id === 'hawkins') {
        boltTimer -= dt;
        if (boltTimer <= 0) {
          spawnLightningBolt();
          boltTimer = rand(2.2, cIdx === 2 ? 3.8 : 6.0);
        }
        if (st.boltAlpha > 0.02 && st.boltPts.length > 1) {
          ctx.save();
          ctx.strokeStyle = `rgba(255,110,130,${st.boltAlpha.toFixed(2)})`;
          ctx.shadowColor = '#E71D36';
          ctx.shadowBlur = 18;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          st.boltPts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
          ctx.stroke();
          ctx.restore();
        }
      }

      // ─── 5. MULTI-LAYER PARALLAX MOUNTAINS ───
      const drawRidge = (
        points: Array<[number, number]>,
        fill: string,
        shiftFactor: number
      ) => {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.moveTo(-40, height);
        points.forEach(([px, py]) => {
          ctx.lineTo(px * width - pxShift * shiftFactor, py);
        });
        ctx.lineTo(width + 40, height);
        ctx.closePath();
        ctx.fill();
      };

      drawRidge(
        [
          [0, groundY - 68],
          [0.12, groundY - 165],
          [0.24, groundY - 92],
          [0.39, groundY - 178],
          [0.54, groundY - 84],
          [0.67, groundY - 152],
          [0.78, groundY - 118],
          [0.9, groundY - 188],
          [1.02, groundY - 105],
        ],
        cur.mtnLeftBottom,
        0.5
      );
      drawRidge(
        [
          [0, groundY - 40],
          [0.1, groundY - 106],
          [0.22, groundY - 52],
          [0.33, groundY - 114],
          [0.48, groundY - 48],
          [0.61, groundY - 100],
          [0.74, groundY - 64],
          [0.85, groundY - 128],
          [1.02, groundY - 54],
        ],
        cur.mtnRightBottom,
        1.0
      );

      // ─── 6. ULAVAR THIRUNAAL: ROLLING DISTANCE CART + FULL LIVING PADDY FIELD ───
      if (cur.pongalVariant === 'ulavar') {
        const cx = width * st.cartX;
        const cy = groundY - 14;
        ctx.save();
        ctx.fillStyle = 'rgba(20,40,18,0.68)';
        ctx.fillRect(cx - 18, cy - 10, 34, 8);
        ctx.beginPath();
        ctx.arc(cx - 12, cy, 8, 0, Math.PI * 2);
        ctx.arc(cx + 12, cy, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Living wind-swept golden paddy stalks that bend under your cursor!
        for (const stalk of paddyRef.current) {
          const sx = stalk.x * width;
          const wind = Math.sin(now * 0.0022 + stalk.phase) * 14 + Math.cos(now * 0.0009 + stalk.x * 10) * 6;
          let ptrPush = 0;
          if (ptr.active && Math.abs(ptr.x - sx) < 95 && ptr.y > groundY - 140) {
            ptrPush = ((sx >= ptr.x ? 1 : -1) * (95 - Math.abs(ptr.x - sx)) * 0.45) + ptr.vx * 0.6;
          }
          const targetBend = wind + ptrPush;
          stalk.vel += (targetBend - stalk.bend) * 28 * dt - stalk.vel * 5 * dt;
          stalk.bend += stalk.vel * dt;

          const topX = sx + stalk.bend;
          const topY = groundY - stalk.h + Math.abs(stalk.bend) * 0.14;
          ctx.strokeStyle = '#65A30D';
          ctx.lineWidth = 2.1;
          ctx.beginPath();
          ctx.moveTo(sx, groundY + 4);
          ctx.quadraticCurveTo(sx + stalk.bend * 0.35, groundY - stalk.h * 0.55, topX, topY);
          ctx.stroke();

          // Golden rice panicle ear
          ctx.fillStyle = '#FDE047';
          ctx.beginPath();
          ctx.ellipse(topX + stalk.bend * 0.12, topY + 3, 6.5, 2.8, Math.atan2(stalk.bend, 32), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // ─── 7. GROUND COURTYARD DECK ───
      const deckGrad = ctx.createLinearGradient(0, groundY, 0, height);
      deckGrad.addColorStop(0, cur.groundTop);
      deckGrad.addColorStop(1, 'rgba(6,10,18,0.92)');
      ctx.fillStyle = deckGrad;
      ctx.fillRect(0, groundY, seamX, height - groundY);

      ctx.fillStyle = 'rgba(42,8,20,0.82)';
      ctx.fillRect(seamX, groundY, width - seamX, height - groundY);

      ctx.strokeStyle = cur.groundBevel;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      ctx.lineTo(seamX, groundY);
      ctx.stroke();

      ctx.strokeStyle = '#E71D36';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(seamX, groundY);
      ctx.lineTo(width, groundY);
      ctx.stroke();

      // ─── 8. SELF-DRAWING KOLAM MANDALA (All Pongal Variants) ───
      if (cur.hasPongalPot) {
        const kx = width * 0.49;
        const ky = groundY + 26;
        const kProg = st.kolamProg;
        ctx.save();
        ctx.translate(kx, ky);
        ctx.scale(1, 0.3);
        ctx.strokeStyle = 'rgba(255,251,235,0.78)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 74, 0, Math.PI * 2 * kProg);
        ctx.stroke();

        ctx.strokeStyle = cur.accent;
        ctx.lineWidth = 2.8;
        const petals = 8;
        for (let p = 0; p < petals; p++) {
          const thresh = p / petals;
          if (kProg < thresh) continue;
          const ang = (p / petals) * Math.PI * 2;
          ctx.save();
          ctx.rotate(ang);
          ctx.beginPath();
          ctx.ellipse(38, 0, 26, 12, 0, 0, Math.PI * 2 * Math.min(1, (kProg - thresh) * petals));
          ctx.stroke();
          ctx.restore();
        }
        ctx.fillStyle = '#FDE047';
        ctx.beginPath();
        ctx.arc(0, 0, 10 * kProg, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // ─── 9. SEASONAL HERO LIVING PROPS (Non-Static!) ───
      // SURIYA PONGAL: Live Campfire Hearth + Boiling Terracotta Pot with Swelling Foam!
      if (cur.hasPongalPot) {
        // Sugarcane stalks swaying gently
        const drawCane = (baseX: number, dir: number, hLen: number) => {
          const sw = Math.sin(now * 0.0014 + baseX * 0.01) * 10;
          ctx.save();
          ctx.strokeStyle = '#16A34A';
          ctx.lineWidth = 6;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(baseX, groundY + 4);
          ctx.quadraticCurveTo(baseX + dir * 10 + sw * 0.4, groundY - hLen * 0.55, baseX + dir * 24 + sw, groundY - hLen);
          ctx.stroke();
          // Cane leaves
          ctx.strokeStyle = '#4ADE80';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(baseX + dir * 24 + sw, groundY - hLen);
          ctx.quadraticCurveTo(baseX + dir * 60 + sw * 1.3, groundY - hLen - 14, baseX + dir * 74 + sw * 1.4, groundY - hLen + 14);
          ctx.moveTo(baseX + dir * 24 + sw, groundY - hLen);
          ctx.quadraticCurveTo(baseX - dir * 10 + sw * 1.1, groundY - hLen - 26, baseX - dir * 28 + sw * 1.2, groundY - hLen + 6);
          ctx.stroke();
          ctx.restore();
        };
        drawCane(width * 0.07, 1, 138);
        drawCane(width * 0.115, -1, 122);

        // Campfire hearth + boiling clay pot (strongest on Suriya Pongal, present warmly on all Pongal days)
        const potX = width * 0.37;
        const potY = groundY - 32;
        const boilAmt = Math.min(1, (cur.pongalVariant === 'suriya' ? sc.drama : 0.45) + st.potSurge);

        // Hearth warm light pool
        const firePool = ctx.createRadialGradient(potX, groundY - 6, 4, potX, groundY - 6, 118 + boilAmt * 40);
        firePool.addColorStop(0, `rgba(251,146,60,${(0.32 + Math.sin(now * 0.015) * 0.06).toFixed(3)})`);
        firePool.addColorStop(1, 'rgba(251,146,60,0)');
        ctx.fillStyle = firePool;
        ctx.beginPath();
        ctx.arc(potX, groundY - 6, 118 + boilAmt * 40, 0, Math.PI * 2);
        ctx.fill();

        // Three hearth stones & animated flames
        ctx.fillStyle = '#44403C';
        ctx.fillRect(potX - 24, groundY - 12, 16, 13);
        ctx.fillRect(potX + 8, groundY - 12, 16, 13);
        for (let f = -1; f <= 1; f++) {
          const fh = 18 + Math.sin(now * 0.019 + f * 2.1) * 6 + boilAmt * 10;
          ctx.fillStyle = f === 0 ? '#FEF08A' : '#F97316';
          ctx.beginPath();
          ctx.moveTo(potX + f * 9 - 8, groundY);
          ctx.quadraticCurveTo(potX + f * 9 + Math.sin(now * 0.02 + f) * 4, groundY - fh, potX + f * 9 + 8, groundY);
          ctx.closePath();
          ctx.fill();
        }

        // Terracotta pot with decorative markings
        ctx.save();
        ctx.translate(potX, potY);
        const potShake = boilAmt > 0.65 ? Math.sin(now * 0.04) * boilAmt * 2 : 0;
        ctx.rotate((potShake * Math.PI) / 180);
        ctx.fillStyle = '#B45309';
        ctx.strokeStyle = '#FDE68A';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(0, 0, 27, 22, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Decorative painted bands
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, 24, 0.2, Math.PI - 0.2);
        ctx.stroke();

        // Swelling & overflowing milk-rice foam crest!
        const foamR = 14 + boilAmt * 9;
        ctx.fillStyle = '#FFFBEB';
        ctx.beginPath();
        ctx.ellipse(0, -18, 22 + boilAmt * 5, foamR * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
        if (boilAmt > 0.48) {
          for (let drip = -1; drip <= 1; drip++) {
            const dripLen = ((boilAmt - 0.45) * 48) + Math.sin(now * 0.008 + drip) * 4;
            ctx.beginPath();
            ctx.ellipse(drip * 11, -12 + dripLen * 0.4, 5.5, Math.max(4, dripLen * 0.55), 0, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();

        // Emit live bubbling foam & steam particles
        foamTimer -= dt;
        if (foamTimer <= 0 && !prefersReduced) {
          burstsRef.current.push({
            x: potX + rand(-14, 14),
            y: potY - 22,
            vx: rand(-14, 18),
            vy: -rand(28, 62 + boilAmt * 48),
            r: rand(4, 9),
            life: 0,
            maxLife: rand(1.1, 1.9),
            color: 'rgba(255,251,235,0.62)',
            gravity: -12,
            drag: 0.99,
            kind: 'smoke',
          });
          if (boilAmt > 0.6) {
            burstsRef.current.push({
              x: potX + rand(-18, 18),
              y: potY - 20,
              vx: rand(-48, 48),
              vy: -rand(75, 130),
              r: rand(3.5, 6),
              life: 0,
              maxLife: 1.0,
              color: '#FEF08A',
              gravity: 210,
              drag: 0.99,
              kind: 'foam',
            });
          }
          foamTimer = rand(0.14, 0.34);
        }
      }

      // MAATU PONGAL: Articulated Decorated Sacred Bull with Pendulum Brass Bell!
      if (cur.pongalVariant === 'maatu') {
        const bx = width * 0.25;
        const by = groundY - 62;
        const nod = Math.sin(now * 0.0028) * 3.5 + st.bellAngle * 10;
        const tailSwish = Math.sin(now * 0.0055) * 14;

        ctx.save();
        ctx.translate(bx, by);
        // Legs
        ctx.fillStyle = '#5C2010';
        ctx.fillRect(-34, 24, 9, 38);
        ctx.fillRect(-16, 24, 9, 38);
        ctx.fillRect(14, 24, 9, 38);
        ctx.fillRect(30, 24, 9, 38);
        // Swishing tail
        ctx.strokeStyle = '#7C2D12';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(42, 6);
        ctx.quadraticCurveTo(60, 22, 54 + tailSwish, 42);
        ctx.stroke();
        // Torso & hump
        ctx.fillStyle = '#9A3412';
        ctx.beginPath();
        ctx.ellipse(2, 8, 44, 26, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(-20, -14, 18, 16, -0.2, 0, Math.PI * 2);
        ctx.fill();
        // Embroidered cloth saddle
        ctx.fillStyle = '#F43F5E';
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-12, -14, 38, 28, 8);
        ctx.fill();
        ctx.stroke();
        // Articulated nodding head
        ctx.save();
        ctx.translate(-34, -8);
        ctx.rotate((nod * Math.PI) / 180);
        ctx.fillStyle = '#9A3412';
        ctx.beginPath();
        ctx.ellipse(-10, 4, 18, 14, 0, 0, Math.PI * 2);
        ctx.fill();
        // Painted turmeric + crimson horns
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-14, -6);
        ctx.quadraticCurveTo(-30, -34, -14, -46);
        ctx.stroke();
        ctx.strokeStyle = '#FB923C';
        ctx.beginPath();
        ctx.moveTo(-4, -8);
        ctx.quadraticCurveTo(4, -36, 16, -42);
        ctx.stroke();
        ctx.fillStyle = '#F43F5E';
        ctx.beginPath();
        ctx.arc(-14, -46, 4.5, 0, Math.PI * 2);
        ctx.arc(16, -42, 4.5, 0, Math.PI * 2);
        ctx.fill();
        // Marigold garland
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 5;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(-8, 14);
        ctx.quadraticCurveTo(8, 32, 24, 14);
        ctx.stroke();
        ctx.setLineDash([]);
        // REAL pendulum-swinging brass bell!
        ctx.save();
        ctx.translate(6, 26);
        ctx.rotate(st.bellAngle * 0.25);
        ctx.fillStyle = '#FBBF24';
        ctx.shadowColor = '#FDE047';
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(0, 6, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.restore();
        ctx.restore();
      }

      // THIRUVALLUVAR PONGAL: Brass Kuthuvilakku Oil Lamp + Self-Writing Palm-Leaf Scroll
      if (cur.pongalVariant === 'thiruvalluvar') {
        const lx = width * 0.29;
        const ly = groundY;
        const flameBoost = 1 + st.lampBoost * 0.7 + sc.drama * 0.35;

        // Warm expansive lamp light pool
        const lp = ctx.createRadialGradient(lx, ly - 102, 8, lx, ly - 102, 220 + st.lampBoost * 90);
        lp.addColorStop(0, 'rgba(253,224,71,0.42)');
        lp.addColorStop(0.35, 'rgba(245,158,11,0.16)');
        lp.addColorStop(1, 'rgba(245,158,11,0)');
        ctx.fillStyle = lp;
        ctx.beginPath();
        ctx.arc(lx, ly - 102, 220 + st.lampBoost * 90, 0, Math.PI * 2);
        ctx.fill();

        // Sculpted brass Kuthuvilakku stand
        ctx.fillStyle = '#D97706';
        ctx.beginPath();
        ctx.ellipse(lx, ly - 4, 28, 7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(lx - 5, ly - 86, 10, 82);
        ctx.fillStyle = '#FCD34D';
        ctx.beginPath();
        ctx.ellipse(lx, ly - 86, 28, 8, 0, 0, Math.PI * 2);
        ctx.fill();

        // Multi-wick dancing golden flame
        for (const ox of [-18, 0, 18]) {
          const fw = (ox === 0 ? 11 : 7.5) * flameBoost;
          const fh = (ox === 0 ? 28 : 19) * flameBoost + Math.sin(now * 0.015 + ox) * 4;
          ctx.fillStyle = '#FEF08A';
          ctx.shadowColor = '#F59E0B';
          ctx.shadowBlur = 18;
          ctx.beginPath();
          ctx.moveTo(lx + ox - fw * 0.5, ly - 88);
          ctx.quadraticCurveTo(lx + ox + Math.sin(now * 0.018 + ox) * 3, ly - 88 - fh, lx + ox + fw * 0.5, ly - 88);
          ctx.closePath();
          ctx.fill();
        }
        ctx.shadowBlur = 0;

        // Floating palm-leaf script ribbon gently writing itself in Tamil
        const sx = width * 0.24;
        const sy = height * 0.28 + Math.sin(now * 0.0012) * 5;
        const sw = Math.min(340, width * 0.42);
        ctx.save();
        ctx.fillStyle = 'rgba(254,243,199,0.12)';
        ctx.strokeStyle = 'rgba(252,211,77,0.52)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(sx - sw * 0.5, sy - 26, sw, 52, 8);
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.rect(sx - sw * 0.5, sy - 28, sw * st.verseProg, 58);
        ctx.clip();
        ctx.fillStyle = '#FEF3C7';
        ctx.font = '600 18px "Inter", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('அறம் · பொருள் · இன்பம்', sx, sy - 6);
        ctx.font = '400 12px "JetBrains Mono", monospace';
        ctx.fillStyle = 'rgba(252,211,77,0.85)';
        ctx.fillText('கற்க கசடறக் கற்பவை கற்றபின் நிற்க அதற்குத் தக', sx, sy + 13);
        ctx.restore();
      }

      // KAANUM PONGAL: Coupled Pendulum Hanging Lantern String + Rising Sky Lanterns
      if (cur.pongalVariant === 'kaanum') {
        const stringY = 58;
        ctx.strokeStyle = 'rgba(253,224,71,0.45)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(0, 26);
        ctx.quadraticCurveTo(seamX * 0.5, stringY + 40, seamX, 24);
        ctx.stroke();

        for (let i = 1; i <= 6; i++) {
          const t = i / 7;
          const ax = t * seamX;
          const ay = 26 + Math.sin(t * Math.PI) * 52;
          const swing = Math.sin(now * 0.0017 + i * 0.9) * 0.12;
          const col = ['#FB7185', '#FDE047', '#FB923C'][i % 3];
          ctx.save();
          ctx.translate(ax, ay);
          ctx.rotate(swing);
          ctx.strokeStyle = 'rgba(253,224,71,0.5)';
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(0, 18);
          ctx.stroke();
          ctx.fillStyle = col;
          ctx.shadowColor = col;
          ctx.shadowBlur = 18;
          ctx.beginPath();
          ctx.ellipse(0, 30, 10, 13, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.shadowBlur = 0;

        // Sky lanterns launch strictly during a victory celebration (applies to winning team side!)
        lanternTimer -= dt;
        if (lanternTimer <= 0 && !prefersReduced && winnerRef.current) {
          const lxMin = winnerRef.current === 'characters' ? 0.08 : 0.72;
          const lxMax = winnerRef.current === 'characters' ? 0.65 : 0.94;
          const hues =
            winnerRef.current === 'vecna'
              ? ['#E71D36', '#FB7185', '#FDE047']
              : winnerRef.current === 'demodog'
                ? ['#F59E0B', '#FB923C', '#E71D36']
                : ['#00F0FF', '#FDE047', '#FB923C'];
          lanternsRef.current.push({
            x: width * rand(lxMin, lxMax),
            y: groundY - 24,
            vy: -rand(30, 52),
            size: rand(10, 15),
            phase: rand(0, Math.PI * 2),
            hue: hues[Math.floor(Math.random() * hues.length)],
            life: 0,
            maxLife: rand(9, 13),
          });
          lanternTimer = rand(0.95, 1.85);
        }
      }

      // CHRISTMAS: Glowing Cabin Window + Decorated Pine + Scarf Snowman!
      if (cur.id === 'christmas') {
        const tx = width * 0.16;
        // Warm cabin silhouette far left
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(width * 0.03, groundY - 56, 68, 56);
        ctx.beginPath();
        ctx.moveTo(width * 0.02, groundY - 54);
        ctx.lineTo(width * 0.064, groundY - 88);
        ctx.lineTo(width * 0.11, groundY - 54);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(253,224,71,0.88)';
        ctx.shadowColor = '#FBBF24';
        ctx.shadowBlur = 16;
        ctx.fillRect(width * 0.048, groundY - 38, 16, 16);
        ctx.fillRect(width * 0.074, groundY - 38, 14, 16);
        ctx.shadowBlur = 0;

        // Pine tree
        ctx.fillStyle = '#78350F';
        ctx.fillRect(tx - 6, groundY - 24, 12, 24);
        ctx.fillStyle = '#14532D';
        for (let tier = 0; tier < 3; tier++) {
          const ty = groundY - 24 - tier * 36;
          const tw = 52 - tier * 10;
          ctx.beginPath();
          ctx.moveTo(tx, ty - 48);
          ctx.lineTo(tx - tw, ty);
          ctx.lineTo(tx + tw, ty);
          ctx.closePath();
          ctx.fill();
        }
        // Star + ornaments fade in progressively with drama chapter!
        const ornCount = cIdx === 0 ? 3 : cIdx === 1 ? 6 : 9;
        const ornCoords = [
          [-16, -34], [18, -32], [0, -56], [-22, -62], [20, -68], [-12, -90], [14, -92], [0, -112], [6, -42],
        ];
        for (let i = 0; i < ornCount; i++) {
          const [ox, oy] = ornCoords[i];
          const oc = ['#FB7185', '#7DD3FC', '#FDE047', '#4ADE80'][i % 4];
          ctx.fillStyle = oc;
          ctx.shadowColor = oc;
          ctx.shadowBlur = cIdx === 2 ? 12 : 4;
          ctx.beginPath();
          ctx.arc(tx + ox, groundY + oy, 3.8, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#FDE047';
        ctx.shadowColor = '#FDE047';
        ctx.shadowBlur = 16;
        ctx.beginPath();
        ctx.arc(tx, groundY - 146, 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;

        // Cozy Snowman with fluttering scarf!
        const smx = width * 0.25;
        ctx.fillStyle = '#F0F9FF';
        ctx.beginPath();
        ctx.arc(smx, groundY - 16, 16, 0, Math.PI * 2);
        ctx.arc(smx, groundY - 38, 12, 0, Math.PI * 2);
        ctx.arc(smx, groundY - 56, 8.5, 0, Math.PI * 2);
        ctx.fill();
        // fluttering scarf
        ctx.strokeStyle = '#F43F5E';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(smx - 6, groundY - 48);
        ctx.quadraticCurveTo(smx + 14, groundY - 48 + Math.sin(now * 0.008) * 6, smx + 22, groundY - 40 + Math.cos(now * 0.007) * 5);
        ctx.stroke();
      }

      // ─── 10. HAWKINS VOLUMETRIC FLASHLIGHT BEAMS ───
      if (cur.id === 'hawkins') {
        const beamAngle = Math.sin(now * 0.0014) * 0.22 + (ptr.active ? (ptr.ny * 0.25) : 0);
        for (const bx of [width * 0.22, width * 0.44]) {
          ctx.save();
          ctx.translate(bx, groundY - 34);
          ctx.rotate(-0.18 + beamAngle * (bx < width * 0.35 ? 1 : -0.7));
          const bg = ctx.createLinearGradient(0, 0, 260, 0);
          bg.addColorStop(0, 'rgba(224,242,254,0.38)');
          bg.addColorStop(1, 'rgba(224,242,254,0)');
          ctx.fillStyle = bg;
          ctx.beginPath();
          ctx.moveTo(0, -4);
          ctx.lineTo(260, -56);
          ctx.lineTo(260, 56);
          ctx.lineTo(0, 4);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }

      // ─── 11. CRACKING DIMENSIONAL WALL, MIND FLAYER TITAN & STALKING VECNA ───
      const wd = dramaRef.current?.current ?? null;
      const breach = wd?.breachLevel ?? 0;
      const shakeAmp = wd?.wallShake ?? 0;
      const impFlash = wd?.impactFlash ?? 0;
      const seamShakeX = shakeAmp > 0.01 ? Math.sin(now * 0.065) * shakeAmp * 9 : 0;
      const seamDrawX = seamX + seamShakeX;
      const seamPulse = 0.75 + Math.sin(now * 0.005) * 0.2 + st.flash * 0.6 + breach * 0.5 + impFlash * 0.8;

      // Widening crimson breach tear glow when Demodog / Vecna breaks through
      if (breach > 0.04) {
        const tearCY = groundY - 96;
        const tearRx = 26 + breach * 78 + impFlash * 28;
        const tearRy = 64 + breach * 140;
        const tg = ctx.createRadialGradient(seamDrawX, tearCY, 6, seamDrawX, tearCY, Math.max(tearRx, tearRy));
        tg.addColorStop(0, `rgba(255,214,224,${(0.32 + breach * 0.34).toFixed(2)})`);
        tg.addColorStop(0.28, `rgba(231,29,54,${(0.38 + breach * 0.36).toFixed(2)})`);
        tg.addColorStop(0.68, `rgba(120,10,32,${(0.18 + breach * 0.22).toFixed(2)})`);
        tg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.save();
        ctx.fillStyle = tg;
        ctx.beginPath();
        ctx.ellipse(seamDrawX, tearCY, tearRx, tearRy, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Dark vertical tear aperture opening in the wall
        ctx.save();
        ctx.fillStyle = 'rgba(8,2,8,0.86)';
        ctx.beginPath();
        const halfOpen = 4 + breach * 22;
        ctx.moveTo(seamDrawX, tearCY - tearRy * 0.72);
        ctx.quadraticCurveTo(seamDrawX + halfOpen, tearCY - 12, seamDrawX + halfOpen * 0.75, tearCY + 28);
        ctx.quadraticCurveTo(seamDrawX + 3, tearCY + tearRy * 0.65, seamDrawX, groundY + 4);
        ctx.quadraticCurveTo(seamDrawX - halfOpen * 0.7, tearCY + 22, seamDrawX - halfOpen * 1.15, tearCY - 18);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = `rgba(255,112,138,${(0.5 + breach * 0.45).toFixed(2)})`;
        ctx.lineWidth = 1.8 + impFlash * 2;
        ctx.stroke();
        ctx.restore();
      }

      // Main glowing dimensional seam line (bends and fractures when impacted!)
      const sg = ctx.createLinearGradient(seamDrawX, 0, seamDrawX, height);
      sg.addColorStop(0, 'rgba(0,240,255,0)');
      sg.addColorStop(0.28, `rgba(0,240,255,${Math.min(1, 0.65 * seamPulse).toFixed(2)})`);
      sg.addColorStop(0.5, 'rgba(255,247,237,0.92)');
      sg.addColorStop(0.76, `rgba(231,29,54,${Math.min(1, 0.82 * seamPulse).toFixed(2)})`);
      sg.addColorStop(1, 'rgba(231,29,54,0)');
      ctx.save();
      ctx.strokeStyle = sg;
      ctx.lineWidth = 3 + st.flash * 3 + breach * 3.5;
      ctx.shadowColor = '#E71D36';
      ctx.shadowBlur = 18 + breach * 20;
      ctx.beginPath();
      const segs = 14;
      for (let s = 0; s <= segs; s++) {
        const py = (s / segs) * height;
        const nearTear = Math.max(0, 1 - Math.abs(py - (groundY - 96)) / 190);
        const jag =
          breach > 0.05 && s > 0 && s < segs
            ? Math.sin(s * 3.7 + now * 0.012) * nearTear * (breach * 16 + shakeAmp * 14)
            : 0;
        if (s === 0) ctx.moveTo(seamDrawX + jag, py);
        else ctx.lineTo(seamDrawX + jag, py);
      }
      ctx.stroke();

      // Jagged branching fracture cracks radiating left & right when players sprint/critical/trapped
      if (breach > 0.08) {
        const crackCount = Math.max(2, Math.round(2 + breach * 7));
        for (let c = 0; c < crackCount; c++) {
          const dir = c % 2 === 0 ? -1 : 1;
          const cy = groundY - 40 - ((c * 43) % 190);
          const len = (28 + breach * 95) * (0.65 + (c % 3) * 0.25);
          ctx.strokeStyle =
            c % 3 === 0
              ? `rgba(0,240,255,${(0.32 + breach * 0.45).toFixed(2)})`
              : `rgba(255,68,94,${(0.4 + breach * 0.52).toFixed(2)})`;
          ctx.lineWidth = 1.4 + breach * 1.4;
          ctx.beginPath();
          ctx.moveTo(seamDrawX, cy);
          const p1x = seamDrawX + dir * len * 0.36;
          const p1y = cy + Math.sin(c * 2.1 + now * 0.008) * 14;
          const p2x = seamDrawX + dir * len * 0.72;
          const p2y = p1y + Math.cos(c * 1.9) * 18;
          const p3x = seamDrawX + dir * len;
          const p3y = p2y + (c % 2 === 0 ? -10 : 12);
          ctx.lineTo(p1x, p1y);
          ctx.lineTo(p2x, p2y);
          ctx.lineTo(p3x, p3y);
          ctx.stroke();
          // Fork branch
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.moveTo(p2x, p2y);
          ctx.lineTo(p2x + dir * len * 0.26, p2y + (c % 2 === 0 ? 18 : -18));
          ctx.stroke();
        }
      }
      ctx.restore();

      // ─── 11a. LOOMING MIND FLAYER SPIDER-TITAN (Receives handed-over trapped players!) ───
      const flayerIntensity = Math.max(0.28, wd?.flayer.intensity ?? 0.28);
      const flayerPulse = wd?.flayer.pulse ?? 0;
      const mfX = width * 0.875 + Math.sin(now * 0.0009) * 12;
      const mfY = Math.max(92, Math.min(height * 0.3, groundY - 230)) + Math.sin(now * 0.0014) * 8;
      const mfScale = (0.78 + flayerIntensity * 0.38) * Math.min(1.08, Math.max(0.68, width / 1280));
      ctx.save();
      // Storm halo behind Mind Flayer
      const mfHalo = ctx.createRadialGradient(mfX, mfY, 10, mfX, mfY, 175 * mfScale);
      mfHalo.addColorStop(0, `rgba(231,29,54,${(0.18 + flayerIntensity * 0.28 + flayerPulse * 0.36).toFixed(2)})`);
      mfHalo.addColorStop(0.5, `rgba(76,5,25,${(0.12 + flayerIntensity * 0.16).toFixed(2)})`);
      mfHalo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = mfHalo;
      ctx.beginPath();
      ctx.arc(mfX, mfY, 175 * mfScale, 0, Math.PI * 2);
      ctx.fill();

      // Multi-jointed flexing spider legs descending over the Upside Down
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let side of [-1, 1]) {
        for (let leg = 0; leg < 4; leg++) {
          const flex = Math.sin(now * 0.0018 + leg * 1.1 + side) * (8 + flayerPulse * 10);
          const shoulderX = mfX + side * (16 + leg * 7) * mfScale;
          const shoulderY = mfY + (leg * 6 - 4) * mfScale;
          const kneeX = mfX + side * (72 + leg * 24) * mfScale;
          const kneeY = mfY - (28 - leg * 16) * mfScale + flex;
          const tipX = mfX + side * (112 + leg * 28) * mfScale;
          const tipY = mfY + (78 + leg * 26) * mfScale + Math.cos(now * 0.0015 + leg) * 10;

          ctx.strokeStyle = 'rgba(18,3,10,0.92)';
          ctx.lineWidth = (7 - leg * 0.8) * mfScale;
          ctx.beginPath();
          ctx.moveTo(shoulderX, shoulderY);
          ctx.lineTo(kneeX, kneeY);
          ctx.lineTo(tipX, tipY);
          ctx.stroke();

          // Crimson rim light along spider leg edge
          ctx.strokeStyle = `rgba(231,29,54,${(0.24 + flayerIntensity * 0.25 + flayerPulse * 0.4).toFixed(2)})`;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(shoulderX, shoulderY);
          ctx.lineTo(kneeX, kneeY);
          ctx.lineTo(tipX, tipY);
          ctx.stroke();
        }
      }

      // Towering shadow torso & glowing void heart
      ctx.fillStyle = '#0d0207';
      ctx.beginPath();
      ctx.ellipse(mfX, mfY + 8 * mfScale, 34 * mfScale, 42 * mfScale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(mfX - 24 * mfScale, mfY - 12 * mfScale);
      ctx.quadraticCurveTo(mfX, mfY - 62 * mfScale, mfX + 24 * mfScale, mfY - 12 * mfScale);
      ctx.fill();

      // Core pulsing heart / eyes
      const coreGlow = 0.55 + Math.sin(now * 0.0045) * 0.25 + flayerPulse * 0.45;
      ctx.fillStyle = `rgba(255,80,104,${Math.min(1, coreGlow).toFixed(2)})`;
      ctx.shadowColor = '#E71D36';
      ctx.shadowBlur = 16 + flayerPulse * 20;
      ctx.beginPath();
      ctx.arc(mfX, mfY - 6 * mfScale, (7 + flayerPulse * 5) * mfScale, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      // Live descending tendrils grabbing EVERY soul handed over to / held by the Mind Flayer
      const mfTargets = wd?.flayer.targets ?? [];
      for (let t = 0; t < mfTargets.length; t++) {
        const tgt = mfTargets[t];
        const tx = (tgt.xPct / 100) * width;
        const ty = groundY - 26 - tgt.yPx;
        const sway = Math.sin(now * 0.004 + t * 1.6) * 20;
        const tendrilAlpha = tgt.active ? 0.92 : 0.68;

        ctx.strokeStyle = tgt.active ? 'rgba(255,90,118,0.95)' : `rgba(231,29,54,${tendrilAlpha.toFixed(2)})`;
        ctx.shadowColor = '#E71D36';
        ctx.shadowBlur = tgt.active ? 18 : 10;
        ctx.lineWidth = tgt.active ? 3.2 : 2.1;
        ctx.beginPath();
        ctx.moveTo(mfX + sway * 0.2, mfY + 18 * mfScale);
        ctx.bezierCurveTo(
          mfX + sway,
          (mfY + ty) * 0.45,
          tx - sway * 0.6,
          (mfY + ty) * 0.72,
          tx,
          ty - 12
        );
        ctx.stroke();

        // Dark outer tendril sheath for physical weight
        ctx.shadowBlur = 0;
        ctx.strokeStyle = 'rgba(24,4,12,0.82)';
        ctx.lineWidth = tgt.active ? 1.8 : 1.1;
        ctx.stroke();

        if (tgt.active) {
          // Energy transfer ring when Vecna hands player upward to the Mind Flayer
          const ringG = ctx.createRadialGradient(tx, ty - 6, 4, tx, ty - 6, 48 + flayerPulse * 24);
          ringG.addColorStop(0, 'rgba(255,210,220,0.85)');
          ringG.addColorStop(0.45, 'rgba(231,29,54,0.55)');
          ringG.addColorStop(1, 'rgba(231,29,54,0)');
          ctx.fillStyle = ringG;
          ctx.beginPath();
          ctx.arc(tx, ty - 6, 48 + flayerPulse * 24, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      // ─── 11c. STALKING VECNA SILHOUETTE (Breaches wall, grabs & drags players!) ───
      if (wd?.vecna.active) {
        const vx = (wd.vecna.xPct / 100) * width;
        const vy = groundY - wd.vecna.yPx;
        const vDir = wd.vecna.facing;
        const vHover = Math.sin(now * 0.004) * 3;
        const isGrabbing =
          wd.vecna.mode === 'grab' || wd.vecna.mode === 'drag' || wd.vecna.mode === 'handover';

        // Thick glowing crimson vine-claw locked directly onto grabbed/critical victim
        if (wd.vecna.armTarget) {
          const tx = (wd.vecna.armTarget.xPct / 100) * width;
          const ty = groundY - 22 - wd.vecna.armTarget.yPx;
          const shoulderX = vx + vDir * 12;
          const shoulderY = vy - 78 + vHover;
          ctx.save();
          ctx.strokeStyle = isGrabbing ? 'rgba(255,70,98,0.95)' : 'rgba(231,29,54,0.75)';
          ctx.shadowColor = '#E71D36';
          ctx.shadowBlur = isGrabbing ? 18 : 10;
          ctx.lineWidth = isGrabbing ? 5.2 : 3.2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(shoulderX, shoulderY);
          ctx.quadraticCurveTo(
            (shoulderX + tx) * 0.5,
            Math.min(shoulderY, ty) - (wd.vecna.mode === 'handover' ? 28 : 12) + Math.sin(now * 0.015) * 6,
            tx,
            ty
          );
          ctx.stroke();

          // Dark sinuous inner vine detail
          ctx.shadowBlur = 0;
          ctx.strokeStyle = 'rgba(26,4,12,0.88)';
          ctx.lineWidth = 2.0;
          ctx.stroke();

          // Gripping claw tendrils around the player
          ctx.strokeStyle = '#FF5577';
          ctx.lineWidth = 1.8;
          for (let f = -1; f <= 1; f++) {
            ctx.beginPath();
            ctx.arc(tx, ty, 13 + Math.abs(f) * 2, f * 0.9 - 0.6, f * 0.9 + 0.7);
            ctx.stroke();
          }
          ctx.restore();
        }

        // Ground shadow pool beneath Vecna
        ctx.save();
        ctx.fillStyle = 'rgba(8,1,5,0.68)';
        ctx.beginPath();
        ctx.ellipse(vx, groundY + 2, 26, 7, 0, 0, Math.PI * 2);
        ctx.fill();

        // Sculpted dark humanoid silhouette (head, shoulders, torso, tendrils, legs)
        ctx.translate(vx, vy + vHover);
        ctx.scale(vDir, 1);

        // Trailing shadow cloak vines behind Vecna
        ctx.strokeStyle = 'rgba(24,4,12,0.9)';
        ctx.lineWidth = 3.2;
        for (let k = 0; k < 3; k++) {
          ctx.beginPath();
          ctx.moveTo(-6, -40 - k * 14);
          ctx.quadraticCurveTo(-24 - Math.sin(now * 0.005 + k) * 9, -24 - k * 8, -32 - k * 6, -4 - k * 2);
          ctx.stroke();
        }

        // Legs
        const stride = wd.vecna.mode === 'stalk' || wd.vecna.mode === 'drag' ? Math.sin(now * 0.01) * 9 : 0;
        ctx.strokeStyle = '#18030a';
        ctx.lineWidth = 10;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-6, -44);
        ctx.lineTo(-9 + stride, -2);
        ctx.moveTo(6, -44);
        ctx.lineTo(9 - stride, -2);
        ctx.stroke();

        // Muscular tapered torso
        ctx.fillStyle = '#1f040d';
        ctx.strokeStyle = `rgba(231,29,54,${(0.45 + (isGrabbing ? 0.4 : 0)).toFixed(2)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-18, -86);
        ctx.quadraticCurveTo(0, -96, 18, -86);
        ctx.lineTo(11, -40);
        ctx.lineTo(-11, -40);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Glowing crimson chest vines / ribs
        ctx.strokeStyle = `rgba(255,68,94,${(0.55 + Math.sin(now * 0.01) * 0.25).toFixed(2)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(0, -82);
        ctx.lineTo(0, -48);
        ctx.moveTo(-9, -74);
        ctx.lineTo(9, -70);
        ctx.moveTo(-7, -64);
        ctx.lineTo(7, -60);
        ctx.stroke();

        // Resting trailing arm — or BOTH arms raised triumphantly when Vecna celebrates victory!
        if (wd.vecna.mode === 'celebrate') {
          const pump = Math.sin(now * 0.011) * 9;
          ctx.strokeStyle = '#FF4D6D';
          ctx.shadowColor = '#E71D36';
          ctx.shadowBlur = 14;
          ctx.lineWidth = 6.5;
          ctx.beginPath();
          ctx.moveTo(-14, -80);
          ctx.lineTo(-28, -118 + pump);
          ctx.moveTo(14, -80);
          ctx.lineTo(28, -118 - pump);
          ctx.stroke();
          ctx.shadowBlur = 0;
        } else if (!wd.vecna.armTarget) {
          ctx.strokeStyle = '#290512';
          ctx.lineWidth = 6.5;
          ctx.beginPath();
          ctx.moveTo(14, -80);
          ctx.lineTo(24, -56 + Math.sin(now * 0.006) * 5);
          ctx.stroke();
        }

        // Head & glowing predator eyes
        ctx.fillStyle = '#160208';
        ctx.beginPath();
        ctx.ellipse(2, -104, 11, 13.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(231,29,54,0.65)';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.fillStyle = '#FF4D6D';
        ctx.shadowColor = '#E71D36';
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.ellipse(6.5, -105, 2.2, 1.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(1.5, -105, 1.9, 1.4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;

        // Handover aura halo rising from Vecna's lifted claw
        if (wd.vecna.handoverGlow > 0.05) {
          const hg = ctx.createRadialGradient(12, -88, 2, 12, -88, 42 * wd.vecna.handoverGlow);
          hg.addColorStop(0, 'rgba(255,220,228,0.85)');
          hg.addColorStop(0.5, 'rgba(231,29,54,0.52)');
          hg.addColorStop(1, 'rgba(231,29,54,0)');
          ctx.fillStyle = hg;
          ctx.beginPath();
          ctx.arc(12, -88, 42 * wd.vecna.handoverGlow, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.restore();
      }

      // ─── 11b. LIVE PARTICIPANT STATUS FX (Attached directly to each player!) ───
      const activeVisuals = actorsRef.current?.current;
      if (activeVisuals && activeVisuals.length > 0) {
        for (let i = 0; i < activeVisuals.length; i++) {
          const av = activeVisuals[i];
          const ax = (av.xPct / 100) * width;
          const ay = groundY - 22 - av.yPx;

          if (av.mood === 'trapped_void') {
            // Hanging shadow vine tether from the Upside Down sky + eerie crimson halo
            ctx.save();
            ctx.strokeStyle = 'rgba(231,29,54,0.68)';
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.moveTo(ax + Math.sin(now * 0.002 + i) * 14, Math.max(0, groundY - 220));
            ctx.quadraticCurveTo(
              ax + Math.cos(now * 0.003 + i) * 18,
              (groundY - 220 + ay) * 0.5,
              ax,
              ay - 18
            );
            ctx.stroke();
            // Secondary reaching vine from seam
            ctx.strokeStyle = 'rgba(136,19,55,0.65)';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(seamX, groundY - 90 + (i % 3) * 28);
            ctx.quadraticCurveTo((seamX + ax) * 0.5, ay + 12, ax, ay);
            ctx.stroke();
            ctx.restore();
          } else if (av.mood === 'cursed_critical') {
            // Live crimson curse tether reaching from the glowing seam straight onto the player!
            const pulse = 0.55 + Math.sin(now * 0.011 + i) * 0.35;
            ctx.save();
            ctx.strokeStyle = `rgba(231,29,54,${pulse.toFixed(2)})`;
            ctx.shadowColor = '#E71D36';
            ctx.shadowBlur = 12;
            ctx.lineWidth = 2.0;
            ctx.beginPath();
            ctx.moveTo(seamX, groundY - 72 + Math.sin(now * 0.004 + i) * 14);
            ctx.quadraticCurveTo(
              (seamX + ax) * 0.5,
              ay - 28 + Math.cos(now * 0.009 + i) * 18,
              ax,
              ay
            );
            ctx.stroke();
            // Warning ring beneath feet
            ctx.strokeStyle = `rgba(231,29,54,${(pulse * 0.7).toFixed(2)})`;
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.ellipse(ax, groundY + 2, 22 + Math.sin(now * 0.008 + i) * 5, 5.5, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          } else if (av.mood === 'panic_sprint') {
            // Live speed lines & kicking dust trails behind sprinting player!
            if (!prefersReduced && Math.random() < 0.45) {
              burstsRef.current.push({
                x: ax - av.facing * 12,
                y: groundY - 2,
                vx: -av.facing * rand(28, 72),
                vy: -rand(12, 34),
                r: rand(2.2, 4.4),
                life: 0,
                maxLife: 0.48,
                color: cur.id === 'christmas' ? '#E0F2FE' : 'rgba(253,224,71,0.75)',
                gravity: -8,
                drag: 0.94,
                kind: 'smoke',
              });
            }
            ctx.save();
            ctx.strokeStyle = 'rgba(245,158,11,0.45)';
            ctx.lineWidth = 1.5;
            for (let l = 0; l < 2; l++) {
              const ly = ay - 6 + l * 12;
              ctx.beginPath();
              ctx.moveTo(ax - av.facing * 18, ly);
              ctx.lineTo(ax - av.facing * (34 + (i % 3) * 6), ly);
              ctx.stroke();
            }
            ctx.restore();
          } else if (av.mood === 'alert_sweat') {
            // Subtle pulsing amber tension ring around player
            const wave = (now * 0.001 + i * 0.37) % 1;
            ctx.save();
            ctx.strokeStyle = `rgba(245,158,11,${((1 - wave) * 0.55).toFixed(2)})`;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.ellipse(ax, groundY + 2, 16 + wave * 18, 4.5 + wave * 4, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          } else if (av.mood === 'escaped_joy') {
            // Gentle victorious cyan/gold motes rising from escaped players
            if (!prefersReduced && Math.random() < 0.14) {
              burstsRef.current.push({
                x: ax + rand(-14, 14),
                y: ay - rand(0, 12),
                vx: rand(-10, 10),
                vy: -rand(24, 48),
                r: rand(1.6, 2.8),
                life: 0,
                maxLife: 0.95,
                color: i % 2 === 0 ? '#00F0FF' : '#FDE047',
                gravity: -6,
                drag: 0.98,
                kind: 'spark',
              });
            }
            ctx.save();
            ctx.strokeStyle = 'rgba(0,240,255,0.42)';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.ellipse(ax, groundY + 2, 20, 5, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          } else {
            // calm_focus: subtle steady composed aura ring
            ctx.save();
            ctx.strokeStyle = `${av.accent}44`;
            ctx.lineWidth = 1.3;
            ctx.beginPath();
            ctx.ellipse(ax, groundY + 2, 16, 4.2, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }
        }
      }

      // ─── 12. UPDATE & DRAW ROCKETS, SKY LANTERNS, PARTICLES & BURSTS ───
      const aliveRockets: RocketShell[] = [];
      for (const rk of rocketsRef.current) {
        rk.trail.push({ x: rk.x, y: rk.y });
        if (rk.trail.length > 12) rk.trail.shift();
        rk.x += rk.vx * dt;
        rk.y += rk.vy * dt;
        rk.vy += 180 * dt;

        // Smoke trail
        if (rk.trail.length > 1) {
          ctx.strokeStyle = rk.color;
          ctx.lineWidth = 2;
          ctx.globalAlpha = 0.65;
          ctx.beginPath();
          rk.trail.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(rk.x, rk.y, 2.8, 0, Math.PI * 2);
        ctx.fill();

        if (rk.y <= rk.targetY || rk.vy >= -40) {
          st.flash = Math.min(0.65, st.flash + 0.36);
          const count = 42;
          for (let i = 0; i < count; i++) {
            const ang = (i / count) * Math.PI * 2 + rand(-0.08, 0.08);
            const spd = rand(55, 195);
            burstsRef.current.push({
              x: rk.x,
              y: rk.y,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              r: rand(1.8, 3.2),
              life: 0,
              maxLife: rand(1.1, 1.9),
              color: i % 3 === 0 ? '#FFFFFF' : rk.color,
              gravity: 88,
              drag: 0.96,
              kind: 'spark',
            });
          }
          burstsRef.current.push({
            x: rk.x,
            y: rk.y,
            vx: 0,
            vy: 0,
            r: 10,
            life: 0,
            maxLife: 0.9,
            color: rk.color,
            gravity: 0,
            drag: 1,
            kind: 'ring',
          });
        } else {
          aliveRockets.push(rk);
        }
      }
      rocketsRef.current = aliveRockets;

      const aliveLanterns: SkyLantern[] = [];
      for (const ln of lanternsRef.current) {
        ln.life += dt;
        ln.y += ln.vy * dt;
        ln.x += Math.sin(now * 0.0016 + ln.phase) * 14 * dt;
        if (ln.life >= ln.maxLife || ln.y < -40) continue;
        const fade = Math.min(1, ln.life * 1.5) * Math.max(0, 1 - ln.life / ln.maxLife);
        const lg = ctx.createRadialGradient(ln.x, ln.y, 1, ln.x, ln.y, ln.size * 2.5);
        lg.addColorStop(0, ln.hue);
        lg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = fade * 0.72;
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.arc(ln.x, ln.y, ln.size * 2.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = fade;
        ctx.fillStyle = '#FEF3C7';
        ctx.beginPath();
        ctx.roundRect(ln.x - ln.size * 0.45, ln.y - ln.size * 0.6, ln.size * 0.9, ln.size * 1.15, 3);
        ctx.fill();
        ctx.globalAlpha = 1;
        aliveLanterns.push(ln);
      }
      lanternsRef.current = aliveLanterns;

      // Ambient parallax sky particles
      const windX = ptr.active ? ptr.nx * 28 : 0;
      for (const p of skyParticlesRef.current) {
        if (!prefersReduced) {
          p.phase += dt * 1.4;
          p.x += (p.vx + (cur.particleKind === 'fireflies' ? 0 : windX * p.depth) + Math.sin(p.phase) * 9) * dt;
          p.y += p.vy * dt;
          p.rot += p.vrot * dt;
          if (p.y > height + 14) {
            p.y = -12;
            p.x = Math.random() * width;
          }
          if (p.y < -16) p.y = height + 10;
          if (p.x > width + 14) p.x = -14;
          if (p.x < -14) p.x = width + 14;
        }
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        if (cur.particleKind === 'petals') {
          ctx.beginPath();
          ctx.ellipse(0, 0, p.r * 1.3, p.r * 0.55, 0, 0, Math.PI * 2);
          ctx.fill();
        } else if (cur.particleKind === 'confetti') {
          ctx.fillRect(-p.r, -p.r * 0.45, p.r * 2, p.r * 0.9);
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Transient bursts & shockwave rings
      const aliveBursts: BurstParticle[] = [];
      for (const b of burstsRef.current) {
        b.life += dt;
        if (b.life >= b.maxLife) continue;
        const t = b.life / b.maxLife;
        const alpha = 1 - t;
        if (b.kind === 'ring') {
          ctx.strokeStyle = b.color;
          ctx.lineWidth = 2.2;
          ctx.globalAlpha = alpha * 0.72;
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.r + t * 92, 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 1;
          aliveBursts.push(b);
          continue;
        }
        b.vx *= b.drag;
        b.vy = b.vy * b.drag + b.gravity * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        if (b.kind === 'smoke') b.r += dt * 7;
        ctx.globalAlpha = alpha * (b.kind === 'smoke' ? 0.45 : 0.95);
        ctx.fillStyle = b.color;
        ctx.beginPath();
        if (b.kind === 'petal') {
          ctx.ellipse(b.x, b.y, b.r * 1.25, b.r * 0.6, t * 6, 0, Math.PI * 2);
        } else {
          ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        }
        ctx.fill();
        ctx.globalAlpha = 1;
        aliveBursts.push(b);
      }
      burstsRef.current = aliveBursts;

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      onClick={(e) => {
        stageRef.current?.triggerActionAt(e.clientX, e.clientY);
        onStageClick?.(e.clientX, e.clientY);
      }}
      className="fixed inset-0 z-0 h-full w-full cursor-pointer"
      aria-label="Interactive seasonal stage"
    />
  );
}
