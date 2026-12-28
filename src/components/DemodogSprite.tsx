export type DemodogState =
  | 'released'
  | 'chasing'
  | 'capturing'
  | 'hauling'
  | 'guarding'
  | 'retreating';

interface DemodogSpriteProps {
  state: DemodogState;
  size?: number;
  facing?: 'left' | 'right';
  label?: string;
  onClick?: () => void;
}

/**
 * Compact stylized SVG Demodog pack hunter for the live stage chase track.
 * Features articulated bounding legs, petal-jaw head that opens while pouncing,
 * crimson core glow, and crisp stun recoil when a character escapes via submission.
 */
export function DemodogSprite({
  state,
  size = 34,
  facing = 'right',
  label,
  onClick,
}: DemodogSpriteProps) {
  const isFierce = state === 'capturing' || state === 'hauling';
  const isRetreating = state === 'retreating';
  const isChasing = state === 'chasing' || state === 'released';

  const bodyAnimClass = isRetreating
    ? 'anim-dog-recoil'
    : isChasing
      ? 'anim-dog-bound'
      : isFierce
        ? 'anim-dog-lunge'
        : 'anim-bob';

  const glowColor = isRetreating
    ? 'rgba(0,240,255,0.55)'
    : isFierce
      ? 'rgba(231,29,54,0.85)'
      : 'rgba(231,29,54,0.45)';

  return (
    <button
      type="button"
      onClick={onClick}
      title={label ? `${label} — click to pounce` : 'Demodog — click to pounce'}
      aria-label={label || 'Demodog'}
      className="group relative flex cursor-pointer flex-col items-center border-0 bg-transparent p-0 focus:outline-none"
    >
      <div
        className={`relative flex items-center justify-center transition-transform duration-300 ${bodyAnimClass}`}
        style={{
          width: size,
          height: Math.round(size * 0.72),
          transform: facing === 'left' ? 'scaleX(-1)' : undefined,
          filter: `drop-shadow(0 0 ${isFierce ? 9 : 5}px ${glowColor})`,
        }}
      >
        <svg viewBox="0 0 64 46" className="h-full w-full overflow-visible" aria-hidden="true">
          {/* Back leg */}
          <path
            d="M14,27 L8,38 L12,42"
            fill="none"
            stroke="#3B1018"
            strokeWidth="4.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={isChasing ? 'anim-dog-leg-b' : ''}
          />
          {/* Tail whip */}
          <path
            d="M12,21 Q3,17 2,10"
            fill="none"
            stroke="#4A121C"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          {/* Sleek muscular hound torso */}
          <path
            d="M11,22 C16,14 31,13 42,18 C45,20 45,27 38,29 C28,31 15,31 11,26 Z"
            fill={isRetreating ? '#1E293B' : '#2D0F16'}
            stroke={isRetreating ? '#38BDF8' : '#E71D36'}
            strokeWidth="1.2"
          />
          {/* Spine ridge highlights */}
          <path
            d="M16,17 Q28,13 38,18"
            fill="none"
            stroke={isRetreating ? '#7DD3FC' : '#FB7185'}
            strokeWidth="1.2"
            opacity="0.7"
          />
          {/* Far front leg */}
          <path
            d="M36,26 L44,37 L49,40"
            fill="none"
            stroke="#24090F"
            strokeWidth="3.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={isChasing ? 'anim-dog-leg-b' : ''}
          />
          {/* Near hind leg */}
          <path
            d="M19,27 L16,38 L22,42"
            fill="none"
            stroke="#591722"
            strokeWidth="4.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={isChasing ? 'anim-dog-leg-a' : ''}
          />
          {/* Near front pouncing leg */}
          <path
            d="M33,26 L38,37 L44,41"
            fill="none"
            stroke="#591722"
            strokeWidth="4.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={isChasing ? 'anim-dog-leg-a' : ''}
          />
          {/* Iconic Demodog Flower-Petal Maw Head */}
          <g transform="translate(46, 19)" className={isFierce ? 'anim-dog-jaw' : ''}>
            {/* Back petals */}
            <path
              d="M0,-2 C5,-11 14,-11 15,-4 C9,-2 5,-1 0,-2 Z"
              fill={isRetreating ? '#334155' : '#6B1322'}
            />
            <path
              d="M0,2 C6,11 14,10 15,3 C9,2 5,1 0,2 Z"
              fill={isRetreating ? '#334155' : '#6B1322'}
            />
            {/* Top petal */}
            <path
              d="M-2,-3 C2,-14 11,-15 14,-7 C8,-4 3,-2 -2,-3 Z"
              fill={isRetreating ? '#475569' : '#991B1B'}
              stroke={isRetreating ? '#7DD3FC' : '#FCA5A5'}
              strokeWidth="0.8"
            />
            {/* Bottom petal */}
            <path
              d="M-2,3 C2,14 11,15 14,7 C8,4 3,2 -2,3 Z"
              fill={isRetreating ? '#475569' : '#991B1B'}
              stroke={isRetreating ? '#7DD3FC' : '#FCA5A5'}
              strokeWidth="0.8"
            />
            {/* Inner glowing maw */}
            <ellipse
              cx="5"
              cy="0"
              rx={isFierce ? 5.6 : 3.8}
              ry={isFierce ? 4.8 : 3}
              fill={isRetreating ? '#0EA5E9' : '#E71D36'}
            />
            <ellipse
              cx="5.5"
              cy="0"
              rx={isFierce ? 2.8 : 1.7}
              ry={isFierce ? 2.4 : 1.3}
              fill={isRetreating ? '#E0F2FE' : '#FDE68A'}
            />
          </g>
        </svg>
      </div>
      {label && (
        <span
          className={`mt-0.5 whitespace-nowrap font-mono text-[8px] font-semibold uppercase tracking-wider ${
            isRetreating
              ? 'text-[#7DD3FC]'
              : isFierce
                ? 'text-[#FCA5A5]'
                : 'text-[#E71D36]/80'
          }`}
        >
          {label}
        </span>
      )}
    </button>
  );
}
