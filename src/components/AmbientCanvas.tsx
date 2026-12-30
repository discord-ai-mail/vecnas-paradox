import { useEffect, useRef, useState } from 'react';
import { SEASON_CONFIGS, isPongalSeason, type SeasonConfig } from '../lib/seasonTheme';

interface AmbientCanvasProps {
  tensionLevel: number; // 0.0 (calm) -> 1.0 (crimson storm)
  intensifyVines?: boolean;
  season?: SeasonConfig;
  burstSeq?: number;
  quietMode?: boolean; // slightly calmer inside participant exam Arena
}

interface Particle {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  alpha: number;
  phase: number;
  rot: number;
  vrot: number;
  color: string;
  layer: 'ambient' | 'fw' | 'pop' | 'spark';
  life: number;
  maxLife: number;
}

interface LightningBolt {
  points: Array<{ x: number; y: number }>;
  alpha: number;
  branch?: Array<{ x: number; y: number }>;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * Math.max(0, Math.min(1, t));
}

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function rgbMix(tension: number): [number, number, number] {
  if (tension <= 0.5) {
    const t = tension * 2;
    return [
      Math.round(lerp(0, 245, t)),
      Math.round(lerp(240, 158, t)),
      Math.round(lerp(255, 11, t)),
    ];
  }
  const t = (tension - 0.5) * 2;
  return [
    Math.round(lerp(245, 231, t)),
    Math.round(lerp(158, 29, t)),
    Math.round(lerp(11, 54, t)),
  ];
}

export function AmbientCanvas({
  tensionLevel,
  intensifyVines = true,
  season = SEASON_CONFIGS.christmas,
  burstSeq = 0,
  quietMode = false,
}: AmbientCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const tensionRef = useRef(tensionLevel);
  const seasonRef = useRef(season);
  const quietRef = useRef(quietMode);
  const particlesRef = useRef<Particle[]>([]);
  const lastBurstRef = useRef(burstSeq);

  tensionRef.current = Math.max(0, Math.min(1, tensionLevel));
  seasonRef.current = season;
  quietRef.current = quietMode;

  const [yearRevealKey, setYearRevealKey] = useState(0);

  // Spawn celebratory bursts when user clicks the seasonal action button
  useEffect(() => {
    if (burstSeq === lastBurstRef.current) return;
    lastBurstRef.current = burstSeq;

    const width = window.innerWidth;
    const height = window.innerHeight;
    const cur = seasonRef.current;

    if (cur.id === 'new_year') {
      // Triple sky-burst cracker volley + confetti poppetti cannons from bottom corners
      for (let b = 0; b < 3; b++) {
        const cx = width * (0.24 + b * 0.26);
        const cy = height * rand(0.16, 0.34);
        for (let i = 0; i < 34; i++) {
          const ang = rand(0, Math.PI * 2);
          const spd = rand(55, 195);
          particlesRef.current.push({
            x: cx,
            y: cy,
            r: rand(2, 3.8),
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            alpha: 1,
            phase: rand(0, Math.PI * 2),
            rot: rand(0, Math.PI * 2),
            vrot: rand(-6, 6),
            color: cur.particleColors[i % cur.particleColors.length],
            layer: 'fw',
            life: 0,
            maxLife: rand(0.95, 1.75),
          });
        }
      }
      // Side poppetti cannons
      for (const side of [0.06, 0.94]) {
        const dir = side < 0.5 ? 1 : -1;
        for (let i = 0; i < 24; i++) {
          particlesRef.current.push({
            x: width * side,
            y: height * 0.88,
            r: rand(3, 5.2),
            vx: dir * rand(120, 320),
            vy: -rand(260, 480),
            alpha: 1,
            phase: rand(0, Math.PI * 2),
            rot: rand(0, Math.PI * 2),
            vrot: rand(-9, 9),
            color: cur.particleColors[i % cur.particleColors.length],
            layer: 'pop',
            life: 0,
            maxLife: rand(1.6, 2.7),
          });
        }
      }
      setYearRevealKey((k) => k + 1);
    } else {
      // Gentle snow flurry / marigold petal shower / firefly shimmer
      const count = 42;
      for (let i = 0; i < count; i++) {
        particlesRef.current.push({
          x: rand(width * 0.08, width * 0.92),
          y: isPongalSeason(cur.id) ? height * rand(0.42, 0.88) : height * rand(0.05, 0.35),
          r: isPongalSeason(cur.id) ? rand(2.8, 5) : rand(2, 4.2),
          vx: rand(-65, 65),
          vy: isPongalSeason(cur.id) ? -rand(75, 180) : rand(45, 130),
          alpha: 0.95,
          phase: rand(0, Math.PI * 2),
          rot: rand(0, Math.PI * 2),
          vrot: rand(-5, 5),
          color: cur.particleColors[i % cur.particleColors.length],
          layer: 'spark',
          life: 0,
          maxLife: rand(1.1, 2.1),
        });
      }
    }
  }, [burstSeq]);

  // Periodic subtle 2027 reveal in New Year mode (outside Arena)
  useEffect(() => {
    if (!season.hasYearReveal || quietMode) {
      return;
    }
    setYearRevealKey((k) => k + 1);
    const id = window.setInterval(() => {
      setYearRevealKey((k) => k + 1);
    }, 12500);
    return () => window.clearInterval(id);
  }, [season.hasYearReveal, quietMode]);

  // Re-seed ambient particles whenever season changes
  useEffect(() => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const baseCount = quietMode
      ? 26
      : season.particleKind === 'snow'
        ? Math.min(88, Math.max(54, Math.floor((width * height) / 18000)))
        : season.particleKind === 'confetti'
          ? 56
          : season.particleKind === 'petals'
            ? 46
            : Math.min(64, Math.max(38, Math.floor((width * height) / 26000)));

    particlesRef.current = Array.from({ length: baseCount }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r:
        season.particleKind === 'snow'
          ? i % 7 === 0
            ? rand(3.2, 5.2) // soft bokeh foreground flake
            : rand(1.1, 2.6)
          : season.particleKind === 'confetti'
            ? rand(2.5, 4.6)
            : season.particleKind === 'petals'
              ? rand(2.6, 4.8)
              : rand(0.9, 2.1),
      vx:
        season.particleKind === 'fireflies'
          ? rand(-10, 10)
          : season.particleKind === 'petals'
            ? rand(-16, 24)
            : rand(-14, 18),
      vy:
        season.particleKind === 'confetti'
          ? rand(24, 58)
          : season.particleKind === 'snow'
            ? rand(18, 48)
            : season.particleKind === 'petals'
              ? rand(16, 36)
              : rand(9, 24),
      alpha:
        season.particleKind === 'snow'
          ? i % 7 === 0
            ? rand(0.18, 0.34)
            : rand(0.32, 0.72)
          : rand(0.28, 0.68),
      phase: Math.random() * Math.PI * 2,
      rot: Math.random() * Math.PI * 2,
      vrot: rand(-2.8, 2.8),
      color: season.particleColors[i % season.particleColors.length],
      layer: 'ambient',
      life: 0,
      maxLife: 999999,
    }));
  }, [season, quietMode]);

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
    let rafId = 0;
    let lastTime = performance.now();
    let lightningCooldown = 5 + Math.random() * 5;
    let fireworkCooldown = 1.6;
    let activeBolt: LightningBolt | null = null;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const spawnLightning = () => {
      const startX = width * (0.12 + Math.random() * 0.76);
      const segments = 7 + Math.floor(Math.random() * 5);
      const points: Array<{ x: number; y: number }> = [{ x: startX, y: 0 }];
      let cx = startX;
      let cy = 0;
      const stepY = (height * (0.42 + Math.random() * 0.34)) / segments;

      for (let i = 1; i <= segments; i++) {
        cx += (Math.random() - 0.5) * 85;
        cy += stepY;
        points.push({ x: cx, y: cy });
      }
      const branchOrigin = points[Math.max(1, Math.floor(points.length * 0.45))];
      const branch = [
        branchOrigin,
        { x: branchOrigin.x + (Math.random() > 0.5 ? 45 : -45), y: branchOrigin.y + stepY * 0.9 },
        { x: branchOrigin.x + (Math.random() > 0.5 ? 80 : -80), y: branchOrigin.y + stepY * 1.9 },
      ];
      activeBolt = { points, branch, alpha: 0.45 + tensionRef.current * 0.45 };
    };

    const spawnSkyCracker = (cur: SeasonConfig) => {
      const cx = width * rand(0.14, 0.86);
      const cy = height * rand(0.12, 0.36);
      const count = 26;
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + rand(-0.08, 0.08);
        const spd = rand(48, 138);
        particlesRef.current.push({
          x: cx,
          y: cy,
          r: rand(1.8, 3.2),
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          alpha: 0.95,
          phase: 0,
          rot: 0,
          vrot: 0,
          color: cur.particleColors[i % cur.particleColors.length],
          layer: 'fw',
          life: 0,
          maxLife: rand(0.95, 1.55),
        });
      }
    };

    resize();
    window.addEventListener('resize', resize);

    const draw = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      const tension = tensionRef.current;
      const cur = seasonRef.current;
      const quiet = quietRef.current;
      const [r, g, b] = rgbMix(tension);

      ctx.clearRect(0, 0, width, height);

      // Subtle atmospheric fog blended with live round tension
      const fogGrad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.14,
        height * 0.05,
        width * 0.5,
        height * 0.65,
        Math.max(width, height) * 0.78
      );
      fogGrad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${0.03 + tension * 0.08})`);
      fogGrad.addColorStop(0.55, `rgba(10, 16, 26, ${0.08 + tension * 0.08})`);
      fogGrad.addColorStop(1, 'rgba(5, 5, 8, 0.28)');
      ctx.fillStyle = fogGrad;
      ctx.fillRect(0, 0, width, height);

      // Crimson tension vignette rising near end of round
      if (tension > 0.28) {
        const edgeAlpha = (tension - 0.28) * 0.26;
        const edgeGrad = ctx.createRadialGradient(
          width * 0.5,
          height * 0.5,
          Math.min(width, height) * 0.3,
          width * 0.5,
          height * 0.5,
          Math.max(width, height) * 0.76
        );
        edgeGrad.addColorStop(0, 'rgba(231, 29, 54, 0)');
        edgeGrad.addColorStop(1, `rgba(231, 29, 54, ${edgeAlpha})`);
        ctx.fillStyle = edgeGrad;
        ctx.fillRect(0, 0, width, height);
      }

      // Autonomous sky-burst crackers in New Year mode
      if (!prefersReduced && cur.hasFireworks && !quiet) {
        fireworkCooldown -= dt;
        if (fireworkCooldown <= 0) {
          spawnSkyCracker(cur);
          fireworkCooldown = rand(1.9, 3.6);
        }
      }

      const speedMult = prefersReduced ? 0.2 : 1 + tension * 0.5;
      const alive: Particle[] = [];

      for (let i = 0; i < particlesRef.current.length; i++) {
        const p = particlesRef.current[i];

        if (p.layer === 'ambient') {
          p.phase += dt * 1.45;
          p.rot += p.vrot * dt;
          p.x += (p.vx + Math.sin(p.phase) * (cur.particleKind === 'snow' ? 14 : 11)) * dt * speedMult;
          p.y += p.vy * dt * speedMult;

          if (p.y > height + 14) {
            p.y = -12;
            p.x = Math.random() * width;
          }
          if (p.x < -14) p.x = width + 14;
          if (p.x > width + 14) p.x = -14;

          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);

          if (cur.particleKind === 'snow') {
            if (p.r > 3.1) {
              // Soft bokeh snow glow
              const sg = ctx.createRadialGradient(0, 0, 0, 0, 0, p.r * 1.6);
              sg.addColorStop(0, 'rgba(240, 249, 255, 0.9)');
              sg.addColorStop(1, 'rgba(186, 230, 253, 0)');
              ctx.globalAlpha = p.alpha;
              ctx.fillStyle = sg;
              ctx.beginPath();
              ctx.arc(0, 0, p.r * 1.6, 0, Math.PI * 2);
              ctx.fill();
            } else {
              ctx.globalAlpha = p.alpha;
              ctx.fillStyle = p.color;
              ctx.beginPath();
              ctx.arc(0, 0, p.r, 0, Math.PI * 2);
              ctx.fill();
            }
          } else if (cur.particleKind === 'confetti') {
            ctx.globalAlpha = p.alpha * 0.9;
            ctx.fillStyle = p.color;
            ctx.fillRect(-p.r, -p.r * 0.42, p.r * 2, p.r * 0.84);
          } else if (cur.particleKind === 'petals') {
            ctx.globalAlpha = p.alpha * 0.85;
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.ellipse(0, 0, p.r * 1.18, p.r * 0.56, 0, 0, Math.PI * 2);
            ctx.fill();
          } else {
            // Fireflies / Hawkins spores
            const pulse = 0.4 + Math.sin(now * 0.0032 + p.phase) * 0.45;
            ctx.globalAlpha = Math.max(0.12, p.alpha * pulse);
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(0, 0, p.r, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
          alive.push(p);
          continue;
        }

        // Transient bursts (fireworks, poppetti cannons, flurry sparks)
        p.life += dt;
        if (p.life >= p.maxLife) continue;
        const fade = 1 - p.life / p.maxLife;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vrot * dt;

        if (p.layer === 'fw') {
          p.vx *= 0.965;
          p.vy = p.vy * 0.965 + 78 * dt;
          ctx.globalAlpha = fade * 0.95;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * (0.45 + fade * 0.65), 0, Math.PI * 2);
          ctx.fill();
        } else if (p.layer === 'pop') {
          p.vx *= 0.985;
          p.vy += 290 * dt;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.globalAlpha = fade;
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.r, -p.r * 0.45, p.r * 2, p.r * 0.9);
          ctx.restore();
        } else {
          p.vy += isPongalSeason(cur.id) ? 140 * dt : 55 * dt;
          ctx.globalAlpha = fade * 0.92;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        alive.push(p);
      }
      particlesRef.current = alive;

      // Distant lightning forks in Hawkins mode or high round tension
      if (!prefersReduced && (cur.id === 'hawkins' || tension > 0.58)) {
        lightningCooldown -= dt * (0.75 + tension * 2);
        if (lightningCooldown <= 0 && !activeBolt) {
          spawnLightning();
          lightningCooldown = Math.max(2.6, 9 - tension * 5.8) + Math.random() * 4;
        }
        if (activeBolt) {
          ctx.save();
          ctx.strokeStyle =
            tension > 0.35
              ? `rgba(231, 29, 54, ${activeBolt.alpha})`
              : `rgba(0, 240, 255, ${activeBolt.alpha * 0.45})`;
          ctx.lineWidth = 1.5 + tension * 1.3;
          ctx.shadowBlur = 16;
          ctx.shadowColor = tension > 0.35 ? '#E71D36' : '#00F0FF';
          ctx.beginPath();
          activeBolt.points.forEach((pt, idx) => {
            if (idx === 0) ctx.moveTo(pt.x, pt.y);
            else ctx.lineTo(pt.x, pt.y);
          });
          ctx.stroke();
          if (activeBolt.branch) {
            ctx.lineWidth = 1;
            ctx.beginPath();
            activeBolt.branch.forEach((pt, idx) => {
              if (idx === 0) ctx.moveTo(pt.x, pt.y);
              else ctx.lineTo(pt.x, pt.y);
            });
            ctx.stroke();
          }
          ctx.restore();
          activeBolt.alpha -= dt * 2.4;
          if (activeBolt.alpha <= 0) activeBolt = null;
        }
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  const vineOpacity = intensifyVines ? Math.max(0, Math.min(0.84, (tensionLevel - 0.36) * 1.3)) : 0;
  const vineScale = 0.85 + Math.min(0.28, tensionLevel * 0.24);
  const stormGlowOpacity = intensifyVines
    ? Math.max(0, Math.min(0.36, (tensionLevel - 0.18) * 0.42))
    : Math.max(0, Math.min(0.14, tensionLevel * 0.18));

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
      {/* Seasonal Atmospheric Top Glow (Winter frost blue / New Year indigo-gold / Pongal golden sunrise) */}
      <div
        className="absolute inset-x-0 top-0 h-[56%] transition-all duration-700"
        style={{ background: season.dashboardGlow }}
      />

      {/* Storm tension crimson glow overlay (when round nears end) */}
      <div
        className="absolute inset-x-0 top-0 h-[55%] transition-opacity duration-700"
        style={{
          opacity: stormGlowOpacity,
          background:
            'radial-gradient(ellipse at 50% 0%, rgba(231,29,54,0.65) 0%, rgba(127,29,29,0.28) 42%, transparent 78%)',
        }}
      />

      {/* Christmas subtle frosted glass inner rim + crystal spiderwebs on corners */}
      {season.hasFrostWeb && !quietMode && (
        <>
          <div
            className="absolute inset-0 opacity-65 transition-opacity duration-700"
            style={{
              boxShadow:
                'inset 0 0 90px rgba(125,211,252,0.16), inset 0 0 24px rgba(186,230,253,0.12)',
            }}
          />
          <svg
            viewBox="0 0 220 140"
            className="absolute left-0 top-0 h-28 w-44 opacity-50"
          >
            <path d="M0 112 L78 46 L168 0 M0 60 L54 24 L106 0 M28 0 L48 56 L12 112" stroke="rgba(224,242,254,0.65)" strokeWidth="1" fill="none" />
            <circle cx="78" cy="46" r="2" fill="#E0F2FE" />
            <circle cx="48" cy="56" r="1.5" fill="#BAE6FD" />
          </svg>
          <svg
            viewBox="0 0 220 140"
            className="absolute right-0 top-0 h-28 w-44 opacity-50"
            style={{ transform: 'scaleX(-1)' }}
          >
            <path d="M0 112 L78 46 L168 0 M0 60 L54 24 L106 0 M28 0 L48 56 L12 112" stroke="rgba(224,242,254,0.65)" strokeWidth="1" fill="none" />
            <circle cx="78" cy="46" r="2" fill="#E0F2FE" />
          </svg>
        </>
      )}

      {/* Draping festive twinkling fairy lights along top edge (Christmas / New Year) */}
      {(season.id === 'christmas' || season.id === 'new_year') && !quietMode && (
        <svg
          viewBox="0 0 1440 44"
          preserveAspectRatio="none"
          className="absolute inset-x-0 top-14 h-11 w-full opacity-75"
        >
          <path
            d="M0,4 Q180,36 360,8 T720,10 T1080,8 T1440,4"
            stroke="rgba(226,232,240,0.22)"
            strokeWidth="1.2"
            fill="none"
          />
          {Array.from({ length: 16 }, (_, i) => {
            const x = 48 + i * 90;
            const y = i % 4 === 1 || i % 4 === 2 ? 22 : 12;
            const color = season.buntingColors[i % season.buntingColors.length];
            return (
              <circle
                key={i}
                cx={x}
                cy={y}
                r="3.2"
                fill={color}
                className="anim-season-bulb"
                style={{
                  animationDelay: `${(i % 5) * 0.35}s`,
                  filter: `drop-shadow(0 0 6px ${color})`,
                }}
              />
            );
          })}
        </svg>
      )}

      {/* Pongal mango-leaf thoranam bunting & subtle sugarcane corner silhouettes */}
      {season.hasThoranam && !quietMode && (
        <>
          <svg
            viewBox="0 0 1440 42"
            preserveAspectRatio="none"
            className="absolute inset-x-0 top-16 h-9 w-full opacity-65"
          >
            <line x1="0" y1="3" x2="1440" y2="3" stroke="#FBBF24" strokeWidth="1.5" strokeOpacity="0.45" />
            {Array.from({ length: 24 }, (_, i) => {
              const x = i * 60 + 18;
              return (
                <g key={i} transform={`translate(${x}, 3)`}>
                  <path
                    d="M0,0 C-7,12 -6,26 0,32 C6,26 7,12 0,0 Z"
                    fill={i % 2 === 0 ? '#16A34A' : '#22C55E'}
                    opacity="0.72"
                  />
                  {i % 3 === 1 && <circle cx="0" cy="4" r="4" fill="#FBBF24" />}
                </g>
              );
            })}
          </svg>
          {/* Left sugarcane silhouette */}
          <svg
            viewBox="0 0 90 190"
            className="anim-season-sway absolute bottom-0 left-0 h-44 w-24 opacity-35"
          >
            <path d="M18,190 Q24,112 34,36" stroke="#22C55E" strokeWidth="5" strokeLinecap="round" fill="none" />
            <path d="M34,36 Q10,28 4,50 M34,36 Q52,16 74,28" stroke="#4ADE80" strokeWidth="3" strokeLinecap="round" fill="none" />
          </svg>
          {/* Right sugarcane silhouette */}
          <svg
            viewBox="0 0 90 190"
            className="anim-season-sway absolute bottom-0 right-0 h-44 w-24 opacity-35"
            style={{ transform: 'scaleX(-1)' }}
          >
            <path d="M18,190 Q24,112 34,36" stroke="#22C55E" strokeWidth="5" strokeLinecap="round" fill="none" />
            <path d="M34,36 Q10,28 4,50 M34,36 Q52,16 74,28" stroke="#4ADE80" strokeWidth="3" strokeLinecap="round" fill="none" />
          </svg>
        </>
      )}

      {/* Main seasonal particle canvas */}
      <canvas ref={canvasRef} className="block h-full w-full" />

      {/* Clean shimmering 2027 sky-burst reveal in New Year mode */}
      {season.hasYearReveal && !quietMode && yearRevealKey > 0 && (
        <div
          key={yearRevealKey}
          className="anim-year-reveal absolute inset-x-0 top-20 flex flex-col items-center"
        >
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.42em] text-[#FDE047]/90">
            Happy New Year
          </span>
          <span
            className="font-display text-5xl font-bold tracking-[0.16em] text-transparent sm:text-6xl"
            style={{
              backgroundImage: 'linear-gradient(120deg, #FEF08A 0%, #FFFFFF 45%, #38BDF8 100%)',
              WebkitBackgroundClip: 'text',
              backgroundClip: 'text',
              filter: 'drop-shadow(0 0 24px rgba(253, 224, 71, 0.45))',
            }}
          >
            {season.revealYear}
          </span>
        </div>
      )}

      {/* Creeping Upside-Down corner vines intensifying with live round tension */}
      {vineOpacity > 0.02 && (
        <>
          <svg
            viewBox="0 0 220 220"
            className={`absolute left-0 top-0 h-44 w-44 md:h-64 md:w-64 transition-opacity duration-500 ${
              tensionLevel > 0.78 ? 'anim-vine-pulse' : ''
            }`}
            style={{
              opacity: vineOpacity,
              transform: `scale(${vineScale})`,
              transformOrigin: 'top left',
            }}
          >
            <path
              d="M-8,-8 C30,18 42,58 76,72 C95,80 112,68 134,82 C152,93 158,118 176,126 M26,-4 C24,42 54,68 48,108 C45,130 62,150 56,178"
              fill="none"
              stroke="#E71D36"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          </svg>
          <svg
            viewBox="0 0 220 220"
            className={`absolute right-0 top-0 h-44 w-44 md:h-64 md:w-64 transition-opacity duration-500 ${
              tensionLevel > 0.78 ? 'anim-vine-pulse' : ''
            }`}
            style={{
              opacity: vineOpacity,
              transform: `scaleX(-1) scale(${vineScale})`,
              transformOrigin: 'top right',
            }}
          >
            <path
              d="M-8,-8 C30,18 42,58 76,72 C95,80 112,68 134,82 C152,93 158,118 176,126"
              fill="none"
              stroke="#E71D36"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </svg>
        </>
      )}
    </div>
  );
}
