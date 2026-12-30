interface VinylBaseProps {
  size?: number;
  label?: string;
  onClick?: () => void;
}

function VinylLabel({ text, accent = '#E2E8F0' }: { text?: string; accent?: string }) {
  if (!text) return null;
  return (
    <span
      className="mt-0.5 whitespace-nowrap rounded-full bg-[#050a14]/75 px-1.5 py-[1px] font-mono text-[8px] font-semibold tracking-wider backdrop-blur-sm"
      style={{ color: accent }}
    >
      {text}
    </span>
  );
}

/**
 * Full stylized glossy vinyl Demogorgon standing in the Upside Down side.
 */
export function DemogorgonVinyl({ size = 62, label = 'Demogorgon', onClick }: VinylBaseProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-interactive-actor="true"
      className="group flex cursor-pointer flex-col items-center border-0 bg-transparent p-0 transition-transform hover:scale-105 focus:outline-none"
    >
      <svg
        viewBox="0 0 80 104"
        style={{
          width: size,
          height: Math.round(size * 1.3),
          filter: 'drop-shadow(0 0 12px rgba(231,29,54,0.55))',
        }}
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="demoBody" cx="38%" cy="28%" r="72%">
            <stop offset="0%" stopColor="#644A52" />
            <stop offset="55%" stopColor="#3B232B" />
            <stop offset="100%" stopColor="#1A0B11" />
          </radialGradient>
        </defs>
        <ellipse cx="40" cy="98" rx="22" ry="4.5" fill="#020617" opacity="0.7" />
        <path d="M24,48 L12,68 L10,78" stroke="#3B232B" strokeWidth="6" strokeLinecap="round" fill="none" />
        <path d="M56,48 L68,68 L70,78" stroke="#3B232B" strokeWidth="6" strokeLinecap="round" fill="none" />
        <path d="M32,68 L28,95" stroke="#2D161E" strokeWidth="7" strokeLinecap="round" />
        <path d="M48,68 L52,95" stroke="#2D161E" strokeWidth="7" strokeLinecap="round" />
        <rect x="26" y="42" width="28" height="32" rx="12" fill="url(#demoBody)" stroke="#FB7185" strokeWidth="0.8" />
        <g transform="translate(40, 27)">
          <path d="M0,-6 C-6,-22 6,-22 0,-6 Z" fill="#991B1B" stroke="#FECDD3" strokeWidth="0.8" />
          <path d="M-4,-4 C-18,-18 -24,-2 -7,2 Z" fill="#881337" stroke="#FDA4AF" strokeWidth="0.8" />
          <path d="M4,-4 C18,-18 24,-2 7,2 Z" fill="#881337" stroke="#FDA4AF" strokeWidth="0.8" />
          <path d="M-5,4 C-18,16 -8,24 -1,9 Z" fill="#7F1D1D" stroke="#FDA4AF" strokeWidth="0.8" />
          <path d="M5,4 C18,16 8,24 1,9 Z" fill="#7F1D1D" stroke="#FDA4AF" strokeWidth="0.8" />
          <ellipse cx="0" cy="1" rx="8.5" ry="9" fill="#E71D36" />
          <ellipse cx="0" cy="1" rx="4.5" ry="5" fill="#450A0A" />
          <circle cx="0" cy="1" r="2.2" fill="#FDE68A" opacity="0.85" />
        </g>
      </svg>
      <VinylLabel text={label} accent="#FDA4AF" />
    </button>
  );
}
