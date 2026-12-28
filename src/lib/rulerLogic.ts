import type { ParticipantSession } from '../types/event';
import type { GateVisualState } from '../components/UpsideDownEntities';

export type RulerWinner = 'vecna' | 'demodog' | 'characters' | 'awaiting';

export interface RulerVerdict {
  winner: RulerWinner;
  label: string;
  subtitle: string;
  accent: string;
  total: number;
  escaped: number;
  trapped: number;
  activeUnresolved: number;
  demodogCount: number;
  isFinal: boolean;
  vecnaThreshold: number;
  demodogTieAt: number | null;
  charactersThreshold: number;
}

/**
 * Dynamic majority ruler rule:
 * - For N participants (example N = 10):
 *   - 6+ trapped (trapped > escaped) => Vecna rules
 *   - 5 trapped / 5 escaped (trapped === escaped) => Demodogs win
 *   - 4 or fewer trapped (escaped > trapped) => Submitted characters win
 */
export function computeRulerVerdict(
  sessions: ParticipantSession[],
  gateState: GateVisualState
): RulerVerdict {
  const total = sessions.length;
  if (total === 0) {
    return {
      winner: 'awaiting',
      label: 'Awaiting Pack',
      subtitle: 'Demodogs release automatically as participants enter',
      accent: '#94A3B8',
      total: 0,
      escaped: 0,
      trapped: 0,
      activeUnresolved: 0,
      demodogCount: 0,
      isFinal: false,
      vecnaThreshold: 1,
      demodogTieAt: null,
      charactersThreshold: 1,
    };
  }

  const escaped = sessions.filter((s) => s.escape_status === 'escaped_real_world').length;
  const trappedFinal = sessions.filter((s) => s.escape_status === 'trapped_upside_down').length;
  const isClosed = gateState === 'closed';
  const trapped = isClosed ? total - escaped : trappedFinal;
  const activeUnresolved = Math.max(0, total - escaped - trapped);

  // Projected/live unsubmitted count decides the live tide; final count locks when gate closes
  // or when every single participant has either escaped or been permanently trapped.
  const effectiveTrapped = isClosed ? total - escaped : total - escaped;
  const isFinal = isClosed || activeUnresolved === 0;

  const isEven = total % 2 === 0;
  const vecnaThreshold = Math.floor(total / 2) + 1;
  const demodogTieAt = isEven ? total / 2 : null;
  const charactersThreshold = Math.floor(total / 2) + 1;

  if (effectiveTrapped > escaped) {
    return {
      winner: 'vecna',
      label: isFinal ? 'Vecna Rules the Rift' : 'Vecna Leads the Hunt',
      subtitle: isFinal
        ? `${effectiveTrapped} of ${total} trapped — Mind Flayer claims majority`
        : `${effectiveTrapped} still inside vs ${escaped} escaped`,
      accent: '#E71D36',
      total,
      escaped,
      trapped,
      activeUnresolved,
      demodogCount: total,
      isFinal,
      vecnaThreshold,
      demodogTieAt,
      charactersThreshold,
    };
  }

  if (effectiveTrapped === escaped) {
    return {
      winner: 'demodog',
      label: isFinal ? 'Demodog Pack Wins' : 'Demodog Deadlock',
      subtitle: isFinal
        ? `Exact split (${effectiveTrapped} trapped · ${escaped} escaped)`
        : `Deadlocked at ${escaped}–${effectiveTrapped} — pack holds the line`,
      accent: '#F59E0B',
      total,
      escaped,
      trapped,
      activeUnresolved,
      demodogCount: total,
      isFinal,
      vecnaThreshold,
      demodogTieAt,
      charactersThreshold,
    };
  }

  return {
    winner: 'characters',
    label: isFinal ? 'Survivors Win!' : 'Characters Breaking Free',
    subtitle: isFinal
      ? `${escaped} of ${total} submitted & escaped to the Real World`
      : `${escaped} escaped vs ${effectiveTrapped} remaining inside`,
    accent: '#00F0FF',
    total,
    escaped,
    trapped,
    activeUnresolved,
    demodogCount: total,
    isFinal,
    vecnaThreshold,
    demodogTieAt,
    charactersThreshold,
  };
}
