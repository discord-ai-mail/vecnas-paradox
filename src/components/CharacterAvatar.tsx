import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import type { AvatarMood, CharacterId, EscapeStatus } from '../types/event';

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

const SKIN_TONES: Record<
  CharacterId,
  { highlight: string; base: string; shade: string; deep: string; nose: string }
> = {
  Max: {
    highlight: '#FFE5D4',
    base: '#F5C9AD',
    shade: '#D59876',
    deep: '#A96B4B',
    nose: '#E0A17E',
  },
  Eleven: {
    highlight: '#FFECE0',
    base: '#F7D2BA',
    shade: '#DA9F81',
    deep: '#B07456',
    nose: '#E4AC8E',
  },
  Dustin: {
    highlight: '#FFE2CE',
    base: '#F1C5A5',
    shade: '#CF9371',
    deep: '#A36645',
    nose: '#DCA07D',
  },
  Eddie: {
    highlight: '#FDE0CC',
    base: '#EEC4A6',
    shade: '#CA916F',
    deep: '#9F6444',
    nose: '#D79D7B',
  },
  Steve: {
    highlight: '#FCDCC6',
    base: '#ECC09E',
    shade: '#C68B66',
    deep: '#9A5F3D',
    nose: '#D39773',
  },
  Lucas: {
    highlight: '#C58A67',
    base: '#9B6646',
    shade: '#724429',
    deep: '#4D2B17',
    nose: '#855134',
  },
  Hopper: {
    highlight: '#FBD8C0',
    base: '#E9BC9E',
    shade: '#C28966',
    deep: '#965F3E',
    nose: '#CF9472',
  },
  Mike: {
    highlight: '#FEE5D7',
    base: '#F4CCB6',
    shade: '#D1997C',
    deep: '#A56D51',
    nose: '#DC9F84',
  },
};

const OUTFITS: Record<
  CharacterId,
  {
    sleeveLight: string;
    sleeve: string;
    sleeveShade: string;
    torsoTop: string;
    torsoBottom: string;
    pants: string;
    shoe: string;
    shoeTrim: string;
  }
> = {
  Max: {
    sleeveLight: '#60A5FA',
    sleeve: '#2563EB',
    sleeveShade: '#1E3A8A',
    torsoTop: '#3B82F6',
    torsoBottom: '#1E3A8A',
    pants: '#1E3A8A',
    shoe: '#DC2626',
    shoeTrim: '#F8FAFC',
  },
  Eleven: {
    sleeveLight: '#475569',
    sleeve: '#1E293B',
    sleeveShade: '#090D16',
    torsoTop: '#F9A8D4',
    torsoBottom: '#DB2777',
    pants: '#1E293B',
    shoe: '#F1F5F9',
    shoeTrim: '#F472B6',
  },
  Dustin: {
    sleeveLight: '#2DD4BF',
    sleeve: '#0D9488',
    sleeveShade: '#115E59',
    torsoTop: '#3B82F6',
    torsoBottom: '#1D4ED8',
    pants: '#334155',
    shoe: '#0284C7',
    shoeTrim: '#F8FAFC',
  },
  Eddie: {
    sleeveLight: '#F8FAFC',
    sleeve: '#E2E8F0',
    sleeveShade: '#94A3B8',
    torsoTop: '#27272A',
    torsoBottom: '#09090B',
    pants: '#0F172A',
    shoe: '#18181B',
    shoeTrim: '#52525B',
  },
  Steve: {
    sleeveLight: '#3B82F6',
    sleeve: '#1D4ED8',
    sleeveShade: '#172554',
    torsoTop: '#2563EB',
    torsoBottom: '#172554',
    pants: '#B45309',
    shoe: '#F8FAFC',
    shoeTrim: '#94A3B8',
  },
  Lucas: {
    sleeveLight: '#65A30D',
    sleeve: '#3F6212',
    sleeveShade: '#1A2E05',
    torsoTop: '#4D7C0F',
    torsoBottom: '#1A2E05',
    pants: '#334155',
    shoe: '#D97706',
    shoeTrim: '#FEF3C7',
  },
  Hopper: {
    sleeveLight: '#D4A373',
    sleeve: '#B4834C',
    sleeveShade: '#785028',
    torsoTop: '#C5935B',
    torsoBottom: '#6D4722',
    pants: '#451A03',
    shoe: '#292524',
    shoeTrim: '#57534E',
  },
  Mike: {
    sleeveLight: '#F87171',
    sleeve: '#DC2626',
    sleeveShade: '#7F1D1D',
    torsoTop: '#EF4444',
    torsoBottom: '#7F1D1D',
    pants: '#1F2937',
    shoe: '#334155',
    shoeTrim: '#E2E8F0',
  },
};

export function getMoodLabel(mood: AvatarMood): string {
  return MOOD_LABELS[mood];
}

/**
 * Pure GPU-composited Sculpted 3D Vinyl-Toy Collectible Miniatures (zero WebGL, zero pedestals).
 * Rich vinyl plastic dome shading, chubby molded cheeks & jawline, layered sculpted 3D hair,
 * rounded shoulder-jointed curved arms, chunky vinyl sneaker boots, and cursor-tracking eyes.
 */
export function CharacterAvatar({
  character,
  mood,
  size = 32,
  label,
  sublabel,
  showMoodRing: _showMoodRing = false,
  interactive = true,
  className = '',
}: CharacterAvatarProps) {
  const figRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const pendingRef = useRef<{ rx: number; ry: number; lx: number; ly: number } | null>(null);
  const [popping, setPopping] = useState(false);
  const [winking, setWinking] = useState(false);

  const skin = SKIN_TONES[character];
  const outfit = OUTFITS[character];
  const scale = size / 108;

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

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
    if (!interactive || !figRef.current || mood === 'trapped_void') return;
    const rect = figRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width - 0.5) * 2.2));
    const ny = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height - 0.5) * 2.2));
    pendingRef.current = {
      rx: -ny * 17,
      ry: nx * 24,
      lx: nx * 2.5,
      ly: ny * 1.9,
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
    setPopping(false);
    window.requestAnimationFrame(() => {
      setPopping(true);
      if (mood === 'calm_focus' || mood === 'escaped_joy') {
        setWinking(true);
        window.setTimeout(() => setWinking(false), 380);
      }
      window.setTimeout(() => setPopping(false), 480);
    });
  };

  const leftArmAnim =
    mood === 'escaped_joy'
      ? 'anim-minion-cheer-l'
      : mood === 'panic_sprint'
        ? 'anim-minion-arm-run-l'
        : mood === 'trapped_void'
          ? 'anim-minion-dangle'
          : 'anim-minion-arm-idle-l';

  const rightArmAnim =
    mood === 'escaped_joy'
      ? 'anim-minion-cheer-r'
      : mood === 'panic_sprint'
        ? 'anim-minion-arm-run-r'
        : mood === 'trapped_void'
          ? 'anim-minion-dangle'
          : 'anim-minion-arm-idle-r';

  const leftLegAnim =
    mood === 'panic_sprint'
      ? 'anim-minion-leg-run-l'
      : mood === 'trapped_void'
        ? 'anim-minion-dangle'
        : '';

  const rightLegAnim =
    mood === 'panic_sprint'
      ? 'anim-minion-leg-run-r'
      : mood === 'trapped_void'
        ? 'anim-minion-dangle'
        : '';

  const leftBrowStyle: CSSProperties = (() => {
    switch (mood) {
      case 'alert_sweat':
        return { transform: 'translateY(-1px) rotate(-14deg)' };
      case 'panic_sprint':
        return { transform: 'translateY(-2.5px) rotate(13deg)' };
      case 'cursed_critical':
        return { transform: 'translateY(-1px) rotate(22deg)' };
      case 'escaped_joy':
        return { transform: 'translateY(-2.5px) rotate(-10deg)' };
      case 'trapped_void':
        return { transform: 'translateY(-1px) rotate(6deg)', opacity: 0.55 };
      default:
        return { transform: 'translateY(0px) rotate(-4deg)' };
    }
  })();

  const rightBrowStyle: CSSProperties = (() => {
    switch (mood) {
      case 'alert_sweat':
        return { transform: 'translateY(-1px) rotate(14deg)' };
      case 'panic_sprint':
        return { transform: 'translateY(-2.5px) rotate(-13deg)' };
      case 'cursed_critical':
        return { transform: 'translateY(-1px) rotate(-22deg)' };
      case 'escaped_joy':
        return { transform: 'translateY(-2.5px) rotate(10deg)' };
      case 'trapped_void':
        return { transform: 'translateY(-1px) rotate(-6deg)', opacity: 0.55 };
      default:
        return { transform: 'translateY(0px) rotate(4deg)' };
    }
  })();

  const mouthStyle: CSSProperties = (() => {
    if (mood === 'escaped_joy') {
      return {
        width: 17,
        height: 9,
        borderRadius: '3px 3px 999px 999px',
        backgroundColor: '#0F172A',
        borderBottom: '2px solid #F8FAFC',
        transform: 'translateX(-50%) translateY(1px)',
      };
    }
    if (mood === 'panic_sprint') {
      return {
        width: 11,
        height: 9,
        borderRadius: '999px',
        backgroundColor: '#0F172A',
        transform: 'translateX(-50%) translateY(1px)',
      };
    }
    if (mood === 'cursed_critical') {
      return {
        width: 14,
        height: 6,
        borderRadius: '999px 999px 0 0',
        borderTop: '2.5px solid #0F172A',
        backgroundColor: 'transparent',
        transform: 'translateX(-50%) translateY(2px)',
      };
    }
    if (mood === 'trapped_void') {
      return {
        width: 10,
        height: 5,
        borderRadius: '999px',
        backgroundColor: '#1E293B',
        opacity: 0.85,
        transform: 'translateX(-50%) translateY(2px)',
      };
    }
    if (mood === 'alert_sweat') {
      return {
        width: 12,
        height: 3,
        borderRadius: '999px',
        backgroundColor: '#0F172A',
        transform: 'translateX(-50%) rotate(-6deg) translateY(1px)',
      };
    }
    return {
      width: 13,
      height: 6.5,
      borderRadius: '0 0 999px 999px',
      borderBottom: '2.4px solid #0F172A',
      backgroundColor: 'transparent',
      transform: 'translateX(-50%)',
    };
  })();

  const isWideEyes = mood === 'panic_sprint' || mood === 'cursed_critical';
  const isJoyEyes = mood === 'escaped_joy';
  const eyeOffset = mood === 'trapped_void' ? '0px' : 'var(--lx, 0px)';
  const eyeOffsetY = mood === 'trapped_void' ? '0px' : 'var(--ly, 0px)';

  const renderEye = (side: 'left' | 'right') => {
    const isWinkEye = winking && side === 'right';
    const posClass = side === 'left' ? 'left-[8px]' : 'right-[8px]';

    if (isJoyEyes || isWinkEye) {
      return (
        <span
          className={`absolute top-[18.5px] ${posClass} h-[8px] w-[12px] rounded-t-full border-t-[3px] border-[#0F172A] transition-all duration-200`}
        />
      );
    }

    if (mood === 'trapped_void') {
      return (
        <span
          className={`anim-trapped-eyes absolute top-[14.5px] ${posClass} h-[13.5px] w-[12.5px] rounded-full border border-[#334155]/80`}
          style={{
            background:
              'radial-gradient(circle at 38% 35%, #FFFFFF 0%, #F1F5F9 60%, #CBD5E1 100%)',
          }}
        />
      );
    }

    return (
      <span
        className="anim-eye-blink absolute top-[14px] flex items-center justify-center rounded-full border border-black/25 bg-white shadow-[inset_0_-2.5px_4px_rgba(15,23,42,0.26),0_1.5px_2px_rgba(0,0,0,0.2)] transition-all duration-200"
        style={{
          [side === 'left' ? 'left' : 'right']: 7,
          width: isWideEyes ? 14 : 13,
          height: isWideEyes ? 15 : 13.5,
          animationDelay: character.length % 2 === 0 ? '0.6s' : '0s',
        }}
      >
        <span className="pointer-events-none absolute inset-x-0 top-0 h-[3.5px] rounded-t-full bg-black/15" />
        <span
          className="relative rounded-full transition-colors duration-200"
          style={{
            width: mood === 'cursed_critical' ? 6.5 : 7.5,
            height: mood === 'cursed_critical' ? 6.5 : 7.5,
            background:
              mood === 'cursed_critical'
                ? 'radial-gradient(circle at 35% 35%, #FF4D6D, #991B1B)'
                : 'radial-gradient(circle at 35% 35%, #334155 0%, #090D16 88%)',
            transform: `translate(${eyeOffset}, ${eyeOffsetY})`,
            transition: 'transform 70ms linear',
          }}
        >
          <span className="absolute right-[1px] top-[1px] h-[2.5px] w-[2.5px] rounded-full bg-white" />
          <span className="absolute bottom-[1px] left-[1px] h-[1.4px] w-[1.4px] rounded-full bg-white/80" />
        </span>
      </span>
    );
  };

  const renderBackHair = () => {
    switch (character) {
      case 'Max':
        return (
          <svg viewBox="0 0 100 108" className="h-full w-full overflow-visible">
            <defs>
              <linearGradient id="max-hb" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#FB923C" />
                <stop offset="55%" stopColor="#C2410C" />
                <stop offset="100%" stopColor="#7C2D12" />
              </linearGradient>
            </defs>
            <path
              d="M20,22 C11,26 10,46 16,58 C20,63 28,62 30,56 L70,56 C72,62 80,63 84,58 C90,46 89,26 80,22 C70,7 30,7 20,22 Z"
              fill="url(#max-hb)"
            />
          </svg>
        );
      case 'Eleven':
        return (
          <svg viewBox="0 0 100 108" className="h-full w-full overflow-visible">
            <defs>
              <linearGradient id="el-hb" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#7C4D30" />
                <stop offset="100%" stopColor="#2F1B0E" />
              </linearGradient>
            </defs>
            <path
              d="M20,24 C13,32 13,49 20,55 C24,58 29,56 30,52 L70,52 C71,56 76,58 80,55 C87,49 87,32 80,24 C70,9 30,9 20,24 Z"
              fill="url(#el-hb)"
            />
          </svg>
        );
      case 'Dustin':
        return (
          <svg viewBox="0 0 100 108" className="h-full w-full overflow-visible">
            <circle cx="19" cy="36" r="8" fill="#4A2C19" />
            <circle cx="16" cy="43" r="6.5" fill="#29170C" />
            <circle cx="81" cy="36" r="8" fill="#4A2C19" />
            <circle cx="84" cy="43" r="6.5" fill="#29170C" />
            <circle cx="24" cy="49" r="5" fill="#29170C" />
            <circle cx="76" cy="49" r="5" fill="#29170C" />
          </svg>
        );
      case 'Eddie':
        return (
          <svg viewBox="0 0 100 108" className="h-full w-full overflow-visible">
            <path
              d="M19,20 C10,29 8,50 14,64 C19,66 25,62 28,57 L72,57 C75,62 81,66 86,64 C92,50 90,29 81,20 C70,7 30,7 19,20 Z"
              fill="#18181B"
            />
            <path d="M15,43 Q10,54 15,63" stroke="#3F3F46" strokeWidth="2.5" fill="none" />
            <path d="M85,43 Q90,54 85,63" stroke="#3F3F46" strokeWidth="2.5" fill="none" />
          </svg>
        );
      case 'Steve':
        return (
          <div
            className="absolute left-[22px] top-[9px] h-[30px] w-[56px] rounded-t-[28px]"
            style={{ background: 'linear-gradient(180deg, #5D4037, #271914)' }}
          />
        );
      case 'Lucas':
        return (
          <div
            className="absolute left-[23px] top-[8px] h-[28px] w-[54px] rounded-t-[18px]"
            style={{ background: '#1C1917' }}
          />
        );
      case 'Hopper':
        return (
          <div
            className="absolute left-[24px] top-[18px] h-[24px] w-[52px] rounded-t-[24px]"
            style={{ background: '#78350F' }}
          />
        );
      case 'Mike':
      default:
        return (
          <svg viewBox="0 0 100 108" className="h-full w-full overflow-visible">
            <path
              d="M21,22 C15,29 16,44 22,50 L78,50 C84,44 85,29 79,22 C70,9 30,9 21,22 Z"
              fill="#0F172A"
            />
          </svg>
        );
    }
  };

  const renderFrontProps = () => {
    switch (character) {
      case 'Max':
        return (
          <svg viewBox="0 0 100 108" className="h-full w-full overflow-visible">
            <defs>
              <linearGradient id="max-fg" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#FDBA74" />
                <stop offset="45%" stopColor="#EA580C" />
                <stop offset="100%" stopColor="#9A3412" />
              </linearGradient>
            </defs>
            <path
              d="M23,23 C25,9 75,9 77,23 C67,18 57,23 50,17 C42,23 32,19 23,23 Z"
              fill="url(#max-fg)"
            />
            <path
              d="M32,15 Q50,10 67,15"
              stroke="#FED7AA"
              strokeWidth="1.8"
              strokeLinecap="round"
              fill="none"
              opacity="0.7"
            />
            {/* Thick molded Sony Walkman Headband + Foam Earcups */}
            <path
              d="M18,36 C18,6 82,6 82,36"
              fill="none"
              stroke={mood === 'panic_sprint' ? '#00F0FF' : '#CBD5E1'}
              strokeWidth="4.6"
              strokeLinecap="round"
            />
            <rect
              x="12.5"
              y="29"
              width="10.5"
              height="20"
              rx="5"
              fill={mood === 'panic_sprint' ? '#06B6D4' : '#DC2626'}
              stroke="#0F172A"
              strokeWidth="1.1"
            />
            <rect
              x="77"
              y="29"
              width="10.5"
              height="20"
              rx="5"
              fill={mood === 'panic_sprint' ? '#06B6D4' : '#DC2626'}
              stroke="#0F172A"
              strokeWidth="1.1"
            />
            <circle cx="16" cy="39" r="2.2" fill="#FFFFFF" opacity="0.5" />
            <circle cx="84" cy="39" r="2.2" fill="#FFFFFF" opacity="0.5" />
          </svg>
        );
      case 'Eleven':
        return (
          <svg viewBox="0 0 100 108" className="h-full w-full overflow-visible">
            <path
              d="M24,22 C27,8 73,8 76,22 C67,16 57,21 50,15 C42,21 33,17 24,22 Z"
              fill="#4A2E1B"
            />
            <path
              d="M34,14 Q50,10 66,14"
              stroke="#A16A48"
              strokeWidth="2.2"
              strokeLinecap="round"
              fill="none"
              opacity="0.7"
            />
            {(mood === 'panic_sprint' || mood === 'cursed_critical') && (
              <path
                d="M50.5,43 C50.5,46 51.5,49 50.5,51"
                stroke="#E71D36"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            )}
          </svg>
        );
      case 'Dustin':
        return (
          <svg viewBox="0 0 100 108" className="h-full w-full overflow-visible">
            <path d="M21,22 C21,5 79,5 79,22 Z" fill="#0284C7" />
            <path d="M35,21 C36,7 64,7 65,21 Z" fill="#F8FAFC" />
            <circle cx="50" cy="14.5" r="3.2" fill="#E71D36" />
            <path
              d="M38,10 Q50,7 62,10"
              stroke="#FFFFFF"
              strokeWidth="1.5"
              strokeLinecap="round"
              fill="none"
              opacity="0.75"
            />
            <path
              d="M17,22 Q50,15.5 83,22 Q50,27 17,22 Z"
              fill="#1D4ED8"
              stroke="#0F172A"
              strokeWidth="0.9"
            />
          </svg>
        );
      case 'Eddie':
        return (
          <svg viewBox="0 0 100 108" className="h-full w-full overflow-visible">
            <path
              d="M23,22 C27,8 73,8 77,22 C66,17 57,22 50,17 C43,22 34,17 23,22 Z"
              fill="#18181B"
            />
            <path d="M22,19 Q50,15.5 78,19 L77,24 Q50,20.5 23,24 Z" fill="#E71D36" />
            <path
              d="M32,20.5 Q50,18 68,20.5"
              stroke="#FCA5A5"
              strokeWidth="1.2"
              fill="none"
              opacity="0.6"
            />
          </svg>
        );
      case 'Steve':
        return (
          <svg viewBox="0 0 100 108" className="h-full w-full overflow-visible">
            <defs>
              <linearGradient id="steve-vp" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#8D6E63" />
                <stop offset="50%" stopColor="#4E342E" />
                <stop offset="100%" stopColor="#271914" />
              </linearGradient>
            </defs>
            <path
              d="M20,24 C17,5 45,0 67,3 C81,5 84,16 77,23 C65,16 42,17 20,24 Z"
              fill="url(#steve-vp)"
            />
            <path
              d="M28,13 C42,6 60,6 72,11"
              stroke="#BCAAA4"
              strokeWidth="2.4"
              strokeLinecap="round"
              fill="none"
              opacity="0.7"
            />
          </svg>
        );
      case 'Lucas':
        return (
          <svg viewBox="0 0 100 108" className="h-full w-full overflow-visible">
            <path d="M23,21 L25,8 Q50,5 75,8 L77,21 Z" fill="#1C1917" />
            <path
              d="M30,10 Q50,8 70,10"
              stroke="#44403C"
              strokeWidth="1.8"
              strokeLinecap="round"
              fill="none"
            />
            <path d="M22,17.5 Q50,15.5 78,17.5 L78,24 Q50,22 22,24 Z" fill="#4D7C0F" />
            <ellipse cx="36" cy="20.5" rx="4.5" ry="2" fill="#365314" />
            <ellipse cx="56" cy="19.5" rx="5.5" ry="2" fill="#1A2E05" />
            <ellipse cx="69" cy="20.5" rx="3.5" ry="1.8" fill="#84CC16" opacity="0.55" />
          </svg>
        );
      case 'Hopper':
        return (
          <svg viewBox="0 0 100 108" className="h-full w-full overflow-visible">
            <defs>
              <linearGradient id="hop-vh" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#F59E0B" />
                <stop offset="45%" stopColor="#B45309" />
                <stop offset="100%" stopColor="#78350F" />
              </linearGradient>
            </defs>
            <path d="M29,17 L32,3 Q50,0 68,3 L71,17 Z" fill="url(#hop-vh)" />
            <rect x="29" y="13.5" width="42" height="3.2" fill="#451A03" />
            <path
              d="M11,18 Q50,12.5 89,18 Q50,24 11,18 Z"
              fill="#92400E"
              stroke="#451A03"
              strokeWidth="1"
            />
            <path
              d="M37,48 Q45,43.5 50,47 Q55,43.5 63,48 Q56,51.5 50,49.5 Q44,51.5 37,48 Z"
              fill="#451A03"
            />
          </svg>
        );
      case 'Mike':
      default:
        return (
          <svg viewBox="0 0 100 108" className="h-full w-full overflow-visible">
            <path
              d="M20,25 C21,7 79,7 80,25 C71,19 60,21 50,23 C40,21 29,19 20,25 Z"
              fill="#0F172A"
            />
            <path
              d="M31,13 Q50,9 69,13"
              stroke="#475569"
              strokeWidth="2.2"
              strokeLinecap="round"
              fill="none"
              opacity="0.7"
            />
          </svg>
        );
    }
  };

  const renderOutfitDetail = () => {
    switch (character) {
      case 'Max':
        return (
          <>
            <span className="absolute left-1/2 top-0 h-[5px] w-[18px] -translate-x-1/2 rounded-b-md bg-[#F8FAFC]/90" />
            <span className="absolute inset-x-0 top-[11px] h-[3.5px] bg-[#FACC15]" />
            <span className="absolute inset-x-0 top-[15.5px] h-[2px] bg-[#F8FAFC]/85" />
            <span className="absolute left-1/2 top-0 h-full w-[1.5px] -translate-x-1/2 bg-[#0F172A]/45" />
          </>
        );
      case 'Eleven':
        return (
          <>
            <span className="absolute left-0 top-0 h-full w-[10px] bg-gradient-to-b from-[#1E293B] to-[#0F172A]" />
            <span className="absolute right-0 top-0 h-full w-[10px] bg-gradient-to-b from-[#1E293B] to-[#0F172A]" />
            <span className="absolute left-[11px] top-0 h-[5.5px] w-[8.5px] rounded-b-full bg-[#F8FAFC]" />
            <span className="absolute right-[11px] top-0 h-[5.5px] w-[8.5px] rounded-b-full bg-[#F8FAFC]" />
            <span className="absolute inset-x-[10px] bottom-[3px] h-[4px] bg-[#BE185D]/50" />
          </>
        );
      case 'Dustin':
        return (
          <>
            <span className="absolute left-1/2 top-0 h-full w-[18px] -translate-x-1/2 bg-gradient-to-b from-[#14B8A6] to-[#0F766E]" />
            <span className="absolute left-1/2 top-[9px] h-[5px] w-[12px] -translate-x-1/2 rounded-sm bg-[#F59E0B]/90" />
            <span className="absolute left-[10px] top-0 h-full w-[2px] bg-[#93C5FD]/45" />
            <span className="absolute right-[10px] top-0 h-full w-[2px] bg-[#93C5FD]/45" />
          </>
        );
      case 'Eddie':
        return (
          <>
            <span className="absolute left-1/2 top-0 h-full w-[20px] -translate-x-1/2 bg-[#F1F5F9]" />
            <span className="absolute left-1/2 top-[8px] h-[9px] w-[11px] -translate-x-1/2 rounded-t-[6px] rounded-b-full bg-[#E71D36]" />
            <span className="absolute left-[4px] top-[6px] h-[2px] w-[2px] rounded-full bg-[#CBD5E1]" />
            <span className="absolute right-[4px] top-[6px] h-[2px] w-[2px] rounded-full bg-[#CBD5E1]" />
            <span className="absolute left-[4px] top-[14px] h-[2px] w-[2px] rounded-full bg-[#CBD5E1]" />
            <span className="absolute right-[4px] top-[14px] h-[2px] w-[2px] rounded-full bg-[#CBD5E1]" />
          </>
        );
      case 'Steve':
        return (
          <>
            <span className="absolute left-1/2 top-0 h-full w-[12px] -translate-x-1/2 bg-[#94A3B8]" />
            <span className="absolute left-1/2 top-0 h-[5px] w-[20px] -translate-x-1/2 rounded-b-md border-b-2 border-[#F8FAFC]/80" />
            <span className="absolute left-[5px] top-[10px] h-[5px] w-[6px] rounded-[2px] bg-[#F8FAFC]/80" />
          </>
        );
      case 'Lucas':
        return (
          <>
            <span className="absolute left-1/2 top-0 h-full w-[12px] -translate-x-1/2 bg-[#F59E0B]" />
            <span className="absolute left-[3px] top-[8px] h-[7px] w-[7px] rounded-sm border border-[#A3E635]/35 bg-[#1A2E05]" />
            <span className="absolute right-[3px] top-[8px] h-[7px] w-[7px] rounded-sm border border-[#A3E635]/35 bg-[#1A2E05]" />
          </>
        );
      case 'Hopper':
        return (
          <>
            <span className="absolute left-[7px] top-[1px] h-[5px] w-[11px] rotate-12 rounded-b-sm bg-[#926234]" />
            <span className="absolute right-[7px] top-[1px] h-[5px] w-[11px] -rotate-12 rounded-b-sm bg-[#926234]" />
            <span className="absolute right-[7px] top-[8px] h-[7px] w-[7px] rotate-45 rounded-[2px] bg-[#FACC15] shadow-[0_0_5px_rgba(250,204,21,0.7)]" />
            <span className="absolute inset-x-0 bottom-[1px] h-[5px] bg-[#1C1917]" />
            <span className="absolute left-1/2 bottom-[1.5px] h-[4px] w-[7px] -translate-x-1/2 rounded-[1px] bg-[#D97706]" />
          </>
        );
      case 'Mike':
      default:
        return (
          <>
            <span className="absolute inset-x-0 top-[7px] h-[3.5px] bg-[#F59E0B]" />
            <span className="absolute inset-x-0 top-[13px] h-[3.5px] bg-[#1E3A8A]" />
            <span className="absolute left-1/2 top-0 h-[5px] w-[16px] -translate-x-1/2 rounded-b-md bg-[#F8FAFC]/85" />
          </>
        );
    }
  };

  return (
    <div className={`inline-flex flex-col items-center gap-0.5 select-none ${className}`}>
      <div
        ref={figRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        onClick={handleInteract}
        role="img"
        aria-label={`${character} — ${MOOD_LABELS[mood]}`}
        className={`relative shrink-0 ${animClass} ${
          popping ? 'anim-3d-lunge' : ''
        } ${interactive ? 'cursor-pointer' : ''}`}
        style={
          {
            width: size,
            height: size,
            perspective: `${Math.max(200, size * 4)}px`,
            '--rx': '0deg',
            '--ry': '0deg',
            '--lx': '0px',
            '--ly': '0px',
          } as CSSProperties
        }
      >
        {/* Sculpted 3D Vinyl-Toy Stage (scale isolated from CSS keyframes so size always holds) */}
        <div
          className="stage-3d pointer-events-none absolute left-1/2 top-1/2"
          style={{
            width: 100,
            height: 108,
            transform: `translate(-50%, -50%) scale(${scale})`,
            transformOrigin: 'center center',
            filter:
              mood === 'trapped_void'
                ? 'saturate(0.32) brightness(0.95) contrast(1.06)'
                : undefined,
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
                mood === 'trapped_void' ? 'anim-3d-trance' : 'anim-3d-touch-sway'
              }`}
            >
          {/* Back Hair Layer (Z: 4px) */}
          <div className="pointer-events-none absolute inset-0" style={{ transform: 'translateZ(4px)' }}>
            {renderBackHair()}
          </div>

          {/* Chunky Vinyl Toy Legs + Molded High-Top Sneaker Boots (Z: 10px) */}
          <div
            className={`absolute left-[35px] top-[76px] flex flex-col items-center ${leftLegAnim}`}
            style={{ transform: 'translateZ(10px)' }}
          >
            <div
              className="h-[13.5px] w-[11.5px] rounded-t-[4px] rounded-b-[5px]"
              style={{
                background: `linear-gradient(90deg, ${outfit.pants} 0%, #090D16 125%)`,
                boxShadow: 'inset -2px 0 4px rgba(0,0,0,0.48), inset 1.5px 0 2px rgba(255,255,255,0.16)',
              }}
            />
            <div
              className="-mt-[2px] h-[9px] w-[15px] overflow-hidden rounded-t-[7px] rounded-b-[4px]"
              style={{
                background: `linear-gradient(180deg, ${outfit.shoe} 0%, #0F172A 125%)`,
                boxShadow: '0 2px 4px rgba(0,0,0,0.5), inset 1px 1px 2px rgba(255,255,255,0.28)',
              }}
            >
              <span
                className="block h-[2.8px] w-full translate-y-[6px]"
                style={{ backgroundColor: outfit.shoeTrim }}
              />
            </div>
          </div>
          <div
            className={`absolute right-[35px] top-[76px] flex flex-col items-center ${rightLegAnim}`}
            style={{ transform: 'translateZ(12px)' }}
          >
            <div
              className="h-[13.5px] w-[11.5px] rounded-t-[4px] rounded-b-[5px]"
              style={{
                background: `linear-gradient(90deg, ${outfit.pants} 0%, #090D16 125%)`,
                boxShadow: 'inset -2px 0 4px rgba(0,0,0,0.48), inset 1.5px 0 2px rgba(255,255,255,0.16)',
              }}
            />
            <div
              className="-mt-[2px] h-[9px] w-[15px] overflow-hidden rounded-t-[7px] rounded-b-[4px]"
              style={{
                background: `linear-gradient(180deg, ${outfit.shoe} 0%, #0F172A 125%)`,
                boxShadow: '0 2px 4px rgba(0,0,0,0.5), inset 1px 1px 2px rgba(255,255,255,0.28)',
              }}
            >
              <span
                className="block h-[2.8px] w-full translate-y-[6px]"
                style={{ backgroundColor: outfit.shoeTrim }}
              />
            </div>
          </div>

          {/* Sculpted Ball-Jointed Curved Vinyl Toy Arms & Mitten Hands (Z: 16px) */}
          <div className={`absolute left-[17px] top-[55px] flex flex-col items-center ${leftArmAnim}`}>
            <svg viewBox="0 0 18 28" className="h-[24px] w-[16px] overflow-visible">
              <circle cx="11" cy="3.5" r="4" fill={outfit.sleeveLight} opacity="0.8" />
              <path
                d="M11,3 C6,7 4,13 6,19"
                stroke={outfit.sleeve}
                strokeWidth="8"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M9.5,4 C5.5,8 4.5,13 5.5,17"
                stroke={outfit.sleeveLight}
                strokeWidth="2.2"
                strokeLinecap="round"
                fill="none"
                opacity="0.55"
              />
              <circle cx="6.5" cy="21" r="4.5" fill={skin.base} />
              <circle cx="5.2" cy="19.6" r="1.6" fill={skin.highlight} opacity="0.7" />
              <circle cx="9.2" cy="19.5" r="2.1" fill={skin.shade} />
            </svg>
          </div>
          <div className={`absolute right-[17px] top-[55px] flex flex-col items-center ${rightArmAnim}`}>
            <svg viewBox="0 0 18 28" className="h-[24px] w-[16px] overflow-visible">
              <circle cx="7" cy="3.5" r="4" fill={outfit.sleeveLight} opacity="0.8" />
              <path
                d="M7,3 C12,7 14,13 12,19"
                stroke={outfit.sleeve}
                strokeWidth="8"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M8.5,4 C12.5,8 13.5,13 12.5,17"
                stroke={outfit.sleeveLight}
                strokeWidth="2.2"
                strokeLinecap="round"
                fill="none"
                opacity="0.55"
              />
              <circle cx="11.5" cy="21" r="4.5" fill={skin.base} />
              <circle cx="10.2" cy="19.6" r="1.6" fill={skin.highlight} opacity="0.7" />
              <circle cx="8.8" cy="19.5" r="2.1" fill={skin.shade} />
            </svg>
          </div>

          {/* Sculpted Vinyl Torso with 3D Gloss & Rim Shading (Z: 14px) */}
          <div
            className="stage-3d absolute left-[29px] top-[53px] h-[28px] w-[42px] overflow-hidden rounded-t-[17px] rounded-b-[13px]"
            style={{
              transform: 'translateZ(14px)',
              background: `radial-gradient(circle at 32% 22%, rgba(255,255,255,0.34) 0%, transparent 48%), linear-gradient(180deg, ${outfit.torsoTop} 0%, ${outfit.torsoBottom} 100%)`,
              boxShadow:
                '0 8px 14px rgba(0,0,0,0.52), inset -4px -5px 8px rgba(0,0,0,0.45), inset 3px 3px 6px rgba(255,255,255,0.28)',
            }}
          >
            {renderOutfitDetail()}
          </div>

          {/* Molded Vinyl Neck Ring (Z: 13px) */}
          <div
            className="absolute left-[43px] top-[48px] h-[8px] w-[14px] rounded-full"
            style={{
              transform: 'translateZ(13px)',
              backgroundColor: skin.shade,
            }}
          />

          {/* Molded Left & Right Vinyl Ears (Z: 19px) */}
          <span
            aria-hidden="true"
            className="absolute left-[19.5px] top-[29px] h-[11.5px] w-[7px] rounded-full shadow-sm"
            style={{
              transform: 'translateZ(19px)',
              background: `radial-gradient(circle at 35% 35%, ${skin.highlight}, ${skin.shade})`,
            }}
          />
          <span
            aria-hidden="true"
            className="absolute right-[19.5px] top-[29px] h-[11.5px] w-[7px] rounded-full shadow-sm"
            style={{
              transform: 'translateZ(19px)',
              background: `radial-gradient(circle at 65% 35%, ${skin.highlight}, ${skin.shade})`,
            }}
          />

          {/* Chubby Sculpted Vinyl-Toy Dome Head (Z: 22px) */}
          <div
            className="stage-3d absolute left-[23px] top-[11px] h-[45px] w-[54px]"
            style={{
              transform: 'translateZ(22px)',
              borderRadius: '48% 48% 43% 43% / 44% 44% 56% 56%',
              background:
                mood === 'trapped_void'
                  ? 'radial-gradient(circle at 35% 22%, rgba(255,255,255,0.6) 0%, transparent 45%), linear-gradient(180deg, #CBD5E1 0%, #94A3B8 100%)'
                  : `radial-gradient(circle at 32% 20%, rgba(255,255,255,0.52) 0%, transparent 42%), radial-gradient(circle at 68% 82%, ${skin.deep} 0%, transparent 55%), linear-gradient(180deg, ${skin.highlight} 0%, ${skin.base} 54%, ${skin.shade} 100%)`,
              boxShadow:
                '0 10px 18px rgba(0,0,0,0.58), inset -5px -6px 10px rgba(0,0,0,0.28), inset 4px 4px 8px rgba(255,255,255,0.35)',
            }}
          >
            {/* Subtle vinyl dome sheen highlight on upper forehead */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-[11px] top-[4px] h-[7px] w-[18px] -rotate-12 rounded-full bg-white/30 blur-[1px]"
              style={{ transform: 'translateZ(3px) rotate(-12deg)' }}
            />

            {/* Eyebrows (Z: 5px) */}
            <span
              className="absolute left-[9px] top-[9.5px] h-[2.8px] w-[11px] rounded-full bg-[#1E1B18] transition-transform duration-200"
              style={{ ...leftBrowStyle, transform: `${leftBrowStyle.transform ?? ''} translateZ(5px)` }}
            />
            <span
              className="absolute right-[9px] top-[9.5px] h-[2.8px] w-[11px] rounded-full bg-[#1E1B18] transition-transform duration-200"
              style={{ ...rightBrowStyle, transform: `${rightBrowStyle.transform ?? ''} translateZ(5px)` }}
            />

            {/* Glossy 3D Eyes (Z: 6px) */}
            <div className="pointer-events-none absolute inset-0" style={{ transform: 'translateZ(6px)' }}>
              {renderEye('left')}
              {renderEye('right')}
            </div>

            {/* Molded 3D Button Nose (Z: 7px) */}
            <span
              aria-hidden="true"
              className="absolute left-1/2 top-[25.5px] h-[4.2px] w-[6px] -translate-x-1/2 rounded-full"
              style={{
                transform: 'translateX(-50%) translateZ(7px)',
                background:
                  mood === 'trapped_void'
                    ? '#94A3B8'
                    : `radial-gradient(circle at 35% 30%, rgba(255,255,255,0.5), ${skin.nose})`,
                boxShadow: '0 1.5px 2px rgba(0,0,0,0.25)',
              }}
            />

            {/* Sculpted Vinyl Blush Cheeks */}
            {(mood === 'escaped_joy' || mood === 'calm_focus' || popping) && (
              <div className="pointer-events-none absolute inset-0" style={{ transform: 'translateZ(4px)' }}>
                <span className="absolute left-[5px] top-[26.5px] h-[5px] w-[7.5px] rounded-full bg-[#FB7185]/45" />
                <span className="absolute right-[5px] top-[26.5px] h-[5px] w-[7.5px] rounded-full bg-[#FB7185]/45" />
              </div>
            )}

            {/* Expressive Mouth (Z: 5px) */}
            <span
              className="absolute bottom-[5px] left-1/2 transition-all duration-200"
              style={{ ...mouthStyle, transform: `${mouthStyle.transform ?? ''} translateZ(5px)` }}
            />
          </div>

          {/* Front Sculpted Hair, Caps, Bandanas & Headphones (Z: 29px) */}
          <div className="pointer-events-none absolute inset-0" style={{ transform: 'translateZ(29px)' }}>
            {renderFrontProps()}
          </div>

          {/* Mood Sweat / Escape Sparkles (Z: 36px) */}
          {mood === 'alert_sweat' && (
            <span
              className="anim-sweat-drop absolute right-[18px] top-[22px] h-[10px] w-[6px] rounded-b-full rounded-t-[2px] bg-[#38BDF8] shadow-[0_0_8px_rgba(56,189,248,0.7)]"
              style={{ transform: 'translateZ(36px)' }}
            />
          )}

          {mood === 'escaped_joy' && (
            <div className="pointer-events-none absolute inset-0" style={{ transform: 'translateZ(36px)' }}>
              <span className="anim-face-sparkle absolute left-[10px] top-[12px] h-[5px] w-[5px] rounded-full bg-[#00F0FF] shadow-[0_0_8px_#00F0FF]" />
              <span
                className="anim-face-sparkle absolute right-[10px] top-[16px] h-[4.5px] w-[4.5px] rounded-full bg-[#F8FAFC] shadow-[0_0_8px_#00F0FF]"
                style={{ animationDelay: '0.55s' }}
              />
            </div>
          )}
            </div>
          </div>
        </div>
      </div>

      {label && (
        <div className="flex flex-col items-center text-center leading-tight">
          <span className="max-w-[100px] truncate text-[11px] font-medium text-[#F8FAFC]">
            {label}
          </span>
          {sublabel && (
            <span className="max-w-[110px] truncate text-[10px] text-[#94A3B8]">
              {sublabel}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
