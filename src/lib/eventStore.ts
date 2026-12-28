import { isEventSupabaseConfigured } from './config';
import { getEventClient } from './supabaseClients';
import { makeId } from './formatters';
import { ALL_CHARACTERS } from '../types/event';
import type {
  CharacterId,
  EventRound,
  IncidentCategory,
  IncidentEvent,
  ParticipantSession,
  RoundQuestion,
  RosterEntry,
  RuntimeConfig,
  SubmissionRecord,
} from '../types/event';

export function normalizeCharacter(value: unknown): CharacterId {
  if (typeof value === 'string') {
    const match = ALL_CHARACTERS.find((c) => c.toLowerCase() === value.trim().toLowerCase());
    if (match) return match;
  }
  return 'Eleven';
}

export function normalizeSessionRow(s: Partial<ParticipantSession>): ParticipantSession {
  return {
    ...(s as ParticipantSession),
    avatar_character: normalizeCharacter(s.avatar_character),
    current_q_index: typeof s.current_q_index === 'number' ? s.current_q_index : 0,
    answered_count:
      typeof s.answered_count === 'number'
        ? s.answered_count
        : typeof s.current_q_index === 'number'
          ? s.current_q_index
          : 0,
    idle_hesitation: Boolean(s.idle_hesitation),
  };
}

export function parseTeamMembers(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((m) => String(m ?? '').trim()).filter(Boolean);
  }
  if (typeof raw === 'string') {
    let candidate = raw.trim();
    if (!candidate) return [];
    // Handle single- or double-encoded JSON arrays from Supabase text/jsonb columns
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (candidate.startsWith('[') || candidate.startsWith('"[')) {
        try {
          const parsed: unknown = JSON.parse(candidate);
          if (Array.isArray(parsed)) {
            return parsed.map((m) => String(m ?? '').trim()).filter(Boolean);
          }
          if (typeof parsed === 'string') {
            candidate = parsed.trim();
            continue;
          }
        } catch {
          break;
        }
      }
      break;
    }
    if (candidate.startsWith('{') && candidate.endsWith('}')) {
      return candidate
        .slice(1, -1)
        .split(',')
        .map((m) => m.trim().replace(/^"(.*)"$/, '$1').trim())
        .filter(Boolean);
    }
    return candidate
      .split(',')
      .map((m) => m.trim())
      .filter(Boolean);
  }
  return [];
}

export function normalizeRosterEntry(raw: Partial<RosterEntry>): RosterEntry {
  const upperSource = String(raw.source_type ?? 'ONLINE').trim().toUpperCase();
  const sourceType = upperSource === 'ONSPOT' || upperSource === 'GFORM' ? 'ONSPOT' : 'ONLINE';
  return {
    id: String(raw.id ?? ''),
    reg_ref: String(raw.reg_ref ?? '').trim(),
    source_type: sourceType,
    display_name: String(raw.display_name ?? '').trim(),
    email: raw.email ? String(raw.email).trim() : null,
    college: raw.college ? String(raw.college).trim() : null,
    department: raw.department ? String(raw.department).trim() : null,
    team_members: parseTeamMembers(raw.team_members),
    synced_at: raw.synced_at || undefined,
  };
}

/**
 * Dynamically selects the most relevant active round:
 * 1. Highest-numbered `live` round (so launching Round 2 immediately takes focus)
 * 2. Highest-numbered `paused` round
 * 3. First `scheduled` round (if Round 1 is already `closed`)
 * 4. Fallback to first round
 */
export function pickPreferredRound(rounds: EventRound[]): EventRound | undefined {
  if (rounds.length === 0) return undefined;
  const live = [...rounds]
    .filter((r) => r.status === 'live')
    .sort((a, b) => b.round_number - a.round_number);
  if (live.length > 0) return live[0];

  const paused = [...rounds]
    .filter((r) => r.status === 'paused')
    .sort((a, b) => b.round_number - a.round_number);
  if (paused.length > 0) return paused[0];

  const scheduled = [...rounds]
    .filter((r) => r.status === 'scheduled')
    .sort((a, b) => a.round_number - b.round_number);
  if (scheduled.length > 0) return scheduled[0];

  return rounds[rounds.length - 1];
}

export type RoundAccessKind =
  | 'live'
  | 'paused'
  | 'scheduled_countdown'
  | 'scheduled_waiting'
  | 'closed';

export interface RoundAccessInfo {
  kind: RoundAccessKind;
  secondsUntilStart: number;
  secondsRemaining: number;
  scheduledAtIso: string | null;
  canEnterNew: boolean;
  shortLabel: string;
  detailLabel: string;
}

/**
 * Dynamic, single-source-of-truth access state for any round (Round 1, Round 2, etc.)
 * based on authoritative server status, scheduled start_time, end_time, and nowMs.
 */
export function getRoundAccessState(
  round: EventRound | undefined,
  nowMs: number
): RoundAccessInfo {
  if (!round) {
    return {
      kind: 'scheduled_waiting',
      secondsUntilStart: 0,
      secondsRemaining: 0,
      scheduledAtIso: null,
      canEnterNew: false,
      shortLabel: 'Not Available',
      detailLabel: 'No round is configured right now.',
    };
  }

  if (round.status === 'closed') {
    return {
      kind: 'closed',
      secondsUntilStart: 0,
      secondsRemaining: 0,
      scheduledAtIso: round.start_time,
      canEnterNew: false,
      shortLabel: 'Rift Closed',
      detailLabel: `Round ${round.round_number} has already ended.`,
    };
  }

  if (round.status === 'live') {
    if (round.end_time) {
      const endMs = new Date(round.end_time).getTime();
      if (!Number.isNaN(endMs) && nowMs >= endMs) {
        return {
          kind: 'closed',
          secondsUntilStart: 0,
          secondsRemaining: 0,
          scheduledAtIso: round.start_time,
          canEnterNew: false,
          shortLabel: 'Rift Closed',
          detailLabel: `Round ${round.round_number} time expired and the rift closed.`,
        };
      }
      const rem = !Number.isNaN(endMs)
        ? Math.max(0, Math.ceil((endMs - nowMs) / 1000))
        : round.duration_seconds;
      return {
        kind: 'live',
        secondsUntilStart: 0,
        secondsRemaining: rem,
        scheduledAtIso: round.start_time,
        canEnterNew: true,
        shortLabel: 'Live Now',
        detailLabel: `Round ${round.round_number} is live right now.`,
      };
    }
    return {
      kind: 'live',
      secondsUntilStart: 0,
      secondsRemaining: round.duration_seconds,
      scheduledAtIso: round.start_time,
      canEnterNew: true,
      shortLabel: 'Live Now',
      detailLabel: `Round ${round.round_number} is live right now.`,
    };
  }

  if (round.status === 'paused') {
    const rem =
      typeof round.remaining_on_pause === 'number'
        ? Math.max(0, round.remaining_on_pause)
        : round.duration_seconds;
    return {
      kind: 'paused',
      secondsUntilStart: 0,
      secondsRemaining: rem,
      scheduledAtIso: round.start_time,
      canEnterNew: true,
      shortLabel: 'Paused',
      detailLabel: `Round ${round.round_number} is temporarily paused by the Event Head.`,
    };
  }

  // status === 'scheduled'
  if (round.start_time) {
    const startMs = new Date(round.start_time).getTime();
    if (!Number.isNaN(startMs) && startMs > nowMs) {
      const untilStart = Math.max(0, Math.ceil((startMs - nowMs) / 1000));
      return {
        kind: 'scheduled_countdown',
        secondsUntilStart: untilStart,
        secondsRemaining: round.duration_seconds,
        scheduledAtIso: round.start_time,
        canEnterNew: false,
        shortLabel: 'Scheduled',
        detailLabel: `Round ${round.round_number} has not opened yet. Entry unlocks automatically at the scheduled time.`,
      };
    }
  }

  return {
    kind: 'scheduled_waiting',
    secondsUntilStart: 0,
    secondsRemaining: round.duration_seconds,
    scheduledAtIso: round.start_time,
    canEnterNew: true,
    shortLabel: 'Not Yet Open',
    detailLabel: `Round ${round.round_number} is awaiting launch by the Event Head.`,
  };
}

export interface ParticipantRoundSummary {
  access: RoundAccessInfo;
  hasSession: boolean;
  isFinished: boolean;
  badgeLabel: string;
  tone: 'cyan' | 'red' | 'amber' | 'slate';
  description: string;
}

export function getParticipantRoundSummary(
  round: EventRound,
  session: ParticipantSession | null | undefined,
  nowMs: number
): ParticipantRoundSummary {
  const access = getRoundAccessState(round, nowMs);

  if (session) {
    if (session.escape_status === 'escaped_real_world') {
      return {
        access,
        hasSession: true,
        isFinished: true,
        badgeLabel: 'Completed · Escaped',
        tone: 'cyan',
        description: 'Answers locked in before the rift closed.',
      };
    }
    if (session.escape_status === 'trapped_upside_down') {
      return {
        access,
        hasSession: true,
        isFinished: true,
        badgeLabel: 'Missed · Time Expired',
        tone: 'red',
        description: 'Time ran out before submitting — saved answers were recorded.',
      };
    }
    if (access.kind === 'closed') {
      return {
        access,
        hasSession: true,
        isFinished: true,
        badgeLabel: 'Rift Closed · Ended',
        tone: 'red',
        description: 'This round closed before a final escape was recorded.',
      };
    }
    if (access.kind === 'live') {
      return {
        access,
        hasSession: true,
        isFinished: false,
        badgeLabel: 'In Progress · Live',
        tone: 'cyan',
        description: 'Your session is active — resume in the Arena now.',
      };
    }
    if (access.kind === 'paused') {
      return {
        access,
        hasSession: true,
        isFinished: false,
        badgeLabel: 'Paused · Active Session',
        tone: 'amber',
        description: 'Temporarily paused by the Event Head. Your progress is safe.',
      };
    }
    return {
      access,
      hasSession: true,
      isFinished: false,
      badgeLabel: access.kind === 'scheduled_countdown' ? 'Checked In · Locked' : 'In Lobby · Waiting',
      tone: 'amber',
      description: access.detailLabel,
    };
  }

  // No session for this participant in this round yet
  if (access.kind === 'closed') {
    return {
      access,
      hasSession: false,
      isFinished: true,
      badgeLabel: 'Rift Closed · Missed',
      tone: 'red',
      description: 'You missed the window for this round — entry is closed.',
    };
  }
  if (access.kind === 'live') {
    return {
      access,
      hasSession: false,
      isFinished: false,
      badgeLabel: 'Live Now · Ready',
      tone: 'cyan',
      description: 'This round is open right now — enter to begin.',
    };
  }
  if (access.kind === 'paused') {
    return {
      access,
      hasSession: false,
      isFinished: false,
      badgeLabel: 'Paused · Standby',
      tone: 'amber',
      description: 'Paused by the Event Head. You can wait until it resumes.',
    };
  }
  if (access.kind === 'scheduled_countdown') {
    return {
      access,
      hasSession: false,
      isFinished: false,
      badgeLabel: 'Not Yet Open · Scheduled',
      tone: 'amber',
      description: 'Entry is locked until the scheduled start time arrives.',
    };
  }
  return {
    access,
    hasSession: false,
    isFinished: false,
    badgeLabel: 'Not Yet Open · Awaiting Head',
    tone: 'slate',
    description: 'Not yet scheduled or launched by the Event Head.',
  };
}


export interface EventStateSnapshot {
  rounds: EventRound[];
  questions: RoundQuestion[];
  roster: RosterEntry[];
  sessions: ParticipantSession[];
  submissions: SubmissionRecord[];
  incidents: IncidentEvent[];
}

const LOCAL_STATE_KEY = 'vecnas_paradox_state_v1';
const BROADCAST_CHANNEL_NAME = 'vecnas_paradox_sync_v1';
const ACTIVE_SESSION_KEY = 'vecnas_paradox_my_session_v1';

export const BLANK_ROUND_1_ID = '00000000-0000-4000-8000-000000000001';
export const BLANK_ROUND_2_ID = '00000000-0000-4000-8000-000000000002';

export function createInitialBlankState(): EventStateSnapshot {
  const now = new Date().toISOString();
  return {
    rounds: [
      {
        id: BLANK_ROUND_1_ID,
        round_number: 1,
        title: 'Round 1',
        purpose_type: '',
        status: 'scheduled',
        start_time: null,
        end_time: null,
        duration_seconds: 1800,
        remaining_on_pause: null,
        updated_at: now,
      },
      {
        id: BLANK_ROUND_2_ID,
        round_number: 2,
        title: 'Round 2',
        purpose_type: '',
        status: 'scheduled',
        start_time: null,
        end_time: null,
        duration_seconds: 1800,
        remaining_on_pause: null,
        updated_at: now,
      },
    ],
    questions: [], // Strictly blank rounds for Head Admin to fill
    roster: [],
    sessions: [],
    submissions: [],
    incidents: [],
  };
}

export function loadLocalState(): EventStateSnapshot {
  try {
    const raw = window.localStorage.getItem(LOCAL_STATE_KEY);
    if (!raw) return createInitialBlankState();
    const parsed = JSON.parse(raw) as Partial<EventStateSnapshot>;
    const defaults = createInitialBlankState();
    return {
      rounds:
        Array.isArray(parsed.rounds) && parsed.rounds.length > 0 ? parsed.rounds : defaults.rounds,
      questions: Array.isArray(parsed.questions) ? parsed.questions : [],
      roster: Array.isArray(parsed.roster)
        ? (parsed.roster as Array<Partial<RosterEntry>>).map(normalizeRosterEntry)
        : [],
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      submissions: Array.isArray(parsed.submissions) ? parsed.submissions : [],
      incidents: Array.isArray(parsed.incidents) ? parsed.incidents : [],
    };
  } catch {
    return createInitialBlankState();
  }
}

export function saveLocalState(state: EventStateSnapshot): void {
  try {
    // Strip heavy base64 previewUrl duplicates when saving to localStorage
    window.localStorage.setItem(LOCAL_STATE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota warnings
  }
}

export function getSavedMySessionId(): string | null {
  try {
    return window.localStorage.getItem(ACTIVE_SESSION_KEY);
  } catch {
    return null;
  }
}

export function saveMySessionId(sessionId: string | null): void {
  try {
    if (sessionId) {
      window.localStorage.setItem(ACTIVE_SESSION_KEY, sessionId);
    } else {
      window.localStorage.removeItem(ACTIVE_SESSION_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function createBroadcastChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return null;
  }
  return new BroadcastChannel(BROADCAST_CHANNEL_NAME);
}

/**
 * Fetches full snapshot from the New Event Supabase instance when configured.
 */
export async function fetchSupabaseSnapshot(
  config: RuntimeConfig
): Promise<EventStateSnapshot | null> {
  const client = getEventClient(config);
  if (!client) return null;

  const [roundsRes, questionsRes, rosterRes, sessionsRes, submissionsRes] =
    await Promise.all([
      client.from('event_rounds').select('*').order('round_number', { ascending: true }),
      client.from('round_questions').select('*').order('order_index', { ascending: true }),
      client.from('roster_cache').select('*').order('display_name', { ascending: true }),
      client.from('participant_sessions').select('*').order('last_active_at', { ascending: false }),
      client.from('submissions').select('*'),
    ]);

  if (roundsRes.error) {
    throw new Error(roundsRes.error.message);
  }

  // Optional table: only keep incidents if event_incidents exists
  let incidents: IncidentEvent[] = [];
  const incidentsRes = await client
    .from('event_incidents')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(40);
  if (!incidentsRes.error && Array.isArray(incidentsRes.data)) {
    incidents = (incidentsRes.data as IncidentEvent[]).reverse();
  }

  const rawSubs = (submissionsRes.data as Array<SubmissionRecord & { created_at?: string }> | null) || [];
  const sortedSubs = [...rawSubs]
    .map((s) => ({
      ...s,
      submitted_at: s.submitted_at || s.created_at || new Date().toISOString(),
    }))
    .sort((a, b) => (b.submitted_at || '').localeCompare(a.submitted_at || ''));

  const defaults = createInitialBlankState();
  const rounds = (roundsRes.data as EventRound[] | null) || [];

  const normalizedSessions = (
    (sessionsRes.data as Array<Partial<ParticipantSession>> | null) || []
  ).map(normalizeSessionRow);

  return {
    rounds: rounds.length > 0 ? rounds : defaults.rounds,
    questions: (questionsRes.data as RoundQuestion[] | null) || [],
    roster: ((rosterRes.data as Array<Partial<RosterEntry>> | null) || []).map(
      normalizeRosterEntry
    ),
    sessions: normalizedSessions,
    submissions: sortedSubs,
    incidents,
  };
}

export async function pushIncident(
  config: RuntimeConfig,
  category: IncidentCategory,
  message: string
): Promise<IncidentEvent> {
  const event: IncidentEvent = {
    id: makeId('inc'),
    category,
    message,
    created_at: new Date().toISOString(),
  };

  if (isEventSupabaseConfigured(config)) {
    const client = getEventClient(config);
    if (client) {
      await client.from('event_incidents').insert(event);
    }
  }
  return event;
}

export function computeRemainingSeconds(round: EventRound | undefined, nowMs: number): number {
  if (!round) return 0;
  if (round.status === 'paused' && typeof round.remaining_on_pause === 'number') {
    return Math.max(0, round.remaining_on_pause);
  }
  if (round.status === 'closed') return 0;
  if (round.status === 'live' && round.end_time) {
    const endMs = new Date(round.end_time).getTime();
    return Math.max(0, Math.ceil((endMs - nowMs) / 1000));
  }
  if (round.status === 'scheduled' && round.start_time) {
    // Show countdown to scheduled start time when scheduled
    const startMs = new Date(round.start_time).getTime();
    const untilStart = Math.ceil((startMs - nowMs) / 1000);
    return Math.max(0, untilStart);
  }
  return round.duration_seconds;
}

export function computeTensionLevel(round: EventRound | undefined, remainingSec: number): number {
  if (!round || round.status === 'scheduled') return 0.08;
  if (round.status === 'closed') return 1.0;
  if (round.duration_seconds <= 0) return 0.2;
  const remainingRatio = Math.max(0, Math.min(1, remainingSec / round.duration_seconds));
  return Math.max(0, Math.min(1, 1 - remainingRatio));
}
