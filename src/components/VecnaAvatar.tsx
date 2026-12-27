import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';

export type VecnaMood = 'stalking' | 'grabbing' | 'cursing' | 'enraged' | 'banished';

interface VecnaAvatarProps {
  mood?: VecnaMood;
  size?: number;
  label?: string;
  sublabel?: string;
  showMoodRing?: boolean;
  interactive?: boolean;
  className?: string;
}

const VECNA_MOOD_LABEL: Record<VecnaMood, string> = {
  stalking: 'Stalking',
  grabbing: 'Grabbing',
  cursing: 'Soul Pull',
  enraged: 'Enraged',
  banished: 'Blocked',
};

/**
 * Pure GPU-composited Sculpted 3D Vinyl-Toy Vecna Collectible Miniature (zero WebGL, zero pedestals).
 * Features dynamic multi-axis writhing forked organic tendrils, glossy sculpted gaunt cranium,
 * molded sinew ribcage torso, pulsing crimson core, and enlarged curved monster claw arm.
 */
export function VecnaAvatar({
  mood = 'stalking',
  size = 54,
  label,
  sublabel,
  showMoodRing: _showMoodRing = false,
  interactive = true,
  className = '',
}: VecnaAvatarProps) {
  const figRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const pendingRef = useRef<{ rx: number; ry: number; lx: number; ly: number } | null>(null);
  const [lunging, setLunging] = useState(false);
  const [glaring, setGlaring] = useState(false);

  const scale = size / 108;
  const isIntense = mood === 'grabbing' || mood === 'enraged' || mood === 'cursing' || glaring;

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const animClass =
    mood === 'grabbing' || mood === 'enraged'
      ? 'anim-sweat'
      : mood === 'cursing'
        ? 'anim-glitch'
        : mood === 'banished'
          ? ''
          : 'anim-bob';

  const flushVars = () => {
    rafRef.current = null;
    const el = figRef.current;
    const p = pendingRef.current;
    if (!el || !p) return;
    el.style.setProperty('--rx', `${p.rx.toFixed(1)}deg`);
    el.style.setProperty('--ry', `${p.ry.toFixed(1)}deg`);
    el.style.setProperty('--lx', `${p.lx.toFixed(2)}px`);
    el.style.setProperty('--ly', `${p.ly.toFixed(2)}px`);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!interactive || !figRef.current || mood === 'banished') return;
    const rect = figRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width - 0.5) * 2.2));
    const ny = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height - 0.5) * 2.2));
    pendingRef.current = {
      rx: -ny * 18,
      ry: nx * 24,
      lx: nx * 2.7,
      ly: ny * 2.0,
    };
    if (rafRef.current === null) {
      rafRef.current = window.requestAnimationFrame(flushVars);
    }
  };

  const handlePointerLeave = () => {
    pendingRef.current = { rx: 0, ry: 0, lx: 0, ly: 0 };
    if (rafRef.current === null) {
      rafRef.current = window.requestAnimationFrame(flushVars);
    }
  };

  const handleInteract = () => {
    if (!interactive) return;
    setLunging(false);
    window.requestAnimationFrame(() => {
      setLunging(true);
      setGlaring(true);
      window.setTimeout(() => setGlaring(false), 540);
      window.setTimeout(() => setLunging(false), 480);
    });
  };

  const headMoodTransform = (() => {
    if (mood === 'grabbing') return 'translateZ(24px) rotateX(6deg) scale(1.06)';
    if (mood === 'enraged' || glaring) return 'translateZ(28px) rotateX(-6deg) scale(1.1)';
    if (mood === 'cursing') return 'translateZ(24px) rotateZ(-5deg) scale(1.04)';
    if (mood === 'banished') return 'translateZ(10px) rotateX(14deg) scale(0.92)';
    return 'translateZ(22px)';
  })();

  const leftBrowStyle: CSSProperties = (() => {
    switch (mood) {
      case 'grabbing':
      case 'enraged':
        return { transform: 'translateY(1px) rotate(26deg)' };
      case 'cursing':
        return { transform: 'translateY(-1px) rotate(20deg)' };
      case 'banished':
        return { transform: 'translateY(-2px) rotate(-14deg)', opacity: 0.65 };
      default:
        return { transform: 'translateY(0px) rotate(13deg)' };
    }
  })();

  const rightBrowStyle: CSSProperties = (() => {
    switch (mood) {
      case 'grabbing':
      case 'enraged':
        return { transform: 'translateY(1px) rotate(-26deg)' };
      case 'cursing':
        return { transform: 'translateY(-1px) rotate(-20deg)' };
      case 'banished':
        return { transform: 'translateY(-2px) rotate(14deg)', opacity: 0.65 };
      default:
        return { transform: 'translateY(0px) rotate(-13deg)' };
    }
  })();

  const mouthStyle: CSSProperties = (() => {
    if (mood === 'grabbing' || mood === 'enraged' || glaring) {
      return {
        width: 19,
        height: 9,
        borderRadius: '6px 6px 999px 999px',
        backgroundColor: '#120407',
        borderTop: '2.5px solid #FF1744',
        boxShadow: 'inset 0 -3px 6px rgba(231,29,54,0.55)',
        transform: 'translateX(-50%) translateY(1px)',
      };
    }
    if (mood === 'cursing') {
      return {
        width: 13,
        height: 10,
        borderRadius: '999px',
        backgroundColor: '#120407',
        boxShadow: 'inset 0 0 7px #F59E0B',
        transform: 'translateX(-50%) translateY(1px)',
      };
    }
    if (mood === 'banished') {
      return {
        width: 14,
        height: 5.5,
        borderRadius: '999px 999px 0 0',
        borderTop: '2.4px solid #1C090D',
        backgroundColor: 'transparent',
        transform: 'translateX(-50%) translateY(2px)',
      };
    }
    return {
      width: 15,
      height: 3.5,
      borderRadius: '999px',
      backgroundColor: '#170508',
      transform: 'translateX(-50%) rotate(-5deg) translateY(1px)',
    };
  })();

  const eyeGlowClass =
    mood === 'banished'
      ? 'h-[3.5px] w-[7px] bg-[#64748B]'
      : mood === 'cursing'
        ? 'anim-vecna-eyes h-[7px] w-[7px] bg-[#FDE047] shadow-[0_0_10px_#F59E0B,0_0_16px_#E71D36]'
        : isIntense
          ? 'anim-vecna-eyes h-[7.5px] w-[7.5px] bg-[#FBBF24] shadow-[0_0_10px_#FF1744,0_0_18px_#E71D36]'
          : 'anim-eye-blink h-[6.5px] w-[6.5px] bg-[#FF4D6D] shadow-[0_0_10px_#E71D36]';

  const writheSpeed = isIntense ? '1.35s' : '2.7s';

  return (
    <div className={`inline-flex flex-col items-center gap-0.5 select-none ${className}`}>
      <div
        ref={figRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        onClick={handleInteract}
        role={interactive ? 'img' : undefined}
        aria-label={`Vecna (${VECNA_MOOD_LABEL[mood]})`}
        style={
          {
            width: size,
            height: size,
            perspective: `${Math.max(220, size * 4)}px`,
            '--rx': '0deg',
            '--ry': '0deg',
            '--lx': '0px',
            '--ly': '0px',
          } as CSSProperties
        }
        className={`relative shrink-0 ${animClass} ${lunging ? 'anim-3d-lunge' : ''} ${
          interactive ? 'cursor-pointer' : ''
        }`}
      >
        {/* Sculpted 3D Vinyl-Toy Vecna Stage (scale isolated from keyframes) */}
        <div
          className="stage-3d pointer-events-none absolute left-1/2 top-1/2"
          style={{
            width: 100,
            height: 108,
            transform: `translate(-50%, -50%) scale(${scale})`,
            transformOrigin: 'center center',
            filter: mood === 'banished' ? 'saturate(0.45) brightness(0.8)' : undefined,
          }}
        >
          <div
            className="stage-3d absolute inset-0 transition-transform duration-200 ease-out"
            style={{
              transform: 'rotateX(var(--rx)) rotateY(var(--ry))',
            }}
          >
            <div
              className={`stage-3d absolute inset-0 ${
                mood === 'banished' ? '' : 'anim-3d-touch-sway'
              }`}
            >
          {/* Dynamic Multi-Branched Organic Dorsal Tendrils (writhing independently, Z: 3px-6px) */}
          <div className="pointer-events-none absolute inset-0" style={{ transform: 'translateZ(4px)' }}>
            <svg viewBox="0 0 100 108" className="h-full w-full overflow-visible">
              <defs>
                <linearGradient id="v-org-l" x1="1" y1="1" x2="0" y2="0">
                  <stop offset="0%" stopColor="#2A060C" />
                  <stop offset="50%" stopColor="#7F1D1D" />
                  <stop offset="100%" stopColor={isIntense ? '#FF1744' : '#DC2626'} />
                </linearGradient>
                <linearGradient id="v-org-r" x1="0" y1="1" x2="1" y2="0">
                  <stop offset="0%" stopColor="#2A060C" />
                  <stop offset="50%" stopColor="#7F1D1D" />
                  <stop offset="100%" stopColor={isIntense ? '#FF1744' : '#DC2626'} />
                </linearGradient>
              </defs>

              {/* Left upper coiled organic tendril with forked tip */}
              <g className="anim-tendril-coil-l" style={{ animationDuration: writheSpeed }}>
                <path
                  d="M36,59 C23,54 11,45 7,30 C4,19 14,12 9,4 C15,10 11,19 14,27 C17,36 27,45 38,51 Z"
                  fill="url(#v-org-l)"
                />
                {/* Forked offshoot curl */}
                <path
                  d="M17,40 C8,41 2,34 0,25 C5,32 10,36 19,35 Z"
                  fill="#6B101C"
                />
                <path
                  d="M33,54 C19,43 12,29 11,14"
                  stroke="#FF4D6D"
                  strokeWidth="1.2"
                  strokeLinecap="round"
                  fill="none"
                  opacity="0.75"
                />
              </g>

              {/* Right upper coiled organic tendril with forked tip */}
              <g className="anim-tendril-coil-r" style={{ animationDuration: writheSpeed }}>
                <path
                  d="M64,59 C77,54 89,45 93,30 C96,19 86,12 91,4 C85,10 89,19 86,27 C83,36 73,45 62,51 Z"
                  fill="url(#v-org-r)"
                />
                <path
                  d="M83,40 C92,41 98,34 100,25 C95,32 90,36 81,35 Z"
                  fill="#6B101C"
                />
                <path
                  d="M67,54 C81,43 88,29 89,14"
                  stroke="#FF4D6D"
                  strokeWidth="1.2"
                  strokeLinecap="round"
                  fill="none"
                  opacity="0.75"
                />
              </g>

              {/* Mid-height secondary writhing crown tendrils */}
              <g className="anim-tendril-writhe-a" style={{ animationDuration: writheSpeed }}>
                <path
                  d="M37,49 C26,38 22,22 28,9 C26,21 29,34 40,44 Z"
                  fill="#4C0B16"
                />
                <path
                  d="M32,68 C16,71 5,65 1,53 C7,61 17,64 31,62 Z"
                  fill="#3B0811"
                />
              </g>
              <g className="anim-tendril-writhe-b" style={{ animationDuration: writheSpeed }}>
                <path
                  d="M63,49 C74,38 78,22 72,9 C74,21 71,34 60,44 Z"
                  fill="#4C0B16"
                />
                <path
                  d="M68,68 C84,71 95,65 99,53 C93,61 83,64 69,62 Z"
                  fill="#3B0811"
                />
              </g>
            </svg>
          </div>

          {/* Sculpted Organic Rooted Legs (Z: 10px) */}
          <div
            className={`absolute left-[35px] top-[76px] flex flex-col items-center ${
              isIntense ? 'anim-minion-leg-run-l' : 'anim-minion-dangle'
            }`}
          >
            <svg viewBox="0 0 16 24" className="h-[22px] w-[14px] overflow-visible">
              <path
                d="M8,0 C4,7 3,15 6,21 C8,22 10.5,20 11.5,16 C11.5,10 12.5,5 11.5,0 Z"
                fill="#44181E"
              />
              <path d="M8,2 C7,9 6,15 8,20" stroke="#B91C1C" strokeWidth="1.2" fill="none" />
            </svg>
          </div>
          <div
            className={`absolute right-[35px] top-[76px] flex flex-col items-center ${
              isIntense ? 'anim-minion-leg-run-r' : 'anim-minion-dangle'
            }`}
          >
            <svg viewBox="0 0 16 24" className="h-[22px] w-[14px] overflow-visible">
              <path
                d="M8,0 C12,7 13,15 10,21 C8,22 5.5,20 4.5,16 C4.5,10 3.5,5 4.5,0 Z"
                fill="#44181E"
              />
              <path d="M8,2 C9,9 10,15 8,20" stroke="#B91C1C" strokeWidth="1.2" fill="none" />
            </svg>
          </div>

          {/* Right Lean Vine-Wrapped Arm (Z: 16px) */}
          <div
            className={`absolute left-[17px] top-[55px] flex flex-col items-center ${
              isIntense ? 'anim-minion-cheer-l' : 'anim-minion-arm-idle-l'
            }`}
          >
            <svg viewBox="0 0 18 28" className="h-[24px] w-[15px] overflow-visible">
              <path
                d="M12,2 C6,7 5,14 7,21"
                stroke="#62262E"
                strokeWidth="7"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M11,4 C7,9 6,14 8,19"
                stroke="#DC2626"
                strokeWidth="1.5"
                strokeLinecap="round"
                fill="none"
                opacity="0.7"
              />
              <circle cx="7" cy="22" r="3.6" fill="#77343B" />
            </svg>
          </div>

          {/* Enlarged Sculpted Left Monster Claw Arm */}
          <div
            className={`absolute right-[13px] top-[54px] flex flex-col items-center ${
              isIntense ? 'anim-vecna-claw-3d' : 'anim-minion-arm-idle-r'
            }`}
          >
            <svg viewBox="0 0 22 34" className="h-[29px] w-[19px] overflow-visible">
              <defs>
                <linearGradient id="vc-claw" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#991B2B" />
                  <stop offset="65%" stopColor="#4A1118" />
                  <stop offset="100%" stopColor="#26060A" />
                </linearGradient>
              </defs>
              <path
                d="M6,2 C13,6 15,14 13,22"
                stroke="url(#vc-claw)"
                strokeWidth="8.5"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M8,5 C12,9 14,15 12,20"
                stroke="#FF4D6D"
                strokeWidth="1.5"
                strokeLinecap="round"
                fill="none"
                opacity="0.78"
              />
              <path d="M9,21 Q6,27 4,31" stroke="#E71D36" strokeWidth="2.4" strokeLinecap="round" fill="none" />
              <path d="M12.5,22 Q13,28 12.5,33" stroke="#FF4D6D" strokeWidth="2.6" strokeLinecap="round" fill="none" />
              <path d="M16,20 Q19,25 19,29" stroke="#E71D36" strokeWidth="2.4" strokeLinecap="round" fill="none" />
            </svg>
          </div>

          {/* Sculpted Vinyl Sinew-Ribcage Torso (Z: 14px) */}
          <div
            className="stage-3d absolute left-[28px] top-[52px] h-[29px] w-[44px] overflow-hidden rounded-t-[19px] rounded-b-[13px] border-t border-[#991B1B]/75"
            style={{
              transform: 'translateZ(14px)',
              background:
                'radial-gradient(circle at 36% 24%, rgba(255,140,150,0.28) 0%, transparent 48%), linear-gradient(180deg, #5F2A31 0%, #260B10 72%, #0E0406 100%)',
              boxShadow:
                '0 9px 16px rgba(0,0,0,0.7), inset -4px -5px 8px rgba(0,0,0,0.58), inset 3px 3px 6px rgba(255,140,150,0.22)',
            }}
          >
            <svg viewBox="0 0 44 29" className="h-full w-full">
              <path
                d="M2,7 Q16,13 22,15 T42,10"
                stroke="#991B1B"
                strokeWidth="3.2"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M2,21 Q16,16 24,14 T42,20"
                stroke="#E71D36"
                strokeWidth="2.2"
                strokeLinecap="round"
                fill="none"
                opacity="0.85"
              />
              <path d="M11,2 Q14,15 10,27" stroke="#450A0A" strokeWidth="2.4" fill="none" />
              <path d="M33,2 Q30,15 34,27" stroke="#450A0A" strokeWidth="2.4" fill="none" />
            </svg>
            <span
              className={`absolute left-1/2 top-[11px] h-[7px] w-[7px] -translate-x-1/2 rounded-full ${
                isIntense ? 'anim-vecna-eyes bg-[#FF1744] shadow-[0_0_10px_#E71D36]' : 'bg-[#7F1D1D]'
              }`}
            />
          </div>

          {/* Molded Vinyl Sinew Neck (Z: 13px) */}
          <div
            className="absolute left-[43px] top-[47px] h-[9px] w-[14px] rounded-full"
            style={{
              transform: 'translateZ(13px)',
              background: 'linear-gradient(90deg, #270F13 0%, #582A30 50%, #240C10 100%)',
            }}
          />

          {/* Sculpted Vinyl-Toy Vecna Cranium with Wet Gloss Highlights & Organic Veins */}
          <div
            className="stage-3d absolute left-[24px] top-[10px] h-[46px] w-[52px] border border-[#991B1B]/75 transition-transform duration-200 ease-out"
            style={{
              transform: headMoodTransform,
              borderRadius: '48% 48% 40% 40% / 42% 42% 58% 58%',
              background:
                'radial-gradient(circle at 34% 20%, rgba(255,190,195,0.42) 0%, transparent 40%), radial-gradient(circle at 38% 28%, #9D6368 0%, #5A2C31 50%, #240B10 86%, #120407 100%)',
              boxShadow:
                '0 11px 20px rgba(0,0,0,0.72), inset -5px -6px 10px rgba(0,0,0,0.65), inset 4px 4px 8px rgba(255,160,170,0.28)',
            }}
          >
            {/* Vinyl Dome Specular Highlight */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-[11px] top-[4px] h-[6px] w-[17px] -rotate-12 rounded-full bg-white/20 blur-[1px]"
              style={{ transform: 'translateZ(3px) rotate(-12deg)' }}
            />

            {/* Sculpted Organic Cranial Vine-Veins */}
            <svg
              viewBox="0 0 52 46"
              className="pointer-events-none absolute inset-0 h-full w-full"
              style={{ transform: 'translateZ(4px)' }}
            >
              <path
                d="M10,6 C14,13 13,20 7,26"
                stroke="#B91C1C"
                strokeWidth="2.2"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M42,6 C38,13 39,20 45,26"
                stroke="#B91C1C"
                strokeWidth="2.2"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M26,2 Q25,9 26,15"
                stroke="#2E070D"
                strokeWidth="2.4"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M5,26 Q11,30 14,34"
                stroke="#FF3358"
                strokeWidth="1.6"
                strokeLinecap="round"
                fill="none"
                opacity="0.7"
              />
              <path
                d="M47,26 Q41,30 38,34"
                stroke="#FF3358"
                strokeWidth="1.6"
                strokeLinecap="round"
                fill="none"
                opacity="0.7"
              />
            </svg>

            {/* Expressive Brows */}
            <span
              className="absolute left-[8px] top-[11px] h-[3px] w-[12px] rounded-full bg-[#190509] transition-transform duration-200"
              style={{ ...leftBrowStyle, transform: `${leftBrowStyle.transform ?? ''} translateZ(6px)` }}
            />
            <span
              className="absolute right-[8px] top-[11px] h-[3px] w-[12px] rounded-full bg-[#190509] transition-transform duration-200"
              style={{ ...rightBrowStyle, transform: `${rightBrowStyle.transform ?? ''} translateZ(6px)` }}
            />

            {/* Sunken Eye Sockets + Burning Tracking Pupils */}
            <div
              className="absolute left-[7px] top-[15px] flex h-[12px] w-[14px] items-center justify-center rounded-full bg-[#090204] shadow-[inset_0_2px_4px_rgba(0,0,0,0.95)]"
              style={{ transform: 'translateZ(7px)' }}
            >
              <span
                className={`rounded-full ${eyeGlowClass}`}
                style={{
                  transform: 'translate(var(--lx), var(--ly))',
                  transition: 'transform 70ms linear',
                }}
              />
            </div>
            <div
              className="absolute right-[7px] top-[15px] flex h-[12px] w-[14px] items-center justify-center rounded-full bg-[#090204] shadow-[inset_0_2px_4px_rgba(0,0,0,0.95)]"
              style={{ transform: 'translateZ(7px)' }}
            >
              <span
                className={`rounded-full ${eyeGlowClass}`}
                style={{
                  transform: 'translate(var(--lx), var(--ly))',
                  transition: 'transform 70ms linear',
                }}
              />
            </div>

            {/* Scarred Nostril Slits */}
            <div
              className="absolute left-1/2 top-[27px] flex -translate-x-1/2 gap-[3px]"
              style={{ transform: 'translateX(-50%) translateZ(8px)' }}
            >
              <span className="h-[5px] w-[2px] rounded-full bg-[#170508]" />
              <span className="h-[5px] w-[2px] rounded-full bg-[#170508]" />
            </div>

            {/* Dynamic Snarl Mouth */}
            <span
              className="absolute bottom-[5px] left-1/2 transition-all duration-200"
              style={{ ...mouthStyle, transform: `${mouthStyle.transform ?? ''} translateZ(6px)` }}
            />
          </div>

          {/* Floating Crimson Ember Sparks (Z: 34px) */}
          {isIntense && (
            <div className="pointer-events-none absolute inset-0" style={{ transform: 'translateZ(34px)' }}>
              <span className="anim-face-sparkle absolute left-[10px] top-[12px] h-[4.5px] w-[4.5px] rounded-full bg-[#FBBF24] shadow-[0_0_8px_#E71D36]" />
              <span
                className="anim-face-sparkle absolute right-[10px] top-[18px] h-[4px] w-[4px] rounded-full bg-[#FF1744] shadow-[0_0_8px_#E71D36]"
                style={{ animationDelay: '0.45s' }}
              />
            </div>
          )}
            </div>
          </div>
        </div>
      </div>

      {label && (
        <span className="mt-0.5 max-w-[96px] truncate text-center text-[11px] font-medium text-[#FCA5A5]">
          {label}
        </span>
      )}
      {sublabel && <span className="text-[10px] text-[#94A3B8]">{sublabel}</span>}
    </div>
  );
}
