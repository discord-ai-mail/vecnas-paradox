import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Minus, PartyPopper, Snowflake, Sparkles, Sun, Maximize2 } from 'lucide-react';
import type { CharacterId } from '../types/event';
import { CharacterAvatar } from './CharacterAvatar';
import { DemodogSprite } from './DemodogSprite';
import { SEASON_CONFIGS, SEASON_IDS, type SeasonConfig, type SeasonMode } from '../lib/seasonTheme';

interface SeasonalCharacterStripProps {
  season: SeasonConfig;
  seasonMode: SeasonMode;
  onSeasonModeChange: (mode: SeasonMode) => void;
  onTriggerBurst: () => void;
  onOpenRestView: () => void;
}

interface Roamer {
  key: string;
  character?: CharacterId;
  isDog?: boolean;
  xPct: number;
  facing: 'left' | 'right';
  minX: number;
  maxX: number;
  durationMs: number;
}

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

const MINI_QUOTES: Record<string, Record<string, string>> = {
  christmas: {
    Mike: 'Snow fight!',
    Eleven: 'Frosty Eggos!',
    Dustin: 'Merry Xmas!',
    Max: 'Cold breeze!',
    Demodog: 'Brrr!',
  },
  new_year: {
    Mike: 'Happy 2027!',
    Eleven: 'Woohoo 2027!',
    Dustin: 'Light the sky!',
    Max: 'Cheers!',
    Demodog: 'Boom!',
  },
  pongal: {
    Mike: 'Happy Pongal!',
    Eleven: 'Sweet pongal!',
    Dustin: 'Pongalo Pongal!',
    Max: 'Golden sun!',
    Demodog: 'Yum!',
  },
  hawkins: {
    Mike: 'Friends don’t lie',
    Eleven: 'Eggos?',
    Dustin: 'Over & out',
    Max: 'Keep moving',
    Demodog: 'GRRR!',
  },
};

/**
 * Compact frosted holiday mini-diorama inspired by subtle winter glass widgets.
 * Characters roam, bounce, glide, and react interactively across the dashboard bottom edge.
 */
export function SeasonalCharacterStrip({
  season,
  seasonMode,
  onSeasonModeChange,
  onTriggerBurst,
  onOpenRestView,
}: SeasonalCharacterStripProps) {
  const [minimized, setMinimized] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [hoppingKey, setHoppingKey] = useState<string | null>(null);
  const [bubble, setBubble] = useState<{ xPct: number; text: string } | null>(null);
  const bubbleTimerRef = useRef<number | null>(null);

  const [roamers, setRoamers] = useState<Roamer[]>([
    { key: 'Mike', character: 'Mike', xPct: 16, facing: 'right', minX: 10, maxX: 46, durationMs: 2800 },
    { key: 'Eleven', character: 'Eleven', xPct: 30, facing: 'right', minX: 18, maxX: 54, durationMs: 3100 },
    { key: 'Dustin', character: 'Dustin', xPct: 56, facing: 'left', minX: 42, maxX: 74, durationMs: 2600 },
    { key: 'Max', character: 'Max', xPct: 68, facing: 'left', minX: 48, maxX: 78, durationMs: 2900 },
    { key: 'Demodog', isDog: true, xPct: 88, facing: 'left', minX: 81, maxX: 93, durationMs: 2200 },
  ]);

  // Organic non-looping wandering loop for miniature strip characters
  useEffect(() => {
    if (minimized) return;
    let alive = true;
    const timers: number[] = [];

    const schedule = (key: string) => {
      const wait = rand(2100, 4200);
      const t = window.setTimeout(() => {
        if (!alive) return;
        setRoamers((prev) =>
          prev.map((r) => {
            if (r.key !== key) return r;
            const nextX = rand(r.minX, r.maxX);
            return {
              ...r,
              xPct: nextX,
              facing: nextX >= r.xPct ? 'right' : 'left',
              durationMs: Math.round(rand(2200, 3800)),
            };
          })
        );
        schedule(key);
      }, wait);
      timers.push(t);
    };

    roamers.forEach((r) => schedule(r.key));
    return () => {
      alive = false;
      timers.forEach((t) => window.clearTimeout(t));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [minimized]);

  useEffect(() => {
    return () => {
      if (bubbleTimerRef.current !== null) window.clearTimeout(bubbleTimerRef.current);
    };
  }, []);

  const handleActorClick = (roamer: Roamer) => {
    setHoppingKey(roamer.key);
    window.setTimeout(() => setHoppingKey((c) => (c === roamer.key ? null : c)), 480);
    const text = MINI_QUOTES[season.id]?.[roamer.key] || season.shortGreeting;
    setBubble({ xPct: roamer.xPct, text });
    if (bubbleTimerRef.current !== null) window.clearTimeout(bubbleTimerRef.current);
    bubbleTimerRef.current = window.setTimeout(() => setBubble(null), 1600);
    onTriggerBurst();
  };

  const seasonActionIcon =
    season.id === 'christmas' ? (
      <Snowflake className="h-3.5 w-3.5" />
    ) : season.id === 'new_year' ? (
      <PartyPopper className="h-3.5 w-3.5" />
    ) : season.id === 'pongal' ? (
      <Sun className="h-3.5 w-3.5" />
    ) : (
      <Sparkles className="h-3.5 w-3.5" />
    );

  const seasonActionLabel =
    season.id === 'christmas'
      ? 'Snow'
      : season.id === 'new_year'
        ? '2027'
        : season.id === 'pongal'
          ? 'Pongal'
          : 'Spark';

  if (minimized) {
    return (
      <div className="fixed bottom-4 left-4 z-30 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setMinimized(false)}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/20 bg-[#071525]/85 px-3 py-1.5 font-mono text-[10px] font-semibold tracking-wider text-[#F0F9FF] shadow-[0_8px_24px_rgba(0,0,0,0.45)] backdrop-blur-md transition-colors hover:border-white/40"
          style={{ color: season.accent }}
          title="Show seasonal characters"
        >
          {seasonActionIcon}
          <span>{season.label}</span>
        </button>
      </div>
    );
  }

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-3.5 z-30 hidden justify-center px-4 md:flex">
      <div
        className="pointer-events-auto relative flex h-[62px] w-full max-w-[680px] items-end rounded-2xl border px-3 shadow-[0_12px_36px_rgba(0,0,0,0.52)] backdrop-blur-xl transition-all duration-700"
        style={{
          borderColor: `${season.accent}44`,
          background:
            season.id === 'christmas'
              ? 'linear-gradient(135deg, rgba(16,42,72,0.72) 0%, rgba(10,25,44,0.68) 55%, rgba(28,12,24,0.66) 100%)'
              : season.id === 'new_year'
                ? 'linear-gradient(135deg, rgba(30,27,75,0.76) 0%, rgba(15,23,42,0.72) 60%, rgba(35,15,30,0.68) 100%)'
                : season.id === 'pongal'
                  ? 'linear-gradient(135deg, rgba(120,53,15,0.68) 0%, rgba(67,20,7,0.72) 60%, rgba(28,12,8,0.72) 100%)'
                  : 'linear-gradient(135deg, rgba(10,22,36,0.74) 0%, rgba(12,18,30,0.72) 60%, rgba(26,8,16,0.68) 100%)',
          boxShadow: `inset 0 0 28px ${season.accent}26, 0 12px 32px rgba(0,0,0,0.45)`,
        }}
      >
        {/* Delicate corner frost crystals inside the glass strip (Christmas) */}
        {season.hasFrostWeb && (
          <svg
            viewBox="0 0 680 62"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full rounded-2xl opacity-55"
            aria-hidden="true"
          >
            <path d="M0 44 L36 16 L76 0 M0 20 L26 8 L46 0" stroke="rgba(224,242,254,0.6)" strokeWidth="0.9" fill="none" />
            <path d="M680 42 L642 16 L602 0 M680 18 L652 6 L632 0" stroke="rgba(224,242,254,0.5)" strokeWidth="0.9" fill="none" />
          </svg>
        )}

        {/* Glossy horizon floor line */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-1.5 left-3 right-3 h-[1.5px] rounded-full opacity-65"
          style={{
            background: `linear-gradient(90deg, ${season.accent} 0%, #FFFBEB 50%, #E71D36 100%)`,
          }}
        />

        {/* Mini dimensional rift divider inside strip */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-1.5 top-2 left-[79%] w-[2px] -translate-x-1/2 opacity-75"
          style={{
            background: 'linear-gradient(180deg, transparent 0%, #00F0FF 45%, #E71D36 100%)',
            boxShadow: '0 0 10px rgba(231,29,54,0.7)',
          }}
        />

        {/* Tiny floating speech bubble */}
        {bubble && (
          <div
            className="pointer-events-none absolute -top-7 z-30 -translate-x-1/2 whitespace-nowrap rounded-full border bg-[#050c17]/95 px-2.5 py-0.5 font-mono text-[9px] font-bold shadow-lg"
            style={{
              left: `${bubble.xPct}%`,
              color: season.accent,
              borderColor: `${season.accent}66`,
            }}
          >
            {bubble.text}
          </div>
        )}

        {/* Left compact seasonal landmark (Glowing Lab / Pine Tree / Pongal Pot / 2027 Badge) */}
        <div className="pointer-events-none absolute bottom-2 left-3 z-10 flex items-center gap-1.5">
          {season.id === 'christmas' && (
            <svg viewBox="0 0 28 36" className="h-9 w-7" aria-hidden="true">
              <polygon points="14,2 25,18 3,18" fill="#15803D" />
              <polygon points="14,9 27,27 1,27" fill="#166534" />
              <rect x="11" y="27" width="6" height="6" rx="1" fill="#78350F" />
              <circle cx="14" cy="4" r="2.2" fill="#FDE047" />
              <circle cx="10" cy="18" r="1.6" fill="#FB7185" className="anim-season-bulb" />
              <circle cx="18" cy="22" r="1.6" fill="#7DD3FC" className="anim-season-bulb" />
            </svg>
          )}
          {season.id === 'new_year' && (
            <span
              className="rounded-md border border-[#FDE047]/40 bg-[#1E1B4B]/80 px-1.5 py-0.5 font-display text-xs font-bold tracking-wider text-[#FDE047]"
              style={{ boxShadow: '0 0 12px rgba(253,224,71,0.28)' }}
            >
              2027
            </span>
          )}
          {season.id === 'pongal' && (
            <svg viewBox="0 0 36 32" className="h-8 w-9" aria-hidden="true">
              <path d="M9,12 Q18,3 27,12 Q28,17 22,17 Q18,14 14,17 Q8,17 9,12 Z" fill="#FFFBEB" />
              <ellipse cx="18" cy="21" rx="11" ry="9" fill="#B45309" stroke="#FDE68A" strokeWidth="1" />
              <path d="M8,20 Q18,25 28,20" stroke="#FDE047" strokeWidth="1.6" fill="none" />
            </svg>
          )}
          {season.id === 'hawkins' && (
            <svg viewBox="0 0 32 30" className="h-7 w-8 opacity-85" aria-hidden="true">
              <rect x="4" y="12" width="24" height="16" rx="2" fill="#1E293B" stroke="#475569" strokeWidth="1" />
              <path d="M9,12 C9,4 23,4 23,12 Z" fill="#334155" stroke="#64748B" strokeWidth="1" />
              <rect x="9" y="17" width="4" height="5" fill="#FDE68A" />
              <rect x="19" y="17" width="4" height="5" fill="#00F0FF" />
            </svg>
          )}
        </div>

        {/* Playfully roaming & jumping miniature characters inside the dashboard strip */}
        <div className="pointer-events-none absolute inset-x-0 bottom-[7px] h-12">
          {roamers.map((r) => {
            const wrapperClass =
              'pointer-events-auto absolute bottom-0 -translate-x-1/2';
            const wrapperStyle = {
              left: `${r.xPct}%`,
              transition: `left ${r.durationMs}ms cubic-bezier(0.22, 1, 0.36, 1)`,
            };
            const innerClass = `${hoppingKey === r.key ? 'anim-face-pop' : 'anim-season-walk'}`;
            const innerStyle = {
              animationDelay: `${(r.xPct % 7) * 0.14}s`,
              transform: r.facing === 'left' && !r.isDog ? 'scaleX(-1)' : undefined,
            };

            if (r.isDog) {
              return (
                <div key={r.key} className={wrapperClass} style={wrapperStyle}>
                  <div className={innerClass} style={innerStyle}>
                    <DemodogSprite
                      state="chasing"
                      size={26}
                      facing={r.facing}
                      onClick={() => handleActorClick(r)}
                    />
                  </div>
                </div>
              );
            }

            return (
              <button
                key={r.key}
                type="button"
                onClick={() => handleActorClick(r)}
                className={`${wrapperClass} cursor-pointer border-0 bg-transparent p-0 focus:outline-none`}
                style={wrapperStyle}
                title={`${r.key} — click to play!`}
              >
                <div className={innerClass} style={innerStyle}>
                  {r.character && (
                    <CharacterAvatar
                      character={r.character}
                      mood={r.character === 'Eleven' || r.character === 'Dustin' ? 'escaped_joy' : 'calm_focus'}
                      size={26}
                      interactive
                    />
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Clean compact top-edge holiday controls */}
        <div className="absolute -top-3.5 right-3 z-20 flex items-center gap-1">
          <button
            type="button"
            onClick={onTriggerBurst}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-white/20 bg-[#071322]/90 px-2.5 py-0.5 font-mono text-[9px] font-semibold text-[#F8FAFC] shadow-md backdrop-blur-md transition-transform hover:scale-105"
            style={{ color: season.accent, borderColor: `${season.accent}55` }}
            title={`Trigger ${season.label} effect`}
          >
            {seasonActionIcon}
            <span>{seasonActionLabel}</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-white/20 bg-[#071322]/90 px-2 py-0.5 font-mono text-[9px] font-medium text-[#CBD5E1] shadow-md backdrop-blur-md transition-colors hover:text-white"
              title="Switch season"
            >
              <span>{seasonMode === 'auto' ? 'Auto' : season.label}</span>
              <ChevronDown className="h-2.5 w-2.5" />
            </button>
            {menuOpen && (
              <div className="absolute bottom-6 right-0 z-40 flex min-w-[118px] flex-col gap-0.5 rounded-xl border border-white/15 bg-[#050c17]/95 p-1 shadow-xl backdrop-blur-xl">
                <button
                  type="button"
                  onClick={() => {
                    onSeasonModeChange('auto');
                    setMenuOpen(false);
                  }}
                  className={`cursor-pointer rounded-lg px-2.5 py-1.5 text-left font-mono text-[10px] transition-colors ${
                    seasonMode === 'auto' ? 'bg-white/15 text-white' : 'text-[#94A3B8] hover:bg-white/10 hover:text-white'
                  }`}
                >
                  Auto (Date)
                </button>
                {SEASON_IDS.map((sid) => {
                  const cfg = SEASON_CONFIGS[sid];
                  const active = seasonMode === sid;
                  return (
                    <button
                      key={sid}
                      type="button"
                      onClick={() => {
                        onSeasonModeChange(sid);
                        setMenuOpen(false);
                      }}
                      className={`cursor-pointer rounded-lg px-2.5 py-1.5 text-left font-mono text-[10px] transition-colors ${
                        active ? 'bg-white/15 text-white' : 'text-[#94A3B8] hover:bg-white/10 hover:text-white'
                      }`}
                      style={active ? { color: cfg.accent } : undefined}
                    >
                      {cfg.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenRestView}
            className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border border-white/20 bg-[#071322]/90 text-[#CBD5E1] shadow-md backdrop-blur-md transition-colors hover:text-white"
            title="Expand full seasonal scene"
            aria-label="Expand full seasonal scene"
          >
            <Maximize2 className="h-2.5 w-2.5" />
          </button>

          <button
            type="button"
            onClick={() => setMinimized(true)}
            className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-full border border-white/20 bg-[#071322]/90 text-[#CBD5E1] shadow-md backdrop-blur-md transition-colors hover:text-white"
            title="Hide seasonal strip"
            aria-label="Hide seasonal strip"
          >
            <Minus className="h-2.5 w-2.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
