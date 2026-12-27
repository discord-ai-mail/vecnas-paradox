import { useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import type { AvatarMood, CharacterId, EscapeStatus } from '../types/event';
import { CHARACTER_META } from '../types/event';

interface CharacterAvatarProps {
  character: CharacterId;
  mood: AvatarMood;
  size?: number;
  label?: string;
  sublabel?: string;
  showMoodRing?: boolean;
  interactive?: boolean;
  className?: string;
}

export function deriveAvatarMood(params: {
  escapeStatus: EscapeStatus;
  remainingRatio: number; // 1.0 full -> 0.0 empty
  idleHesitation?: boolean;
  isLive?: boolean;
}): AvatarMood {
  const { escapeStatus, remainingRatio, idleHesitation, isLive } = params;
  if (escapeStatus === 'escaped_real_world') return 'escaped_joy';
  if (escapeStatus === 'trapped_upside_down') return 'trapped_void';
  if (!isLive || escapeStatus === 'in_lobby') return 'calm_focus';
  if (remainingRatio <= 0.1) return 'cursed_critical';
  if (remainingRatio <= 0.3) return 'panic_sprint';
  if (remainingRatio <= 0.6 || idleHesitation) return 'alert_sweat';
  return 'calm_focus';
}

const MOOD_LABELS: Record<AvatarMood, string> = {
  calm_focus: 'Focused',
  alert_sweat: 'On edge',
  panic_sprint: 'Sprinting',
  cursed_critical: 'Critical',
  escaped_joy: 'Escaped',
  trapped_void: 'Trapped',
};

const MOOD_RING: Record<AvatarMood, string> = {
  calm_focus: '#00F0FF',
  alert_sweat: '#F59E0B',
  panic_sprint: '#E71D36',
  cursed_critical: '#E71D36',
  escaped_joy: '#00F0FF',
  trapped_void: '#E2E8F0',
};

const SKIN_TONES: Record<CharacterId, string> = {
  Max: '#F1C6A8',
  Eleven: '#F2CCB4',
  Dustin: '#ECC2A2',
  Eddie: '#EBC2A4',
  Steve: '#E8BC98',
  Lucas: '#8D5B3E',
  Hopper: '#E4B898',
  Mike: '#F2CAB2',
};

const HAIR_COLORS: Record<CharacterId, string> = {
  Max: '#B45309',
  Eleven: '#4A2E1B',
  Dustin: '#3B2314',
  Eddie: '#18181B',
  Steve: '#3E2723',
  Lucas: '#1C1917',
  Hopper: '#78350F',
  Mike: '#111827',
};

const SHIRT_COLORS: Record<CharacterId, string> = {
  Max: '#2563EB',
  Eleven: '#DB7093',
  Dustin: '#0D9488',
  Eddie: '#1E293B',
  Steve: '#334155',
  Lucas: '#15803D',
  Hopper: '#92400E',
  Mike: '#B91C1C',
};

export function getMoodLabel(mood: AvatarMood): string {
  return MOOD_LABELS[mood];
}

/**
 * Pure GPU-composited HTML/CSS dynamic animated character face (zero SVG).
 * Eyes blink naturally, follow the pointer smoothly via CSS vars (no re-renders),
 * and react with a bouncy emotion burst when tapped/hovered.
 */
export function CharacterAvatar({
  character,
  mood,
  size = 64,
  label,
  sublabel,
  showMoodRing = true,
  interactive = true,
  className = '',
}: CharacterAvatarProps) {
  const faceRef = useRef<HTMLDivElement>(null);
  const [popping, setPopping] = useState(false);
  const [winking, setWinking] = useState(false);
  const skin = SKIN_TONES[character];
  const hair = HAIR_COLORS[character];
  const shirt = SHIRT_COLORS[character];
  const ringColor = MOOD_RING[mood];
  const charAccent = CHARACTER_META[character].accent;

  const scale = size / 100;

  const animClass =
    mood === 'panic_sprint'
      ? 'anim-sprint'
      : mood === 'alert_sweat'
        ? 'anim-sweat'
        : mood === 'cursed_critical'
          ? 'anim-glitch'
          : mood === 'trapped_void'
            ? ''
            : 'anim-bob';

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!interactive || !faceRef.current || mood === 'trapped_void') return;
    const rect = faceRef.current.getBoundingClientRect();
    const dx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width - 0.5) * 2.2));
    const dy = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height - 0.5) * 2.2));
    faceRef.current.style.setProperty('--lx', `${(dx * 2.4).toFixed(2)}px`);
    faceRef.current.style.setProperty('--ly', `${(dy * 1.8).toFixed(2)}px`);
  };

  const handlePointerLeave = () => {
    if (!faceRef.current) return;
    faceRef.current.style.setProperty('--lx', '0px');
    faceRef.current.style.setProperty('--ly', '0px');
  };

  const handleInteract = () => {
    if (!interactive) return;
    setPopping(false);
    // Restart bounce cleanly on repeated taps
    window.requestAnimationFrame(() => {
      setPopping(true);
      if (mood === 'calm_focus' || mood === 'escaped_joy') {
        setWinking(true);
        window.setTimeout(() => setWinking(false), 380);
      }
      window.setTimeout(() => setPopping(false), 400);
    });
  };

  // Dynamic brow tilt/position per mood
  const leftBrowStyle: CSSProperties = (() => {
    switch (mood) {
      case 'alert_sweat':
        return { transform: 'translateY(-1px) rotate(-14deg)' };
      case 'panic_sprint':
        return { transform: 'translateY(-3px) rotate(12deg)' };
      case 'cursed_critical':
        return { transform: 'translateY(-1px) rotate(22deg)' };
      case 'escaped_joy':
        return { transform: 'translateY(-3px) rotate(-8deg)' };
      case 'trapped_void':
        return { transform: 'translateY(-1px) rotate(6deg)', opacity: 0.6 };
      default:
        return { transform: 'translateY(0px) rotate(-3deg)' };
    }
  })();

  const rightBrowStyle: CSSProperties = (() => {
    switch (mood) {
      case 'alert_sweat':
        return { transform: 'translateY(-1px) rotate(14deg)' };
      case 'panic_sprint':
        return { transform: 'translateY(-3px) rotate(-12deg)' };
      case 'cursed_critical':
        return { transform: 'translateY(-1px) rotate(-22deg)' };
      case 'escaped_joy':
        return { transform: 'translateY(-3px) rotate(8deg)' };
      case 'trapped_void':
        return { transform: 'translateY(-1px) rotate(-6deg)', opacity: 0.6 };
      default:
        return { transform: 'translateY(0px) rotate(3deg)' };
    }
  })();

  // Dynamic mouth morph per mood
  const mouthStyle: CSSProperties = (() => {
    if (mood === 'escaped_joy') {
      return {
        width: 22,
        height: 11,
        borderRadius: '0 0 999px 999px',
        backgroundColor: '#0F172A',
        borderBottom: '2px solid #F8FAFC',
        transform: 'translateX(-50%) translateY(1px)',
      };
    }
    if (mood === 'panic_sprint') {
      return {
        width: 14,
        height: 11,
        borderRadius: '999px',
        backgroundColor: '#0F172A',
        transform: 'translateX(-50%) translateY(1px)',
      };
    }
    if (mood === 'cursed_critical') {
      return {
        width: 18,
        height: 7,
        borderRadius: '999px 999px 0 0',
        borderTop: '2.6px solid #0F172A',
        backgroundColor: 'transparent',
        transform: 'translateX(-50%) translateY(2px)',
      };
    }
    if (mood === 'trapped_void') {
      return {
        width: 12,
        height: 6,
        borderRadius: '999px',
        backgroundColor: '#1E293B',
        opacity: 0.85,
        transform: 'translateX(-50%) translateY(2px)',
      };
    }
    if (mood === 'alert_sweat') {
      return {
        width: 15,
        height: 3,
        borderRadius: '999px',
        backgroundColor: '#0F172A',
        transform: 'translateX(-50%) rotate(-5deg) translateY(1px)',
      };
    }
    // calm_focus (warm subtle smile)
    return {
      width: 16,
      height: 7,
      borderRadius: '0 0 999px 999px',
      borderBottom: '2.6px solid #0F172A',
      backgroundColor: 'transparent',
      transform: 'translateX(-50%)',
    };
  })();

  const isWideEyes = mood === 'panic_sprint' || mood === 'cursed_critical' || mood === 'trapped_void';
  const isJoyEyes = mood === 'escaped_joy';
  const eyeOffset = mood === 'trapped_void' ? '0px' : 'var(--lx, 0px)';
  const eyeOffsetY = mood === 'trapped_void' ? '0px' : 'var(--ly, 0px)';

  const renderEye = (side: 'left' | 'right') => {
    const isWinkEye = winking && side === 'right';
    const posClass = side === 'left' ? 'left-[10px]' : 'right-[10px]';

    if (isJoyEyes || isWinkEye) {
      return (
        <span
          className={`absolute top-[19px] ${posClass} h-[7px] w-[11px] rounded-t-full border-t-[2.8px] border-[#0F172A] transition-all duration-200`}
        />
      );
    }

    if (mood === 'trapped_void') {
      // Stranger Things trapped-kid trance: completely white, hollow, idle rolled-back eyes (no pupils, no blinking, no cursor tracking)
      return (
        <span
          className={`anim-trapped-eyes absolute top-[16.5px] ${posClass} h-[12px] w-[11px] rounded-full border border-[#334155]/70`}
          style={{
            background:
              'radial-gradient(circle at 50% 42%, #FFFFFF 0%, #F1F5F9 62%, #CBD5E1 100%)',
          }}
        />
      );
    }

    return (
      <span
        className="anim-eye-blink absolute top-[17px] flex items-center justify-center rounded-full bg-white transition-all duration-200"
        style={{
          [side === 'left' ? 'left' : 'right']: 10,
          width: isWideEyes ? 11 : 10,
          height: isWideEyes ? 12 : 9,
          animationDelay: character.length % 2 === 0 ? '0.6s' : '0s',
        }}
      >
        <span
          className="relative rounded-full transition-colors duration-200"
          style={{
            width: mood === 'cursed_critical' ? 4.5 : 5.5,
            height: mood === 'cursed_critical' ? 4.5 : 5.5,
            backgroundColor: mood === 'cursed_critical' ? '#E71D36' : '#0F172A',
            transform: `translate(${eyeOffset}, ${eyeOffsetY})`,
            transition: 'transform 80ms linear',
          }}
        >
          <span className="absolute right-[0.5px] top-[0.5px] h-[2px] w-[2px] rounded-full bg-white" />
        </span>
      </span>
    );
  };

  const renderBackHair = () => {
    switch (character) {
      case 'Max':
        return (
          <div
            className="absolute left-[18px] top-[18px] z-0 h-[56px] w-[64px] rounded-t-[34px] rounded-b-[18px]"
            style={{ background: 'linear-gradient(180deg, #D97706 0%, #9A3412 100%)' }}
          />
        );
      case 'Eddie':
        return (
          <div className="absolute left-[14px] top-[14px] z-0 h-[62px] w-[72px] rounded-t-[32px] rounded-b-[14px] bg-[#18181B]" />
        );
      case 'Dustin':
        return (
          <>
            <span className="absolute left-[18px] top-[40px] z-0 h-[14px] w-[14px] rounded-full bg-[#3B2314]" />
            <span className="absolute right-[18px] top-[40px] z-0 h-[14px] w-[14px] rounded-full bg-[#3B2314]" />
          </>
        );
      case 'Eleven':
        return (
          <div
            className="absolute left-[24px] top-[18px] z-0 h-[36px] w-[52px] rounded-t-[26px] rounded-b-[8px]"
            style={{ backgroundColor: hair }}
          />
        );
      default:
        return (
          <div
            className="absolute left-[22px] top-[16px] z-0 h-[34px] w-[56px] rounded-t-[28px] rounded-b-[10px]"
            style={{ backgroundColor: hair }}
          />
        );
    }
  };

  const renderFrontProps = () => {
    switch (character) {
      case 'Max':
        return (
          <>
            <div
              className="absolute left-[17px] top-[16px] z-20 h-[32px] w-[66px] rounded-t-full border-t-[4px] border-x-[3px] transition-colors duration-300"
              style={{ borderColor: mood === 'panic_sprint' ? '#00F0FF' : '#94A3B8' }}
            />
            <div
              className="absolute left-[14px] top-[42px] z-20 h-[19px] w-[10px] rounded-[5px] transition-colors duration-300"
              style={{
                backgroundColor: mood === 'panic_sprint' ? '#00F0FF' : '#E71D36',
                boxShadow: mood === 'panic_sprint' ? '0 0 10px rgba(0,240,255,0.7)' : undefined,
              }}
            />
            <div
              className="absolute right-[14px] top-[42px] z-20 h-[19px] w-[10px] rounded-[5px] transition-colors duration-300"
              style={{
                backgroundColor: mood === 'panic_sprint' ? '#00F0FF' : '#E71D36',
                boxShadow: mood === 'panic_sprint' ? '0 0 10px rgba(0,240,255,0.7)' : undefined,
              }}
            />
          </>
        );
      case 'Eleven':
        return mood === 'panic_sprint' || mood === 'cursed_critical' ? (
          <span className="absolute left-[49px] top-[56px] z-20 h-[6px] w-[2px] rounded-full bg-[#E71D36]" />
        ) : null;
      case 'Dustin':
        return (
          <>
            <div className="absolute left-[24px] top-[14px] z-20 h-[20px] w-[52px] overflow-hidden rounded-t-[26px] bg-[#0EA5E9]">
              <div className="mx-auto h-full w-[26px] bg-[#F8FAFC]" />
            </div>
            <div className="absolute left-[18px] top-[31px] z-20 h-[6px] w-[64px] rounded-full bg-[#1E3A8A]" />
          </>
        );
      case 'Eddie':
        return (
          <span className="absolute left-[24px] top-[28px] z-20 h-[3px] w-[52px] rounded-full bg-[#E71D36]/85" />
        );
      case 'Steve':
        return (
          <div
            className="absolute left-[20px] top-[11px] z-20 h-[24px] w-[60px] rounded-t-[30px] rounded-br-[18px]"
            style={{
              background: 'linear-gradient(135deg, #5D4037 0%, #2D1B17 100%)',
              transform: 'rotate(-6deg)',
            }}
          />
        );
      case 'Lucas':
        return (
          <div
            className="absolute left-[24px] top-[28px] z-20 h-[7px] w-[52px] rounded-[3px]"
            style={{
              background:
                'repeating-linear-gradient(90deg, #4D7C0F 0 10px, #365314 10px 18px, #3F6212 18px 26px)',
            }}
          />
        );
      case 'Hopper':
        return (
          <>
            <div className="absolute left-[28px] top-[12px] z-20 h-[18px] w-[44px] rounded-t-[10px] bg-[#92400E]" />
            <div className="absolute left-[28px] top-[25px] z-20 h-[4px] w-[44px] bg-[#451A03]" />
            <div className="absolute left-[14px] top-[28px] z-20 h-[7px] w-[72px] rounded-full bg-[#78350F]" />
            <div className="absolute left-1/2 top-[59px] z-20 h-[5px] w-[22px] -translate-x-1/2 rounded-t-[8px] rounded-b-[4px] bg-[#451A03]" />
          </>
        );
      case 'Mike':
      default:
        return (
          <div
            className="absolute left-[20px] top-[14px] z-20 h-[20px] w-[58px] rounded-t-[26px] rounded-b-[12px]"
            style={{ background: 'linear-gradient(180deg, #1F2937 0%, #0F172A 100%)' }}
          />
        );
    }
  };

  return (
    <div className={`inline-flex flex-col items-center gap-1.5 select-none ${className}`}>
      <div
        ref={faceRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        onClick={handleInteract}
        role="img"
        aria-label={`${character} — ${MOOD_LABELS[mood]}`}
        className={`relative shrink-0 rounded-full ${animClass} ${
          popping ? 'anim-face-pop' : ''
        } ${interactive ? 'cursor-pointer' : ''}`}
        style={{
          width: size,
          height: size,
          ['--lx' as string]: '0px',
          ['--ly' as string]: '0px',
        }}
      >
        {/* Escaped spinning cyan ring (pure CSS conic gradient — zero SVG) */}
        {mood === 'escaped_joy' && (
          <span
            className="anim-portal-spin pointer-events-none absolute -inset-[5px] rounded-full"
            style={{
              background:
                'conic-gradient(from 0deg, #00F0FF 0deg 80deg, transparent 80deg 140deg, #00F0FF 140deg 210deg, transparent 210deg 360deg)',
              WebkitMask: 'radial-gradient(farthest-side, transparent calc(100% - 2.5px), #000 calc(100% - 2px))',
              mask: 'radial-gradient(farthest-side, transparent calc(100% - 2.5px), #000 calc(100% - 2px))',
            }}
          />
        )}

        {/* Fixed 100x100 GPU-scaled coordinate stage centered inside outer size */}
        <div
          className="absolute left-1/2 top-1/2 overflow-hidden rounded-full"
          style={{
            width: 100,
            height: 100,
            transform: `translate(-50%, -50%) scale(${scale})`,
            transformOrigin: 'center center',
            background:
              mood === 'trapped_void'
                ? 'radial-gradient(circle at 50% 38%, rgba(226,232,240,0.22) 0%, #11090C 72%)'
                : `radial-gradient(circle at 50% 38%, ${charAccent}33 0%, #0A101A 74%)`,
            border: showMoodRing
              ? `${mood === 'panic_sprint' || mood === 'cursed_critical' ? 3 : 2.5}px ${
                  mood === 'trapped_void' ? 'dashed' : 'solid'
                } ${ringColor}`
              : undefined,
            boxShadow:
              mood === 'cursed_critical'
                ? '0 0 18px rgba(231,29,54,0.55) inset'
                : mood === 'trapped_void'
                  ? '0 0 16px rgba(248,250,252,0.35), 0 0 22px rgba(127,29,29,0.55) inset'
                  : mood === 'escaped_joy'
                    ? '0 0 18px rgba(0,240,255,0.4) inset'
                    : undefined,
            filter:
              mood === 'trapped_void'
                ? 'saturate(0.28) brightness(0.96) contrast(1.06)'
                : undefined,
          }}
        >
          {/* Shoulders / outfit */}
          <div
            className="absolute bottom-[-8px] left-[16px] z-0 h-[34px] w-[68px] rounded-t-[36px]"
            style={{ backgroundColor: shirt }}
          />
          {/* Neck */}
          <div
            className="absolute left-[43px] top-[64px] z-[5] h-[14px] w-[14px] rounded-[4px]"
            style={{ backgroundColor: skin, filter: 'brightness(0.92)' }}
          />

          {/* Hair behind face */}
          {renderBackHair()}

          {/* Head / dynamic face container */}
          <div
            className="absolute left-[26px] top-[28px] z-10 h-[46px] w-[48px] rounded-[24px] shadow-inner"
            style={{
              background: `radial-gradient(circle at 38% 30%, #FFFFFF28 0%, transparent 55%), ${skin}`,
            }}
          >
            {/* Eyebrows */}
            <span
              className="absolute left-[9px] top-[11px] h-[2.6px] w-[11px] rounded-full bg-[#1E1B18] transition-transform duration-200"
              style={leftBrowStyle}
            />
            <span
              className="absolute right-[9px] top-[11px] h-[2.6px] w-[11px] rounded-full bg-[#1E1B18] transition-transform duration-200"
              style={rightBrowStyle}
            />

            {/* Dynamic eyes (blink + follow cursor) */}
            {renderEye('left')}
            {renderEye('right')}

            {/* Rosy cheeks on joy / interactive tap */}
            {(mood === 'escaped_joy' || popping) && (
              <>
                <span className="absolute left-[5px] top-[27px] h-[6px] w-[8px] rounded-full bg-[#FB7185]/45" />
                <span className="absolute right-[5px] top-[27px] h-[6px] w-[8px] rounded-full bg-[#FB7185]/45" />
              </>
            )}

            {/* Dynamic morphing mouth */}
            <span
              className="absolute bottom-[6px] left-1/2 transition-all duration-200"
              style={mouthStyle}
            />
          </div>

          {/* Foreground signature hats, headbands, headphones, mustache */}
          {renderFrontProps()}

          {/* Animated sweat drop when on edge */}
          {mood === 'alert_sweat' && (
            <span className="anim-sweat-drop absolute right-[18px] top-[34px] z-30 h-[10px] w-[6px] rounded-b-full rounded-t-[2px] bg-[#38BDF8]" />
          )}

          {/* Subtle sparkles when escaped */}
          {mood === 'escaped_joy' && (
            <>
              <span className="anim-face-sparkle absolute left-[16px] top-[20px] z-30 h-[5px] w-[5px] rounded-full bg-[#00F0FF]" />
              <span
                className="anim-face-sparkle absolute right-[15px] top-[24px] z-30 h-[4px] w-[4px] rounded-full bg-[#F8FAFC]"
                style={{ animationDelay: '0.6s' }}
              />
            </>
          )}

          {/* Pale drained trance veil + hollow eyes gleam */}
          {mood === 'trapped_void' && (
            <div
              className="pointer-events-none absolute inset-0 z-30"
              style={{
                background:
                  'radial-gradient(circle at 50% 42%, rgba(255,255,255,0.16) 0%, rgba(15,23,42,0.22) 60%, rgba(69,10,10,0.42) 100%)',
              }}
            />
          )}
        </div>
      </div>

      {label && (
        <div className="flex flex-col items-center text-center leading-tight">
          <span className="max-w-[110px] truncate text-xs font-medium text-[#F8FAFC]">
            {label}
          </span>
          {sublabel && (
            <span className="max-w-[120px] truncate text-[11px] text-[#94A3B8]">
              {sublabel}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
