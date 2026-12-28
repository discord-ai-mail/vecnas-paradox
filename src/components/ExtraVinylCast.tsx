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
 * Dr. Martin Brenner ("Papa") — silver brushed hair, charcoal-navy suit,
 * glossy spectacles, holding mini dossier clipboard.
 */
export function BrennerVinyl({ size = 44, label = 'Brenner', onClick }: VinylBaseProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-interactive-actor="true"
      className="group flex cursor-pointer flex-col items-center border-0 bg-transparent p-0 transition-transform hover:-translate-y-1 focus:outline-none"
    >
      <svg viewBox="0 0 64 78" style={{ width: size, height: Math.round(size * 1.22) }} aria-hidden="true">
        <defs>
          <radialGradient id="brennerSkin" cx="34%" cy="28%" r="72%">
            <stop offset="0%" stopColor="#FFF0E4" />
            <stop offset="60%" stopColor="#F1C7AD" />
            <stop offset="100%" stopColor="#C48F70" />
          </radialGradient>
          <linearGradient id="brennerSuit" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#475569" />
            <stop offset="55%" stopColor="#1E293B" />
            <stop offset="100%" stopColor="#0F172A" />
          </linearGradient>
        </defs>
        <ellipse cx="32" cy="73" rx="16" ry="3.5" fill="#020617" opacity="0.55" />
        {/* Legs & shoes */}
        <rect x="23" y="59" width="7" height="13" rx="3" fill="#0F172A" />
        <rect x="34" y="59" width="7" height="13" rx="3" fill="#0F172A" />
        {/* Tailored dark suit torso */}
        <rect x="17" y="36" width="30" height="26" rx="9" fill="url(#brennerSuit)" stroke="#64748B" strokeWidth="0.9" />
        {/* White shirt collar & crimson tie */}
        <polygon points="27,36 37,36 32,48" fill="#F8FAFC" />
        <polygon points="30.5,38 33.5,38 34.2,52 32,56 29.8,52" fill="#991B1B" />
        {/* Mini dossier clipboard */}
        <rect x="40" y="42" width="11" height="14" rx="2" fill="#92400E" stroke="#FDE68A" strokeWidth="0.7" />
        <rect x="42" y="45" width="7" height="9" rx="1" fill="#F8FAFC" />
        {/* Sculpted vinyl head */}
        <circle cx="32" cy="23" r="15" fill="url(#brennerSkin)" />
        {/* Silver-white combed hair */}
        <path d="M17,22 C16,9 26,5 37,7 C44,9 48,15 47,22 C43,16 37,13 28,14 C22,15 19,18 17,22 Z" fill="#E2E8F0" stroke="#94A3B8" strokeWidth="0.7" />
        <path d="M23,11 C29,8 37,9 41,12" stroke="#FFFFFF" strokeWidth="1.4" strokeLinecap="round" fill="none" />
        {/* Eyes & spectacles */}
        <circle cx="26.5" cy="24" r="1.8" fill="#0F172A" />
        <circle cx="37.5" cy="24" r="1.8" fill="#0F172A" />
        <circle cx="26.5" cy="24" r="4.8" fill="rgba(186,230,253,0.16)" stroke="#CBD5E1" strokeWidth="1.1" />
        <circle cx="37.5" cy="24" r="4.8" fill="rgba(186,230,253,0.16)" stroke="#CBD5E1" strokeWidth="1.1" />
        <line x1="31.3" y1="24" x2="32.7" y2="24" stroke="#CBD5E1" strokeWidth="1.1" />
        {/* Calm firm expression */}
        <line x1="28.5" y1="31" x2="35.5" y2="31" stroke="#8B5A3C" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
      <VinylLabel text={label} accent="#CBD5E1" />
    </button>
  );
}

/**
 * Joyce Byers — layered warm brown hair, mustard/olive flannel jacket,
 * holding a glowing strand of colorful fairy lights!
 */
export function JoyceVinyl({ size = 44, label = 'Joyce', onClick }: VinylBaseProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-interactive-actor="true"
      className="group flex cursor-pointer flex-col items-center border-0 bg-transparent p-0 transition-transform hover:-translate-y-1 focus:outline-none"
    >
      <svg viewBox="0 0 64 78" style={{ width: size, height: Math.round(size * 1.22) }} aria-hidden="true">
        <defs>
          <radialGradient id="joyceSkin" cx="35%" cy="28%" r="72%">
            <stop offset="0%" stopColor="#FFF0E3" />
            <stop offset="62%" stopColor="#F4C7AA" />
            <stop offset="100%" stopColor="#C98F6F" />
          </radialGradient>
          <linearGradient id="joyceCoat" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#84A98C" />
            <stop offset="55%" stopColor="#52796F" />
            <stop offset="100%" stopColor="#2F3E46" />
          </linearGradient>
        </defs>
        <ellipse cx="32" cy="73" rx="16" ry="3.5" fill="#020617" opacity="0.52" />
        <rect x="23" y="59" width="7" height="13" rx="3" fill="#1E3A5F" />
        <rect x="34" y="59" width="7" height="13" rx="3" fill="#1E3A5F" />
        {/* Hair back */}
        <path d="M15,24 C14,10 24,6 32,6 C40,6 50,10 49,24 C50,34 46,39 42,38 L22,38 C18,39 14,34 15,24 Z" fill="#4A2C1D" />
        {/* Jacket */}
        <rect x="17" y="36" width="30" height="25" rx="9" fill="url(#joyceCoat)" stroke="#94A3B8" strokeWidth="0.6" />
        <rect x="28" y="36" width="8" height="24" rx="2" fill="#D97706" opacity="0.88" />
        {/* Glowing fairy light strand held across arms */}
        <path d="M12,46 Q32,56 52,44" stroke="#1E293B" strokeWidth="1.5" fill="none" />
        <circle cx="17" cy="49" r="3" fill="#FDE047" />
        <circle cx="27" cy="52" r="3" fill="#FB7185" />
        <circle cx="37" cy="51.5" r="3" fill="#38BDF8" />
        <circle cx="47" cy="47.5" r="3" fill="#4ADE80" />
        {/* Head */}
        <circle cx="32" cy="23" r="14" fill="url(#joyceSkin)" />
        {/* Swept bangs */}
        <path d="M18,22 C18,11 26,8 34,9 C40,10 45,14 46,21 C41,16 34,14 27,16 C22,17 20,19 18,22 Z" fill="#5C3623" />
        <path d="M23,12 C28,9 36,10 40,13" stroke="#926047" strokeWidth="1.2" strokeLinecap="round" fill="none" />
        {/* Big determined warm eyes */}
        <circle cx="27" cy="24" r="2.2" fill="#0F172A" />
        <circle cx="37" cy="24" r="2.2" fill="#0F172A" />
        <circle cx="27.8" cy="23.2" r="0.7" fill="#FFF" />
        <circle cx="37.8" cy="23.2" r="0.7" fill="#FFF" />
        <circle cx="23.5" cy="27.5" r="2.2" fill="#FDA4AF" opacity="0.55" />
        <circle cx="40.5" cy="27.5" r="2.2" fill="#FDA4AF" opacity="0.55" />
        <path d="M28,31 Q32,33.5 36,31" stroke="#8B5A3C" strokeWidth="1.4" strokeLinecap="round" fill="none" />
      </svg>
      <VinylLabel text={label} accent="#FDE68A" />
    </button>
  );
}

/**
 * Billy Hargrove — golden curly mullet, unbuttoned classic blue denim jacket,
 * white tee, cool sunglasses.
 */
export function BillyVinyl({ size = 44, label = 'Billy', onClick }: VinylBaseProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-interactive-actor="true"
      className="group flex cursor-pointer flex-col items-center border-0 bg-transparent p-0 transition-transform hover:-translate-y-1 focus:outline-none"
    >
      <svg viewBox="0 0 64 78" style={{ width: size, height: Math.round(size * 1.22) }} aria-hidden="true">
        <defs>
          <radialGradient id="billySkin" cx="35%" cy="28%" r="72%">
            <stop offset="0%" stopColor="#FEEAD8" />
            <stop offset="60%" stopColor="#F0BE9B" />
            <stop offset="100%" stopColor="#C1825B" />
          </radialGradient>
          <linearGradient id="billyDenim" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#60A5FA" />
            <stop offset="55%" stopColor="#2563EB" />
            <stop offset="100%" stopColor="#1E3A8A" />
          </linearGradient>
        </defs>
        <ellipse cx="32" cy="73" rx="16" ry="3.5" fill="#020617" opacity="0.52" />
        <rect x="23" y="59" width="7" height="13" rx="3" fill="#1E293B" />
        <rect x="34" y="59" width="7" height="13" rx="3" fill="#1E293B" />
        {/* Mullet back */}
        <path d="M16,22 C13,34 16,42 22,42 L42,42 C48,42 51,34 48,22 Z" fill="#B45309" />
        {/* Open denim jacket + white tee */}
        <rect x="17" y="36" width="30" height="25" rx="9" fill="url(#billyDenim)" stroke="#93C5FD" strokeWidth="0.7" />
        <rect x="27" y="36" width="10" height="24" rx="2" fill="#F8FAFC" />
        {/* Head */}
        <circle cx="32" cy="23" r="14" fill="url(#billySkin)" />
        {/* Wavy golden hair crown */}
        <path d="M16,22 C16,10 25,6 35,7 C44,8 49,14 48,22 C43,15 35,14 27,16 C21,17 18,19 16,22 Z" fill="#F59E0B" />
        <path d="M20,12 C27,8 37,9 43,14" stroke="#FEF08A" strokeWidth="1.5" strokeLinecap="round" fill="none" />
        {/* Cool dark sunglasses */}
        <rect x="20.5" y="19.5" width="10.5" height="6.5" rx="2" fill="#09090B" stroke="#E71D36" strokeWidth="0.8" />
        <rect x="33" y="19.5" width="10.5" height="6.5" rx="2" fill="#09090B" stroke="#E71D36" strokeWidth="0.8" />
        <line x1="31" y1="22" x2="33" y2="22" stroke="#E71D36" strokeWidth="0.9" />
        <line x1="22.5" y1="21.5" x2="25.5" y2="24" stroke="rgba(255,255,255,0.45)" strokeWidth="1" strokeLinecap="round" />
        {/* Smirk */}
        <path d="M28,31 Q33,33.5 37,29.5" stroke="#8B5A3C" strokeWidth="1.5" strokeLinecap="round" fill="none" />
      </svg>
      <VinylLabel text={label} accent="#93C5FD" />
    </button>
  );
}

/**
 * Wheeler Family Trio (Karen, Ted, Nancy) — stands right beside Mike (`CharacterAvatar`).
 */
export function WheelerFamilyVinyl({ size = 40, onClick }: { size?: number; onClick?: () => void }) {
  const h = Math.round(size * 1.2);
  return (
    <button
      type="button"
      onClick={onClick}
      data-interactive-actor="true"
      className="group flex cursor-pointer flex-col items-center border-0 bg-transparent p-0 transition-transform hover:-translate-y-1 focus:outline-none"
    >
      <div className="flex items-end -space-x-2">
        {/* Karen Wheeler */}
        <svg viewBox="0 0 56 68" style={{ width: size, height: h }} aria-hidden="true">
          <ellipse cx="28" cy="64" rx="14" ry="3" fill="#020617" opacity="0.45" />
          <path d="M12,24 C10,10 20,5 28,5 C36,5 46,10 44,24 C45,35 42,40 37,39 L19,39 C14,40 11,35 12,24 Z" fill="#EAB308" />
          <rect x="14" y="34" width="28" height="24" rx="9" fill="#F43F5E" />
          <rect x="24" y="34" width="8" height="23" rx="2" fill="#FFF1F2" />
          <circle cx="28" cy="21" r="12.5" fill="#FCD8B5" />
          <path d="M15,20 C16,10 25,7 34,9 C39,10 41,14 41,19 C35,14 24,14 15,20 Z" fill="#FACC15" />
          <circle cx="23.5" cy="22" r="1.8" fill="#0F172A" />
          <circle cx="32.5" cy="22" r="1.8" fill="#0F172A" />
          <path d="M24,28 Q28,31 32,28" stroke="#9F1239" strokeWidth="1.4" strokeLinecap="round" fill="none" />
        </svg>
        {/* Ted Wheeler */}
        <svg viewBox="0 0 56 68" style={{ width: Math.round(size * 1.04), height: Math.round(h * 1.04) }} aria-hidden="true">
          <ellipse cx="28" cy="64" rx="14" ry="3" fill="#020617" opacity="0.45" />
          <rect x="14" y="34" width="28" height="24" rx="9" fill="#1E3A8A" />
          <polygon points="24,34 32,34 28,42" fill="#F8FAFC" />
          <circle cx="28" cy="21" r="12.5" fill="#F4C7AA" />
          <path d="M15,19 C15,9 24,6 33,7 C39,8 42,13 41,19 C36,13 24,13 15,19 Z" fill="#57534E" />
          <circle cx="23.5" cy="22" r="4" fill="rgba(186,230,253,0.18)" stroke="#CBD5E1" strokeWidth="1" />
          <circle cx="32.5" cy="22" r="4" fill="rgba(186,230,253,0.18)" stroke="#CBD5E1" strokeWidth="1" />
          <circle cx="23.5" cy="22" r="1.5" fill="#0F172A" />
          <circle cx="32.5" cy="22" r="1.5" fill="#0F172A" />
          <line x1="25" y1="28.5" x2="31" y2="28.5" stroke="#78350F" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
        {/* Nancy Wheeler */}
        <svg viewBox="0 0 56 68" style={{ width: Math.round(size * 0.96), height: Math.round(h * 0.96) }} aria-hidden="true">
          <ellipse cx="28" cy="64" rx="13" ry="3" fill="#020617" opacity="0.45" />
          <path d="M13,22 C12,11 20,6 28,6 C36,6 44,11 43,22 C43,32 40,36 36,36 L20,36 C16,36 13,32 13,22 Z" fill="#7C2D12" />
          <rect x="15" y="34" width="26" height="23" rx="8" fill="#881337" />
          <circle cx="28" cy="21" r="12" fill="#FDE6D4" />
          <path d="M16,19 C17,10 25,8 33,9 C38,10 40,14 40,19 C35,14 23,14 16,19 Z" fill="#9A3412" />
          <circle cx="23.5" cy="22" r="1.8" fill="#0F172A" />
          <circle cx="32.5" cy="22" r="1.8" fill="#0F172A" />
          <path d="M24.5,27.5 Q28,30 31.5,27.5" stroke="#9A3412" strokeWidth="1.3" strokeLinecap="round" fill="none" />
        </svg>
      </div>
      <VinylLabel text="Wheelers" accent="#FDA4AF" />
    </button>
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
        {/* Long clawed arms */}
        <path d="M24,48 L12,68 L10,78" stroke="#3B232B" strokeWidth="6" strokeLinecap="round" fill="none" />
        <path d="M56,48 L68,68 L70,78" stroke="#3B232B" strokeWidth="6" strokeLinecap="round" fill="none" />
        {/* Tall legs */}
        <path d="M32,68 L28,95" stroke="#2D161E" strokeWidth="7" strokeLinecap="round" />
        <path d="M48,68 L52,95" stroke="#2D161E" strokeWidth="7" strokeLinecap="round" />
        {/* Sculpted torso */}
        <rect x="26" y="42" width="28" height="32" rx="12" fill="url(#demoBody)" stroke="#FB7185" strokeWidth="0.8" />
        {/* 5-petal unfolding crimson flower head */}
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
