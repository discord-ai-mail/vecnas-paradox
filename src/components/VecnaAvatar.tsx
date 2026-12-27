import { useRef, useState, type CSSProperties, type PointerEvent } from 'react';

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

const VECNA_MOOD_RING: Record<VecnaMood, string> = {
  stalking: '#991B1B',
  grabbing: '#E71D36',
  cursing: '#F59E0B',
  enraged: '#E71D36',
  banished: '#475569',
};

const VECNA_MOOD_LABEL: Record<VecnaMood, string> = {
  stalking: 'Stalking',
  grabbing: 'Grabbing',
  cursing: 'Soul Pull',
  enraged: 'Enraged',
  banished: 'Blocked',
};

/**
 * Pure GPU-composited circular dynamic Vecna character matching the exact
 * style and interactivity of CharacterAvatar (Max, Lucas, Eddie, Steve, etc.).
 * Features cursor-tracking glowing eyes, dynamic brows, scar mouth morphs,
 * vine-wrapped shoulders, organic skull ridges, and tap lunge/glare reaction.
 */
export function VecnaAvatar({
  mood = 'stalking',
  size = 64,
  label,
  sublabel,
  showMoodRing = true,
  interactive = true,
  className = '',
}: VecnaAvatarProps) {
  const faceRef = useRef<HTMLDivElement>(null);
  const [popping, setPopping] = useState(false);
  const [glaring, setGlaring] = useState(false);

  const scale = size / 100;
  const ringColor = VECNA_MOOD_RING[mood];
  const isIntense = mood === 'grabbing' || mood === 'enraged' || mood === 'cursing' || glaring;

  const animClass =
    mood === 'grabbing' || mood === 'enraged'
      ? 'anim-sweat'
      : mood === 'cursing'
        ? 'anim-glitch'
        : 'anim-bob';

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!interactive || !faceRef.current || mood === 'banished') return;
    const rect = faceRef.current.getBoundingClientRect();
    const dx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width - 0.5) * 2.2));
    const dy = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height - 0.5) * 2.2));
    faceRef.current.style.setProperty('--lx', `${(dx * 2.6).toFixed(2)}px`);
    faceRef.current.style.setProperty('--ly', `${(dy * 1.9).toFixed(2)}px`);
  };

  const handlePointerLeave = () => {
    if (!faceRef.current) return;
    faceRef.current.style.setProperty('--lx', '0px');
    faceRef.current.style.setProperty('--ly', '0px');
  };

  const handleInteract = () => {
    if (!interactive) return;
    setPopping(false);
    window.requestAnimationFrame(() => {
      setPopping(true);
      setGlaring(true);
      window.setTimeout(() => setGlaring(false), 520);
      window.setTimeout(() => setPopping(false), 420);
    });
  };

  // Dynamic brows per mood
  const leftBrowStyle: CSSProperties = (() => {
    switch (mood) {
      case 'grabbing':
      case 'enraged':
        return { transform: 'translateY(1px) rotate(24deg)' };
      case 'cursing':
        return { transform: 'translateY(-1px) rotate(18deg)' };
      case 'banished':
        return { transform: 'translateY(-2px) rotate(-14deg)', opacity: 0.7 };
      default:
        return { transform: 'translateY(0px) rotate(12deg)' };
    }
  })();

  const rightBrowStyle: CSSProperties = (() => {
    switch (mood) {
      case 'grabbing':
      case 'enraged':
        return { transform: 'translateY(1px) rotate(-24deg)' };
      case 'cursing':
        return { transform: 'translateY(-1px) rotate(-18deg)' };
      case 'banished':
        return { transform: 'translateY(-2px) rotate(14deg)', opacity: 0.7 };
      default:
        return { transform: 'translateY(0px) rotate(-12deg)' };
    }
  })();

  // Dynamic mouth morph per mood
  const mouthStyle: CSSProperties = (() => {
    if (mood === 'grabbing' || mood === 'enraged' || glaring) {
      return {
        width: 20,
        height: 10,
        borderRadius: '6px 6px 999px 999px',
        backgroundColor: '#120407',
        borderTop: '2px solid #E71D36',
        transform: 'translateX(-50%) translateY(1px)',
      };
    }
    if (mood === 'cursing') {
      return {
        width: 15,
        height: 11,
        borderRadius: '999px',
        backgroundColor: '#120407',
        boxShadow: 'inset 0 0 6px #F59E0B',
        transform: 'translateX(-50%) translateY(1px)',
      };
    }
    if (mood === 'banished') {
      return {
        width: 16,
        height: 6,
        borderRadius: '999px 999px 0 0',
        borderTop: '2.4px solid #1C090D',
        backgroundColor: 'transparent',
        transform: 'translateX(-50%) translateY(2px)',
      };
    }
    // stalking (subtle menacing smirk)
    return {
      width: 16,
      height: 3.5,
      borderRadius: '999px',
      backgroundColor: '#170508',
      transform: 'translateX(-50%) rotate(-4deg) translateY(1px)',
    };
  })();

  return (
    <div className={`inline-flex flex-col items-center select-none ${className}`}>
      <div
        ref={faceRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        onClick={handleInteract}
        role={interactive ? 'img' : undefined}
        aria-label={`Vecna (${VECNA_MOOD_LABEL[mood]})`}
        style={
          {
            width: size,
            height: size,
            '--lx': '0px',
            '--ly': '0px',
          } as CSSProperties
        }
        className={`relative rounded-full ${animClass} ${
          popping ? 'anim-face-pop' : ''
        } ${interactive ? 'cursor-pointer' : ''}`}
      >
        {/* Scaled 100x100 circular portrait canvas matching CharacterAvatar */}
        <div
          className="absolute left-0 top-0 overflow-hidden rounded-full border-2"
          style={{
            width: 100,
            height: 100,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            borderColor: showMoodRing ? ringColor : 'rgba(231,29,54,0.35)',
            background: isIntense
              ? 'radial-gradient(circle at 50% 40%, #3F0A14 0%, #1C070B 65%, #090305 100%)'
              : 'radial-gradient(circle at 50% 40%, #241016 0%, #12080B 72%, #060304 100%)',
            boxShadow: isIntense
              ? '0 0 18px rgba(231,29,54,0.65)'
              : '0 0 10px rgba(153,27,27,0.45)',
          }}
        >
          {/* Back tendril crown (z-0) */}
          <span className="absolute left-[14px] top-[20px] z-0 h-[34px] w-[5px] -rotate-26 rounded-full bg-gradient-to-t from-[#7F1D1D] to-[#E71D36]" />
          <span className="absolute right-[14px] top-[20px] z-0 h-[34px] w-[5px] rotate-26 rounded-full bg-gradient-to-t from-[#7F1D1D] to-[#E71D36]" />
          <span className="absolute left-[26px] top-[10px] z-0 h-[26px] w-[4px] -rotate-12 rounded-full bg-[#991B1B]" />
          <span className="absolute right-[26px] top-[10px] z-0 h-[26px] w-[4px] rotate-12 rounded-full bg-[#991B1B]" />

          {/* Vine-wrapped Shoulders (z-[5]) */}
          <div
            className="absolute bottom-[-2px] left-1/2 z-[5] h-[28px] w-[72px] -translate-x-1/2 rounded-t-[36px] border-t-2 border-[#7F1D1D]"
            style={{
              background: 'linear-gradient(180deg, #4A2328 0%, #210B10 65%, #0D0406 100%)',
            }}
          >
            {/* Shoulder crisscrossing veins */}
            <span className="absolute left-[14px] top-[8px] h-[2.5px] w-[44px] rotate-10 rounded-full bg-[#E71D36]/75" />
            <span className="absolute left-[12px] top-[16px] h-[2px] w-[48px] -rotate-8 rounded-full bg-[#991B1B]/80" />
          </div>

          {/* Neck (z-[6]) */}
          <div
            className="absolute left-[41px] top-[64px] z-[6] h-[16px] w-[18px] rounded-[5px]"
            style={{ backgroundColor: '#3B1B20' }}
          />

          {/* Sculpted Vecna Head (z-10) */}
          <div
            className="absolute left-[26px] top-[20px] z-10 h-[52px] w-[48px] rounded-[24px] border border-[#7F1D1D]/70 shadow-inner"
            style={{
              background:
                'radial-gradient(circle at 50% 34%, #7A4C50 0%, #4A2529 58%, #210C10 100%)',
            }}
          >
            {/* Organic raised skull vine ridges */}
            <span className="absolute left-[6px] top-[8px] h-[22px] w-[2px] rotate-12 rounded-full bg-[#991B1B]/80" />
            <span className="absolute right-[6px] top-[8px] h-[22px] w-[2px] -rotate-12 rounded-full bg-[#991B1B]/80" />
            <span className="absolute left-1/2 top-[2px] h-[14px] w-[2px] -translate-x-1/2 rounded-full bg-[#2A0B10]" />
            <span className="absolute left-[4px] top-[26px] h-[2px] w-[9px] rotate-20 rounded-full bg-[#E71D36]/55" />
            <span className="absolute right-[4px] top-[26px] h-[2px] w-[9px] -rotate-20 rounded-full bg-[#E71D36]/55" />

            {/* Expressive Eyebrows */}
            <span
              className="absolute left-[7px] top-[15px] h-[3.2px] w-[12px] rounded-full bg-[#190509] transition-transform duration-200"
              style={leftBrowStyle}
            />
            <span
              className="absolute right-[7px] top-[15px] h-[3.2px] w-[12px] rounded-full bg-[#190509] transition-transform duration-200"
              style={rightBrowStyle}
            />

            {/* Sunken Dark Eye Sockets with Glowing Cursor-Tracking Pupils */}
            <div className="absolute left-[7px] top-[20px] flex h-[10px] w-[12px] items-center justify-center rounded-full bg-[#090204]">
              <span
                className={`rounded-full transition-transform duration-100 ${
                  mood === 'banished'
                    ? 'h-[3px] w-[6px] bg-[#64748B]'
                    : isIntense
                      ? 'anim-vecna-eyes h-[6.5px] w-[6.5px] bg-[#F59E0B] shadow-[0_0_8px_#E71D36]'
                      : 'anim-eye-blink h-[5.5px] w-[5.5px] bg-[#38BDF8] shadow-[0_0_8px_#00F0FF]'
                }`}
                style={{ transform: 'translate(var(--lx), var(--ly))' }}
              />
            </div>
            <div className="absolute right-[7px] top-[20px] flex h-[10px] w-[12px] items-center justify-center rounded-full bg-[#090204]">
              <span
                className={`rounded-full transition-transform duration-100 ${
                  mood === 'banished'
                    ? 'h-[3px] w-[6px] bg-[#64748B]'
                    : isIntense
                      ? 'anim-vecna-eyes h-[6.5px] w-[6.5px] bg-[#F59E0B] shadow-[0_0_8px_#E71D36]'
                      : 'anim-eye-blink h-[5.5px] w-[5.5px] bg-[#38BDF8] shadow-[0_0_8px_#00F0FF]'
                }`}
                style={{ transform: 'translate(var(--lx), var(--ly))' }}
              />
            </div>

            {/* Scarred Nose Bridge */}
            <div className="absolute left-1/2 top-[30px] flex -translate-x-1/2 gap-[3px]">
              <span className="h-[5px] w-[2px] rounded-full bg-[#170508]" />
              <span className="h-[5px] w-[2px] rounded-full bg-[#170508]" />
            </div>

            {/* Dynamic Mouth Morph */}
            <span
              className="absolute bottom-[7px] left-1/2 transition-all duration-200"
              style={mouthStyle}
            />
          </div>

          {/* Cursory ember sparks floating inside circle when cursing / grabbing (z-30) */}
          {isIntense && (
            <>
              <span className="anim-face-sparkle absolute left-[18px] top-[18px] z-30 h-[5px] w-[5px] rounded-full bg-[#F59E0B] shadow-[0_0_6px_#E71D36]" />
              <span
                className="anim-face-sparkle absolute right-[16px] top-[24px] z-30 h-[4px] w-[4px] rounded-full bg-[#E71D36] shadow-[0_0_6px_#E71D36]"
                style={{ animationDelay: '0.5s' }}
              />
            </>
          )}
        </div>
      </div>

      {label && (
        <span className="mt-1 max-w-[96px] truncate text-center text-[11px] font-medium text-[#FCA5A5]">
          {label}
        </span>
      )}
      {sublabel && (
        <span className="text-[10px] text-[#94A3B8]">{sublabel}</span>
      )}
    </div>
  );
}
