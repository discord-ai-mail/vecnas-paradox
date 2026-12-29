/** Shared Hawkins visual language for Vecna's Paradox. */
export const HAWKINS_THEME = {
  colors: {
    void: '#050508', midnight: '#080d16', surface: '#0c1420', elevated: '#121d2b',
    text: '#f4f6fa', muted: '#9aa8b8', crimson: '#e11d36', crimsonGlow: '#ff304f',
    amber: '#e8a23a', cyan: '#42d9e8', forest: '#172a25',
  },
  effects: {
    dangerGlow: '0 0 24px rgba(225, 29, 54, 0.22)',
    safeGlow: '0 0 22px rgba(66, 217, 232, 0.18)',
    panelBorder: '1px solid rgba(148, 163, 184, 0.16)',
  },
} as const;

export type HawkinsVisualState = 'waiting' | 'approaching' | 'live' | 'critical' | 'escaped' | 'trapped' | 'closed';
export interface HawkinsVisualInput {
  tensionLevel?: number;
  roundStatus?: 'scheduled' | 'live' | 'paused' | 'closed' | string;
  escapeStatus?: 'in_lobby' | 'running' | 'escaped_real_world' | 'trapped_upside_down' | string;
}

/** Presentation only; never use this state mapper for authorization. */
export function deriveHawkinsVisualState(input: HawkinsVisualInput): HawkinsVisualState {
  const tension = Math.max(0, Math.min(1, input.tensionLevel ?? 0));
  if (input.escapeStatus === 'escaped_real_world') return 'escaped';
  if (input.escapeStatus === 'trapped_upside_down') return 'trapped';
  if (input.roundStatus === 'closed') return 'closed';
  if (input.roundStatus === 'live' && tension >= 0.82) return 'critical';
  if (input.roundStatus === 'live') return 'live';
  if (input.roundStatus === 'paused') return 'approaching';
  if (tension >= 0.35) return 'approaching';
  return 'waiting';
}
export const HAWKINS_STATE_TOKENS: Record<HawkinsVisualState, { accent: string; intensity: number; label: string }> = {
  waiting: { accent: HAWKINS_THEME.colors.cyan, intensity: 0.16, label: 'AWAITING SIGNAL' },
  approaching: { accent: HAWKINS_THEME.colors.amber, intensity: 0.34, label: 'RIFT ACTIVITY' },
  live: { accent: HAWKINS_THEME.colors.amber, intensity: 0.56, label: 'GATE OPEN' },
  critical: { accent: HAWKINS_THEME.colors.crimson, intensity: 0.92, label: 'CRITICAL TENSION' },
  escaped: { accent: HAWKINS_THEME.colors.cyan, intensity: 0.28, label: 'ESCAPED' },
  trapped: { accent: HAWKINS_THEME.colors.crimson, intensity: 0.72, label: 'TRAPPED' },
  closed: { accent: '#718096', intensity: 0.12, label: 'GATE CLOSED' },
};
