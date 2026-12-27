import { useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import {
  ALL_CHARACTERS,
  CHARACTER_META,
  type AvatarMood,
  type CharacterId,
  type RoundStatus,
} from '../types/event';
import { CharacterAvatar } from './CharacterAvatar';
import {
  MindFlayerCard,
  RiftGatePortal,
  VecnaPresenceCard,
  deriveGateStateFromRound,
  type GateVisualState,
} from './UpsideDownEntities';

interface CharacterRosterShowcaseProps {
  selectedCharacter: CharacterId;
  onSelectCharacter: (charId: CharacterId) => void;
  activeRoundStatus: RoundStatus | undefined;
  tensionLevel: number;
}

const MOOD_OPTIONS: Array<[AvatarMood, string]> = [
  ['calm_focus', 'Focused'],
  ['alert_sweat', 'On edge'],
  ['panic_sprint', 'Sprinting'],
  ['cursed_critical', 'Critical'],
  ['escaped_joy', 'Escaped'],
  ['trapped_void', 'Trapped'],
];

const GATE_CONTROLS: Array<[GateVisualState, string]> = [
  ['sealed', 'Gate Sealed'],
  ['cracking', 'Cracking'],
  ['open', 'Gate Open'],
  ['paused', 'Gate Frozen'],
  ['closed', 'Gate Closed'],
];

export function CharacterRosterShowcase({
  selectedCharacter,
  onSelectCharacter,
  activeRoundStatus,
  tensionLevel,
}: CharacterRosterShowcaseProps) {
  const worldRef = useRef<HTMLElement>(null);
  const [previewMood, setPreviewMood] = useState<AvatarMood>('calm_focus');
  const [manualGateState, setManualGateState] = useState<GateVisualState | null>(null);
  const [upsideDownMode, setUpsideDownMode] = useState(true);

  const gateState = manualGateState ?? deriveGateStateFromRound(activeRoundStatus);

  const handleWorldMove = (e: PointerEvent<HTMLElement>) => {
    const el = worldRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 14;
    el.style.setProperty('--wx', `${nx.toFixed(1)}px`);
  };

  return (
    <section
      ref={worldRef}
      onPointerMove={handleWorldMove}
      style={{ '--wx': '0px' } as CSSProperties}
      className="relative overflow-hidden border-t border-white/10 transition-colors duration-700"
    >
      {/* 100% Pure CSS Interactive Upside Down vs Real World Backdrop (ZERO images) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-all duration-700"
        style={{
          background: upsideDownMode
            ? 'radial-gradient(ellipse at 50% 0%, rgba(231,29,54,0.22) 0%, rgba(20,5,12,0.92) 48%, #050508 100%)'
            : 'radial-gradient(ellipse at 50% 0%, rgba(0,240,255,0.18) 0%, rgba(10,20,36,0.92) 48%, #050508 100%)',
        }}
      />

      {/* Parallax CSS Horizon Trees & Floating Spores */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-56 overflow-hidden opacity-45">
        <div
          className="absolute inset-x-[-24px] bottom-0 flex items-end justify-around transition-transform duration-300 ease-out"
          style={{ transform: 'translateX(var(--wx))' }}
        >
          {[72, 118, 86, 146, 98, 134, 78, 160, 92, 124, 80, 142].map((h, idx) => (
            <div
              key={idx}
              className="w-2 rounded-t-full transition-colors duration-700"
              style={{
                height: `${h}px`,
                background: upsideDownMode
                  ? 'linear-gradient(180deg, #450A0A 0%, #090305 100%)'
                  : 'linear-gradient(180deg, #0F2942 0%, #050A12 100%)',
              }}
            />
          ))}
        </div>
        {[10, 22, 35, 49, 63, 76, 89].map((x, idx) => (
          <span
            key={x}
            className="anim-spore-drift absolute bottom-8 h-1.5 w-1.5 rounded-full"
            style={{
              left: `${x}%`,
              animationDelay: `${idx * 0.85}s`,
              backgroundColor: upsideDownMode ? '#FDA4AF' : '#A5F3FC',
            }}
          />
        ))}
      </div>

      <div className="relative mx-auto max-w-7xl space-y-14 px-4 py-16 sm:px-6 lg:px-8">
        {/* Section 1: Interactive Gate, Vecna, Mind Flayer & Dimension Flip */}
        <div>
          <div className="flex flex-col justify-between gap-4 border-b border-white/10 pb-5 lg:flex-row lg:items-end">
            <div>
              <p
                className={`font-mono text-xs tracking-[0.2em] ${
                  upsideDownMode ? 'text-[#E71D36]' : 'text-[#00F0FF]'
                }`}
              >
                {upsideDownMode ? 'Upside Down Dimension' : 'Real World · Hawkins'}
              </p>
              <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-[#F8FAFC] sm:text-3xl">
                Interactive Gate, Vecna &amp; Mind Flayer
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setUpsideDownMode((prev) => !prev)}
                className={`cursor-pointer whitespace-nowrap rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
                  upsideDownMode
                    ? 'border-[#E71D36]/50 bg-[#E71D36]/15 text-[#FCA5A5]'
                    : 'border-[#00F0FF]/50 bg-[#00F0FF]/15 text-[#00F0FF]'
                }`}
              >
                {upsideDownMode ? 'Switch to Real World' : 'Enter Upside Down'}
              </button>

              <div className="flex flex-wrap items-center gap-1 rounded-lg border border-white/10 bg-[#0A101A]/90 p-1">
                {GATE_CONTROLS.map(([stateId, label]) => {
                  const active = gateState === stateId;
                  return (
                    <button
                      key={stateId}
                      type="button"
                      onClick={() =>
                        setManualGateState((prev) => (prev === stateId ? null : stateId))
                      }
                      className={`cursor-pointer whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                        active
                          ? stateId === 'open' || stateId === 'closed'
                            ? 'bg-[#E71D36] text-white'
                            : stateId === 'paused'
                              ? 'bg-[#00F0FF] text-[#050508]'
                              : 'bg-[#101927] text-[#F8FAFC]'
                          : 'text-[#94A3B8] hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-12">
            {/* Interactive clickable Gate Open/Close */}
            <div className="flex flex-col justify-between gap-3 lg:col-span-4">
              <RiftGatePortal
                state={gateState}
                interactive
                onStateChange={(next) => setManualGateState(next)}
              />
              <div className="flex items-center justify-between text-xs text-[#94A3B8]">
                <span>
                  {manualGateState ? 'Manual gate control' : 'Synced to live round status'}
                </span>
                {manualGateState && (
                  <button
                    type="button"
                    onClick={() => setManualGateState(null)}
                    className="cursor-pointer font-medium text-[#00F0FF] hover:underline"
                  >
                    Reset to live
                  </button>
                )}
              </div>
            </div>

            {/* Interactive animated Vecna */}
            <div className="lg:col-span-4">
              <VecnaPresenceCard
                tensionLevel={gateState === 'open' || upsideDownMode ? Math.max(0.6, tensionLevel) : tensionLevel}
              />
            </div>

            {/* Interactive animated Mind Flayer */}
            <div className="lg:col-span-4">
              <MindFlayerCard
                tensionLevel={gateState === 'open' || upsideDownMode ? Math.max(0.65, tensionLevel) : tensionLevel}
              />
            </div>
          </div>
        </div>

        {/* Section 2: All 8 Playable Characters with Interactive Dynamic Faces */}
        <div>
          <div className="flex flex-col justify-between gap-4 border-b border-white/10 pb-5 md:flex-row md:items-end">
            <div>
              <p className="font-mono text-xs tracking-[0.2em] text-[#00F0FF]">
                Party Roster · Interactive Expressions
              </p>
              <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-[#F8FAFC] sm:text-3xl">
                All Characters
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-1 rounded-lg border border-white/10 bg-[#0A101A]/90 p-1">
              {MOOD_OPTIONS.map(([moodId, label]) => (
                <button
                  key={moodId}
                  type="button"
                  onClick={() => setPreviewMood(moodId)}
                  className={`cursor-pointer whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    previewMood === moodId
                      ? 'bg-[#101927] text-[#00F0FF]'
                      : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {ALL_CHARACTERS.map((charId) => {
              const meta = CHARACTER_META[charId];
              const isSelected = selectedCharacter === charId;
              return (
                <button
                  key={charId}
                  type="button"
                  onClick={() => {
                    onSelectCharacter(charId);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className={`group flex cursor-pointer flex-col items-center rounded-xl border p-5 text-center transition-colors ${
                    isSelected
                      ? 'border-[#00F0FF] bg-[#0A101A]'
                      : 'border-white/10 bg-[#0A101A]/85 hover:border-white/25'
                  }`}
                >
                  <CharacterAvatar
                    character={charId}
                    mood={previewMood}
                    size={76}
                    showMoodRing={isSelected}
                  />
                  <p className="mt-3 font-display text-base font-semibold text-[#F8FAFC]">
                    {charId}
                  </p>
                  <p className="text-xs font-medium" style={{ color: meta.accent }}>
                    {meta.role}
                  </p>
                  <p className="mt-1 text-xs text-[#94A3B8]">{meta.trait}</p>
                  <span
                    className={`mt-3 text-[11px] font-medium ${
                      isSelected ? 'text-[#00F0FF]' : 'text-[#64748B] group-hover:text-[#CBD5E1]'
                    }`}
                  >
                    {isSelected ? 'Selected for Check-In' : 'Select for Check-In'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
