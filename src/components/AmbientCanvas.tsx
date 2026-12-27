import { useEffect, useRef } from 'react';

interface AmbientCanvasProps {
  tensionLevel: number; // 0.0 (calm #00F0FF) -> 1.0 (crimson storm #E71D36)
  intensifyVines?: boolean;
}

interface Spore {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  alpha: number;
  phase: number;
  hueMix: number;
}

interface LightningBolt {
  points: Array<{ x: number; y: number }>;
  alpha: number;
  branch?: Array<{ x: number; y: number }>;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * Math.max(0, Math.min(1, t));
}

function rgbMix(tension: number): [number, number, number] {
  // 0.0 -> #00F0FF (0, 240, 255)
  // 0.5 -> #F59E0B (245, 158, 11)
  // 1.0 -> #E71D36 (231, 29, 54)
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

export function AmbientCanvas({ tensionLevel, intensifyVines = true }: AmbientCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const tensionRef = useRef(tensionLevel);
  tensionRef.current = Math.max(0, Math.min(1, tensionLevel));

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
    let lightningCooldown = 4.5 + Math.random() * 5;
    let activeBolt: LightningBolt | null = null;

    const sporeCount = prefersReduced ? 28 : Math.min(72, Math.max(42, Math.floor((width * height) / 24000)));
    const spores: Spore[] = Array.from({ length: sporeCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 0.9 + Math.random() * 2.1,
      vx: -10 + Math.random() * 20,
      vy: 10 + Math.random() * 22,
      alpha: 0.14 + Math.random() * 0.45,
      phase: Math.random() * Math.PI * 2,
      hueMix: Math.random(),
    }));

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
      const stepY = (height * (0.45 + Math.random() * 0.35)) / segments;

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

    resize();
    window.addEventListener('resize', resize);

    const draw = (now: number) => {
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(rawDt, 0.05);
      const tension = tensionRef.current;
      const [r, g, b] = rgbMix(tension);

      ctx.clearRect(0, 0, width, height);

      // Subtle atmospheric bottom/corner fog
      const fogGrad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.15,
        height * 0.05,
        width * 0.5,
        height * 0.65,
        Math.max(width, height) * 0.78
      );
      fogGrad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${0.04 + tension * 0.08})`);
      fogGrad.addColorStop(0.55, `rgba(10, 16, 26, ${0.1 + tension * 0.08})`);
      fogGrad.addColorStop(1, 'rgba(5, 5, 8, 0.32)');
      ctx.fillStyle = fogGrad;
      ctx.fillRect(0, 0, width, height);

      // Crimson vignette edges rising with tension
      if (tension > 0.25) {
        const edgeAlpha = (tension - 0.25) * 0.28;
        const edgeGrad = ctx.createRadialGradient(
          width * 0.5,
          height * 0.5,
          Math.min(width, height) * 0.28,
          width * 0.5,
          height * 0.5,
          Math.max(width, height) * 0.75
        );
        edgeGrad.addColorStop(0, 'rgba(231, 29, 54, 0)');
        edgeGrad.addColorStop(1, `rgba(231, 29, 54, ${edgeAlpha})`);
        ctx.fillStyle = edgeGrad;
        ctx.fillRect(0, 0, width, height);
      }

      // Drifting Upside-Down spores
      const speedMult = prefersReduced ? 0.25 : 1 + tension * 1.4;
      for (let i = 0; i < spores.length; i++) {
        const s = spores[i];
        s.phase += dt * 1.6;
        s.x += (s.vx + Math.sin(s.phase) * 12) * dt * speedMult;
        s.y += s.vy * dt * speedMult;

        if (s.y > height + 10) {
          s.y = -10;
          s.x = Math.random() * width;
        }
        if (s.x < -10) s.x = width + 10;
        if (s.x > width + 10) s.x = -10;

        // Mix between ambient ash white-cyan and active tension accent
        const sr = Math.round(lerp(180, r, s.hueMix * (0.4 + tension * 0.6)));
        const sg = Math.round(lerp(220, g, s.hueMix * (0.4 + tension * 0.6)));
        const sb = Math.round(lerp(245, b, s.hueMix * (0.4 + tension * 0.6)));

        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${sr}, ${sg}, ${sb}, ${s.alpha * (0.75 + tension * 0.4)})`;
        ctx.fill();
      }

      // Distant crimson lightning forks (more frequent at high tension)
      if (!prefersReduced) {
        lightningCooldown -= dt * (0.8 + tension * 2.1);
        if (lightningCooldown <= 0 && !activeBolt) {
          spawnLightning();
          lightningCooldown = Math.max(2.2, 8.5 - tension * 5.8) + Math.random() * 4;
        }

        if (activeBolt) {
          ctx.save();
          ctx.strokeStyle =
            tension > 0.35
              ? `rgba(231, 29, 54, ${activeBolt.alpha})`
              : `rgba(0, 240, 255, ${activeBolt.alpha * 0.55})`;
          ctx.lineWidth = 1.6 + tension * 1.4;
          ctx.shadowBlur = 18;
          ctx.shadowColor = tension > 0.35 ? '#E71D36' : '#00F0FF';

          ctx.beginPath();
          activeBolt.points.forEach((p, idx) => {
            if (idx === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          });
          ctx.stroke();

          if (activeBolt.branch) {
            ctx.lineWidth = 1;
            ctx.beginPath();
            activeBolt.branch.forEach((p, idx) => {
              if (idx === 0) ctx.moveTo(p.x, p.y);
              else ctx.lineTo(p.x, p.y);
            });
            ctx.stroke();
          }

          ctx.fillStyle =
            tension > 0.35
              ? `rgba(231, 29, 54, ${activeBolt.alpha * 0.08})`
              : `rgba(0, 240, 255, ${activeBolt.alpha * 0.04})`;
          ctx.fillRect(0, 0, width, height);
          ctx.restore();

          activeBolt.alpha -= dt * 2.4;
          if (activeBolt.alpha <= 0) {
            activeBolt = null;
          }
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

  const vineOpacity = intensifyVines ? Math.max(0, Math.min(0.88, (tensionLevel - 0.32) * 1.35)) : 0;
  const vineScale = 0.85 + Math.min(0.3, tensionLevel * 0.25);
  const stormGlowOpacity = intensifyVines
    ? Math.max(0, Math.min(0.38, (tensionLevel - 0.15) * 0.45))
    : Math.max(0, Math.min(0.16, tensionLevel * 0.2));

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
      {/* Pure CSS storm horizon glow rising as timer tension climbs (zero images) */}
      <div
        className="absolute inset-x-0 top-0 h-[55%] transition-opacity duration-700"
        style={{
          opacity: stormGlowOpacity,
          background:
            'radial-gradient(ellipse at 50% 0%, rgba(231,29,54,0.65) 0%, rgba(127,29,29,0.28) 42%, transparent 78%)',
        }}
      />
      <canvas ref={canvasRef} className="block h-full w-full" />

      {/* Creeping Upside-Down corner vines intensifying with timer tension */}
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
              d="M-8,-8 C30,18 42,58 76,72 C95,80 112,68 134,82 C152,93 158,118 176,126 M26,-4 C24,42 54,68 48,108 C45,130 62,150 56,178 M-4,44 C36,56 54,96 92,110 C114,118 128,142 142,162 M68,66 C80,38 112,30 140,18"
              fill="none"
              stroke="#E71D36"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <path
              d="M-6,12 C18,34 32,76 22,120 M42,14 C56,42 86,52 110,44"
              fill="none"
              stroke="#2D0912"
              strokeWidth="4.5"
              strokeLinecap="round"
              opacity="0.7"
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
              d="M-8,-8 C30,18 42,58 76,72 C95,80 112,68 134,82 C152,93 158,118 176,126 M26,-4 C24,42 54,68 48,108 C45,130 62,150 56,178"
              fill="none"
              stroke="#E71D36"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </svg>
          <svg
            viewBox="0 0 220 220"
            className="absolute bottom-0 left-0 h-40 w-40 md:h-56 md:w-56 transition-opacity duration-500"
            style={{
              opacity: vineOpacity * 0.85,
              transform: `scaleY(-1) scale(${vineScale})`,
              transformOrigin: 'bottom left',
            }}
          >
            <path
              d="M-8,-8 C28,22 48,54 88,68 C118,78 140,104 166,118 M20,-6 C28,38 14,76 34,118"
              fill="none"
              stroke="#E71D36"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
          <svg
            viewBox="0 0 220 220"
            className="absolute bottom-0 right-0 h-40 w-40 md:h-56 md:w-56 transition-opacity duration-500"
            style={{
              opacity: vineOpacity * 0.85,
              transform: `scale(-1, -1) scale(${vineScale})`,
              transformOrigin: 'bottom right',
            }}
          >
            <path
              d="M-8,-8 C28,22 48,54 88,68 C118,78 140,104 166,118"
              fill="none"
              stroke="#E71D36"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </>
      )}
    </div>
  );
}
