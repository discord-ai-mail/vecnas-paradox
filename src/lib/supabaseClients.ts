import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import {
  EVENT_ID,
  REGISTRY_SUPABASE_ANON_KEY,
  REGISTRY_SUPABASE_URL,
  isEventSupabaseConfigured,
} from './config';
import type { RosterEntry, RuntimeConfig } from '../types/event';

let registryClient: SupabaseClient | null = null;
let cachedEventUrl = '';
let cachedEventKey = '';
let eventClient: SupabaseClient | null = null;

export function getRegistryClient(): SupabaseClient {
  if (!registryClient) {
    registryClient = createClient(REGISTRY_SUPABASE_URL, REGISTRY_SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        storageKey: 'vecnas_paradox_registry_auth',
      },
    });
  }
  return registryClient;
}

function safeHost(rawUrl: string): string {
  try {
    return new URL(rawUrl.trim()).host.toLowerCase();
  } catch {
    return rawUrl.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase();
  }
}

export function isSameSupabaseProject(config: RuntimeConfig): boolean {
  if (!isEventSupabaseConfigured(config)) return false;
  return safeHost(config.eventSupabaseUrl) === safeHost(REGISTRY_SUPABASE_URL);
}

export function getEventClient(config: RuntimeConfig): SupabaseClient | null {
  if (!isEventSupabaseConfigured(config)) {
    return null;
  }
  const url = config.eventSupabaseUrl.trim().replace(/\/+$/, '');
  const key = config.eventSupabaseAnonKey.trim();

  // If the Event DB points at the same Supabase project as the AF2K27 Registry,
  // reuse the authenticated Registry client so Head Admin JWTs satisfy RLS policies.
  if (isSameSupabaseProject(config)) {
    return getRegistryClient();
  }

  if (!eventClient || cachedEventUrl !== url || cachedEventKey !== key) {
    eventClient = createClient(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        storageKey: 'vecnas_paradox_event_auth',
      },
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    });
    cachedEventUrl = url;
    cachedEventKey = key;
  }
  return eventClient;
}

export interface HeadAuthResult {
  ok: boolean;
  user?: User;
  error?: string;
}

/**
 * Strictly verifies signed-in AF2K27 user is assigned as an event_heads owner
 * for event_id = 'vecnas-paradox'. No local passcode bypass exists.
 */
export async function verifyEventHeadAccess(user: User | null): Promise<HeadAuthResult> {
  if (!user) {
    return { ok: false, error: 'Please sign in with your AF2K27 Event-Head account.' };
  }

  const client = getRegistryClient();
  const { data, error } = await client
    .from('event_heads')
    .select('*')
    .eq('event_id', EVENT_ID);

  if (error) {
    return {
      ok: false,
      error: `Unable to verify Event-Head role: ${error.message}`,
    };
  }

  const rows = Array.isArray(data) ? data : [];
  const normalizedEmail = (user.email || '').trim().toLowerCase();

  const matched = rows.some((row) => {
    const record = row as Record<string, unknown>;
    const rowUid = typeof record.user_id === 'string' ? record.user_id : null;
    const rowAuthId = typeof record.auth_user_id === 'string' ? record.auth_user_id : null;
    const rowEmail =
      typeof record.email === 'string' ? record.email.trim().toLowerCase() : null;
    const rowHeadEmail =
      typeof record.head_email === 'string' ? record.head_email.trim().toLowerCase() : null;

    if (rowUid && rowUid === user.id) return true;
    if (rowAuthId && rowAuthId === user.id) return true;
    if (normalizedEmail && (rowEmail === normalizedEmail || rowHeadEmail === normalizedEmail)) {
      return true;
    }
    return false;
  });

  if (!matched) {
    return {
      ok: false,
      error: `Account ${user.email || user.id} is not assigned as an Event Head for '${EVENT_ID}'.`,
    };
  }

  return { ok: true, user };
}

export interface RosterSyncStats {
  onlineEntries: number;
  registrationsMatched: number;
  participantsMatched: number;
  onspotEntries: number;
}

export interface RosterFetchResult {
  entries: RosterEntry[];
  warnings: string[];
  stats: RosterSyncStats;
}

function matchesTargetEvent(row: Record<string, unknown>): boolean {
  const candidates = [
    row.event_id,
    row.event_slug,
    row.event_code,
    row.event_name,
    row.event_title,
  ]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim().toLowerCase());

  if (candidates.length === 0) return false;
  return candidates.some(
    (v) =>
      v === EVENT_ID ||
      v === 'vecnas_paradox' ||
      v === "vecna's paradox" ||
      v === 'vecnas paradox' ||
      v.includes('vecna')
  );
}

/**
 * Pulls online entries + registrations + participants + on-spot walk-in
 * registrations for event_id = 'vecnas-paradox' from the read-only AF2K27
 * Registry Supabase with resilient column & foreign-key fallbacks.
 */
export async function fetchRegistryRoster(): Promise<RosterFetchResult> {
  const client = getRegistryClient();
  const warnings: string[] = [];
  const results: RosterEntry[] = [];
  const seenRefs = new Set<string>();
  const stats: RosterSyncStats = {
    onlineEntries: 0,
    registrationsMatched: 0,
    participantsMatched: 0,
    onspotEntries: 0,
  };

  // 1. Online event_entries (exact match first, then fallback scan for slug/casing variations)
  let entryList: Array<Record<string, unknown>> = [];
  const { data: exactEntries, error: entryError } = await client
    .from('event_entries')
    .select('*')
    .eq('event_id', EVENT_ID);

  if (entryError) {
    warnings.push(`event_entries query failed: ${entryError.message}`);
  } else if (Array.isArray(exactEntries) && exactEntries.length > 0) {
    entryList = exactEntries as Array<Record<string, unknown>>;
  } else {
    const { data: fallbackEntries, error: fbError } = await client
      .from('event_entries')
      .select('*')
      .limit(1000);
    if (fbError) {
      warnings.push(`event_entries fallback read failed: ${fbError.message}`);
    } else {
      entryList = ((fallbackEntries || []) as Array<Record<string, unknown>>).filter(
        matchesTargetEvent
      );
      if (entryList.length > 0) {
        warnings.push(
          `Matched ${entryList.length} event_entries via slug/name fallback instead of exact '${EVENT_ID}'.`
        );
      }
    }
  }
  stats.onlineEntries = entryList.length;

  // 2. Parent registrations lookup (if event_entries carries registration_id)
  const regIds = Array.from(
    new Set(
      entryList
        .map((e) =>
          typeof e.registration_id === 'string' || typeof e.registration_id === 'number'
            ? String(e.registration_id)
            : ''
        )
        .filter(Boolean)
    )
  );
  const registrationsById = new Map<string, Record<string, unknown>>();
  if (regIds.length > 0) {
    const { data: regRows, error: regError } = await client
      .from('registrations')
      .select('*')
      .in('id', regIds);

    if (regError) {
      warnings.push(`registrations lookup warning: ${regError.message}`);
    } else {
      for (const reg of (regRows || []) as Array<Record<string, unknown>>) {
        registrationsById.set(String(reg.id), reg);
      }
      stats.registrationsMatched = registrationsById.size;
    }
  }

  // 3. Online registration_participants (AF2K27 Registry links via registration_id)
  const entryIds = entryList
    .map((e) => (typeof e.id === 'string' || typeof e.id === 'number' ? String(e.id) : ''))
    .filter(Boolean);

  const participantsByKey = new Map<string, Array<Record<string, unknown>>>();
  const tryLoadParticipants = async (
    fkColumn: string,
    ids: string[],
    recordWarningOnMissing = false
  ): Promise<boolean> => {
    if (ids.length === 0) return false;
    const { data, error } = await client
      .from('registration_participants')
      .select('*')
      .in(fkColumn, ids);

    if (error) {
      if (recordWarningOnMissing) {
        warnings.push(`registration_participants (${fkColumn}): ${error.message}`);
      }
      return false;
    }
    const rows = (data || []) as Array<Record<string, unknown>>;
    for (const p of rows) {
      const key = String(p[fkColumn] ?? '');
      if (!key) continue;
      const list = participantsByKey.get(key) || [];
      list.push(p);
      participantsByKey.set(key, list);
    }
    stats.participantsMatched += rows.length;
    return rows.length > 0;
  };

  if (regIds.length > 0 || entryIds.length > 0) {
    const loadedByReg = await tryLoadParticipants('registration_id', regIds, false);
    if (!loadedByReg && entryIds.length > 0) {
      const loadedByEventEntry = await tryLoadParticipants('event_entry_id', entryIds, false);
      if (!loadedByEventEntry) {
        await tryLoadParticipants('entry_id', entryIds, true);
      }
    }
  }

  for (const entry of entryList) {
    const entryId = String(entry.id ?? '');
    const regId = String(entry.registration_id ?? '');
    const parentReg = regId ? registrationsById.get(regId) : undefined;

    const regRef = String(
      entry.registration_code ??
        entry.reg_code ??
        entry.reg_ref ??
        parentReg?.registration_code ??
        parentReg?.reg_code ??
        parentReg?.reg_ref ??
        entry.id ??
        ''
    ).trim();

    if (!regRef || seenRefs.has(regRef.toUpperCase())) continue;
    seenRefs.add(regRef.toUpperCase());

    const joinedMembers =
      participantsByKey.get(entryId) || (regId ? participantsByKey.get(regId) : undefined) || [];

    const memberNames = joinedMembers
      .map((m) => String(m.name ?? m.full_name ?? m.participant_name ?? '').trim())
      .filter(Boolean);

    const primaryName = String(
      entry.team_name ??
        entry.participant_name ??
        entry.display_name ??
        parentReg?.team_name ??
        parentReg?.leader_name ??
        parentReg?.full_name ??
        parentReg?.name ??
        memberNames[0] ??
        regRef
    ).trim();

    const primaryEmail =
      (typeof entry.email === 'string' && entry.email) ||
      (typeof parentReg?.email === 'string' && parentReg.email) ||
      (typeof parentReg?.leader_email === 'string' && parentReg.leader_email) ||
      (joinedMembers[0] && typeof joinedMembers[0].email === 'string'
        ? joinedMembers[0].email
        : null);

    const college =
      (typeof entry.college === 'string' && entry.college) ||
      (typeof parentReg?.college === 'string' && parentReg.college) ||
      (typeof parentReg?.institution === 'string' && parentReg.institution) ||
      (joinedMembers[0] && typeof joinedMembers[0].college === 'string'
        ? joinedMembers[0].college
        : null);

    const department =
      (typeof entry.department === 'string' && entry.department) ||
      (typeof parentReg?.department === 'string' && parentReg.department) ||
      (typeof parentReg?.dept === 'string' && parentReg.dept) ||
      (joinedMembers[0] && typeof joinedMembers[0].department === 'string'
        ? joinedMembers[0].department
        : null);

    results.push({
      id: `online-${entryId || regRef}`,
      reg_ref: regRef,
      source_type: 'ONLINE',
      display_name: primaryName,
      email: primaryEmail ? String(primaryEmail).trim() : null,
      college: college ? String(college).trim() : null,
      department: department ? String(department).trim() : null,
      team_members: memberNames,
      synced_at: new Date().toISOString(),
    });
  }

  // 4. On-spot / Sheets walk-in entries
  let onspotList: Array<Record<string, unknown>> = [];
  const { data: exactOnspot, error: onspotError } = await client
    .from('onspot_registrations')
    .select('*')
    .eq('event_id', EVENT_ID);

  if (onspotError) {
    warnings.push(`onspot_registrations query failed: ${onspotError.message}`);
  } else if (Array.isArray(exactOnspot) && exactOnspot.length > 0) {
    onspotList = exactOnspot as Array<Record<string, unknown>>;
  } else {
    const { data: fallbackOnspot, error: fbOnspotErr } = await client
      .from('onspot_registrations')
      .select('*')
      .limit(1000);
    if (fbOnspotErr) {
      warnings.push(`onspot_registrations fallback read failed: ${fbOnspotErr.message}`);
    } else {
      onspotList = ((fallbackOnspot || []) as Array<Record<string, unknown>>).filter(
        matchesTargetEvent
      );
      if (onspotList.length > 0) {
        warnings.push(
          `Matched ${onspotList.length} onspot_registrations via slug/name fallback instead of exact '${EVENT_ID}'.`
        );
      }
    }
  }
  stats.onspotEntries = onspotList.length;

  for (const row of onspotList) {
    const regRef = String(
      row.reg_ref ?? row.registration_code ?? row.receipt_no ?? row.reg_code ?? row.id ?? ''
    ).trim();
    if (!regRef || seenRefs.has(regRef.toUpperCase())) continue;
    seenRefs.add(regRef.toUpperCase());

    const rawMembers = row.team_members ?? row.members ?? row.participants;
    const teamMembers = Array.isArray(rawMembers)
      ? rawMembers.map((m) => String(m).trim()).filter(Boolean)
      : typeof rawMembers === 'string'
        ? rawMembers
            .split(',')
            .map((m) => m.trim())
            .filter(Boolean)
        : [];

    results.push({
      id: `onspot-${String(row.id ?? regRef)}`,
      reg_ref: regRef,
      source_type: 'ONSPOT',
      display_name: String(
        row.display_name ??
          row.participant_name ??
          row.team_name ??
          row.full_name ??
          row.name ??
          regRef
      ).trim(),
      email: row.email ? String(row.email).trim() : null,
      college: row.college
        ? String(row.college).trim()
        : typeof row.institution === 'string'
          ? row.institution.trim()
          : null,
      department:
        typeof row.department === 'string'
          ? row.department.trim()
          : typeof row.dept === 'string'
            ? row.dept.trim()
            : null,
      team_members: teamMembers,
      synced_at: new Date().toISOString(),
    });
  }

  return { entries: results, warnings, stats };
}
