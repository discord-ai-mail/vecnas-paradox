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
 * Dynamic majority ruler rule (based strictly on total N participants):
 * - Trapped/captured > N / 2  => Vecna rules
 * - Trapped/captured === N / 2 => Demogorgon & Demodog win
 * - Trapped/captured < N / 2  => Real World Win (participants win)
 *
 * While a round is still live, only players actually trapped count toward Vecna's captures
 * so active runners aren't falsely marked as captured before time expires.
 * Once the gate closes, every unsubmitted participant becomes permanently trapped.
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
  const isFinal = isClosed || activeUnresolved === 0;

  const half = total / 2;
  const isEven = total % 2 === 0;
  const vecnaThreshold = Math.floor(half) + 1;
  const demodogTieAt = isEven ? half : null;
  const charactersThreshold = isEven ? half + 1 : Math.ceil(half);

  // 1) Vecna captured STRICT majority (> half of total participants)
  if (trapped > half) {
    return {
      winner: 'vecna',
      label: isFinal ? 'Vecna Rules the Rift' : 'Vecna Majority',
      subtitle: isFinal
        ? `${trapped} of ${total} captured — Mind Flayer claims majority`
        : `${trapped} of ${total} captured · ${activeUnresolved} still racing`,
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

  // 2) Exact half captured === N / 2 => Demogorgon & Demodog
  if (trapped === half) {
    return {
      winner: 'demodog',
      label: 'Demogorgon & Demodog',
      subtitle: isFinal
        ? `Exact split (${trapped} captured · ${escaped} escaped)`
        : `${trapped} of ${total} captured — exact halfway clash`,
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

  // 3) Less than half captured (< N / 2) => Real World Win
  return {
    winner: 'characters',
    label: 'Real World Win',
    subtitle: isFinal
      ? `${escaped} of ${total} escaped · ${trapped} captured`
      : `${escaped} escaped · ${trapped} captured · ${activeUnresolved} racing`,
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
