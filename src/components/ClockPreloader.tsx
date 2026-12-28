import { useEffect, useState } from 'react';

interface ClockPreloaderProps {
  onComplete: () => void;
}

export function ClockPreloader({ onComplete }: ClockPreloaderProps) {
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      onComplete();
      return;
    }

    const fadeTimer = window.setTimeout(() => setFading(true), 1450);
    const doneTimer = window.setTimeout(() => onComplete(), 1900);

    const onKey = () => onComplete();
    window.addEventListener('keydown', onKey, { once: true });

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
      window.removeEventListener('keydown', onKey);
    };
  }, [onComplete]);

  return (
    <div
      onClick={onComplete}
      role="button"
      tabIndex={0}
      aria-label="Skip intro"
      className={`fixed inset-0 z-50 flex cursor-pointer flex-col items-center justify-center bg-[#050a12] transition-opacity duration-500 ${
        fading ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
      style={{
        boxShadow:
          'inset 0 0 110px rgba(125,211,252,0.16), inset 0 0 28px rgba(186,230,253,0.2)',
      }}
    >
      <div className="flex flex-col items-center gap-6">
        <svg viewBox="0 0 120 140" className="h-32 w-28 drop-shadow-[0_0_24px_rgba(125,211,252,0.2)]" aria-hidden="true">
          <rect
            x="24"
            y="10"
            width="72"
            height="120"
            rx="10"
            fill="#0A101A"
            stroke="#E71D36"
            strokeWidth="1.8"
          />
          <circle cx="60" cy="44" r="22" fill="#050508" stroke="#94A3B8" strokeWidth="1.5" />
          <circle cx="60" cy="44" r="2" fill="#E71D36" />
          <line x1="60" y1="44" x2="60" y2="28" stroke="#F8FAFC" strokeWidth="2" strokeLinecap="round" />
          <line x1="60" y1="44" x2="72" y2="48" stroke="#E71D36" strokeWidth="1.8" strokeLinecap="round" />
          {/* Pendulum */}
          <g className="anim-pendulum">
            <line x1="60" y1="68" x2="60" y2="112" stroke="#94A3B8" strokeWidth="2" />
            <circle cx="60" cy="112" r="8" fill="#E71D36" />
          </g>
        </svg>

        <div className="text-center">
          <p className="font-mono text-xs tracking-[0.28em] text-[#7DD3FC]">
            BUILDATHON
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#F8FAFC]">
            Vecna&apos;s Paradox
          </h1>
          <p className="mt-2 text-xs text-[#94A3B8]">
            Click or press any key to enter
          </p>
        </div>
      </div>
    </div>
  );
}
