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
  unifiedEntries: number;
  gformMapped: number;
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

function matchesTargetValue(raw: unknown, matchedEventIds: Set<string>): boolean {
  if (typeof raw === 'string') {
    const trimmed = raw.trim().toLowerCase();
    if (!trimmed) return false;
    if (matchedEventIds.has(trimmed)) return true;
    return (
      trimmed === EVENT_ID ||
      trimmed === 'vecnas_paradox' ||
      trimmed === "vecna's paradox" ||
      trimmed === 'vecnas paradox' ||
      trimmed.includes('vecna')
    );
  }
  if (typeof raw === 'number') {
    return matchedEventIds.has(String(raw).toLowerCase());
  }
  if (Array.isArray(raw)) {
    return raw.some((item) => matchesTargetValue(item, matchedEventIds));
  }
  return false;
}

function matchesTargetEvent(
  row: Record<string, unknown>,
  matchedEventIds: Set<string> = new Set([EVENT_ID])
): boolean {
  const fields = [
    row.event_id,
    row.event_slug,
    row.event_code,
    row.event_name,
    row.event_title,
    row.event,
    row.slug,
    row.events,
    row.event_ids,
    row.selected_events,
  ];
  return fields.some((field) => {
    if (typeof field === 'string' && field.trim().startsWith('[')) {
      try {
        return matchesTargetValue(JSON.parse(field), matchedEventIds);
      } catch {
        return matchesTargetValue(field, matchedEventIds);
      }
    }
    return matchesTargetValue(field, matchedEventIds);
  });
}

function parseMembersValue(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((m) => String(m ?? '').trim()).filter(Boolean);
  }
  if (typeof raw === 'string') {
    let candidate = raw.trim();
    if (!candidate) return [];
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
    return candidate
      .split(',')
      .map((m) => m.trim())
      .filter(Boolean);
  }
  return [];
}

function mergeRosterEntry(existing: RosterEntry, incoming: RosterEntry): RosterEntry {
  const mergedMembers = Array.from(
    new Set([...(existing.team_members || []), ...(incoming.team_members || [])])
  );
  return {
    ...existing,
    display_name: existing.display_name || incoming.display_name,
    email: existing.email || incoming.email,
    college: existing.college || incoming.college,
    department: existing.department || incoming.department,
    team_members: mergedMembers,
  };
}

async function fetchAllRowsPaged(
  client: SupabaseClient,
  table: string,
  eqFilter?: { column: string; value: string },
  pageSize = 500,
  maxRows = 5000
): Promise<{ rows: Array<Record<string, unknown>>; error: string | null }> {
  const rows: Array<Record<string, unknown>> = [];
  for (let from = 0; from < maxRows; from += pageSize) {
    const to = from + pageSize - 1;
    let query = client.from(table).select('*').range(from, to);
    if (eqFilter) {
      query = query.eq(eqFilter.column, eqFilter.value);
    }
    const { data, error } = await query;
    if (error) {
      return { rows, error: error.message };
    }
    const page = (data || []) as Array<Record<string, unknown>>;
    rows.push(...page);
    if (page.length < pageSize) break;
  }
  return { rows, error: null };
}

async function fetchByIdsBatched(
  client: SupabaseClient,
  table: string,
  fkColumn: string,
  ids: string[],
  batchSize = 80
): Promise<{ rows: Array<Record<string, unknown>>; error: string | null }> {
  const rows: Array<Record<string, unknown>> = [];
  for (let i = 0; i < ids.length; i += batchSize) {
    const chunk = ids.slice(i, i + batchSize);
    const { data, error } = await client.from(table).select('*').in(fkColumn, chunk);
    if (error) {
      return { rows, error: error.message };
    }
    rows.push(...((data || []) as Array<Record<string, unknown>>));
  }
  return { rows, error: null };
}

/**
 * Pulls online entries + registrations + participants + on-spot walk-in
 * registrations for event_id = 'vecnas-paradox' from the read-only AF2K27
 * Registry Supabase with resilient column, pagination & foreign-key fallbacks.
 */
export async function fetchRegistryRoster(): Promise<RosterFetchResult> {
  const client = getRegistryClient();
  const warnings: string[] = [];
  const resultsByRef = new Map<string, RosterEntry>();
  const stats: RosterSyncStats = {
    unifiedEntries: 0,
    gformMapped: 0,
    onlineEntries: 0,
    registrationsMatched: 0,
    participantsMatched: 0,
    onspotEntries: 0,
  };

  const upsertLocalResult = (entry: RosterEntry) => {
    const key = entry.reg_ref.trim().toUpperCase();
    if (!key) return;
    const existing = resultsByRef.get(key);
    if (existing) {
      resultsByRef.set(key, mergeRosterEntry(existing, entry));
    } else {
      resultsByRef.set(key, entry);
    }
  };

  const normalizeSourceType = (raw: unknown, sourceRef?: unknown): 'ONLINE' | 'ONSPOT' => {
    const upper = String(raw ?? '').trim().toUpperCase();
    if (upper === 'GFORM' || String(sourceRef ?? '').toLowerCase().startsWith('sheet-')) {
      return 'ONSPOT';
    }
    return upper === 'ONSPOT' ? 'ONSPOT' : 'ONLINE';
  };

  // 0a. Primary source: Project A unified view `public.all_registrations_unified`
  const unifiedRes = await fetchAllRowsPaged(client, 'all_registrations_unified', {
    column: 'event_id',
    value: EVENT_ID,
  });

  if (!unifiedRes.error && unifiedRes.rows.length > 0) {
    stats.unifiedEntries = unifiedRes.rows.length;

    for (const row of unifiedRes.rows) {
      const regRef = String(row.reg_ref ?? row.id ?? '').trim();
      if (!regRef) continue;

      const rawSource = String(row.source_type ?? '').trim().toUpperCase();
      const mappedSource = normalizeSourceType(row.source_type, row.source_ref);
      if (rawSource === 'GFORM' || String(row.source_ref ?? '').toLowerCase().startsWith('sheet-')) {
        stats.gformMapped += 1;
      }
      if (mappedSource === 'ONLINE') {
        stats.onlineEntries += 1;
      } else {
        stats.onspotEntries += 1;
      }

      const teamMembers = parseMembersValue(row.team_members);
      const displayName = String(
        row.display_name ?? row.leader_name ?? row.full_name ?? teamMembers[0] ?? regRef
      ).trim();

      upsertLocalResult({
        id: `${mappedSource.toLowerCase()}-${regRef}`,
        reg_ref: regRef,
        source_type: mappedSource,
        display_name: displayName || regRef,
        email:
          typeof row.email === 'string' && row.email.trim() ? row.email.trim() : null,
        college:
          typeof row.college === 'string' && row.college.trim()
            ? row.college.trim()
            : typeof row.college_name === 'string' && row.college_name.trim()
              ? row.college_name.trim()
              : null,
        department:
          typeof row.department === 'string' && row.department.trim()
            ? row.department.trim()
            : typeof row.department_name === 'string' && row.department_name.trim()
              ? row.department_name.trim()
              : null,
        team_members: teamMembers,
        synced_at: new Date().toISOString(),
      });
    }

    // Softly enrich ONLINE rows missing `email`, `college`, or `department`
    const onlineNeedsEnrich = Array.from(resultsByRef.values()).some(
      (r) => r.source_type === 'ONLINE' && (!r.email || !r.college || !r.department)
    );
    if (onlineNeedsEnrich) {
      const eeRes = await fetchAllRowsPaged(client, 'event_entries', {
        column: 'event_id',
        value: EVENT_ID,
      });
      if (!eeRes.error && eeRes.rows.length > 0) {
        const regIds = Array.from(
          new Set(
            eeRes.rows
              .map((e) => (e.registration_id ? String(e.registration_id) : ''))
              .filter(Boolean)
          )
        );
        if (regIds.length > 0) {
          const [regRes, partRes] = await Promise.all([
            fetchByIdsBatched(client, 'registrations', 'id', regIds),
            fetchByIdsBatched(client, 'registration_participants', 'registration_id', regIds),
          ]);
          const emailByRegId = new Map<string, string>();
          const collegeByRegId = new Map<string, string>();
          const deptByRegId = new Map<string, string>();

          if (!partRes.error) {
            for (const p of partRes.rows) {
              const rid = String(p.registration_id ?? '');
              if (!rid) continue;
              const mail = typeof p.email === 'string' ? p.email.trim() : '';
              const col =
                typeof p.college_name === 'string' && p.college_name.trim()
                  ? p.college_name.trim()
                  : typeof p.college === 'string' && p.college.trim()
                    ? p.college.trim()
                    : '';
              const dept =
                typeof p.department_name === 'string' && p.department_name.trim()
                  ? p.department_name.trim()
                  : typeof p.department === 'string' && p.department.trim()
                    ? p.department.trim()
                    : '';
              if (mail && (!emailByRegId.has(rid) || p.is_primary === true)) {
                emailByRegId.set(rid, mail);
              }
              if (col && (!collegeByRegId.has(rid) || p.is_primary === true)) {
                collegeByRegId.set(rid, col);
              }
              if (dept && (!deptByRegId.has(rid) || p.is_primary === true)) {
                deptByRegId.set(rid, dept);
              }
            }
            stats.participantsMatched = partRes.rows.length;
          }
          if (!regRes.error) {
            stats.registrationsMatched = regRes.rows.length;
            for (const reg of regRes.rows) {
              const rid = String(reg.id ?? '');
              const code = String(reg.registration_code ?? '').trim().toUpperCase();
              const target =
                (code && resultsByRef.get(code)) || (rid && resultsByRef.get(rid.toUpperCase()));
              if (!target) continue;

              const mail = emailByRegId.get(rid);
              const col =
                (typeof reg.college_name === 'string' && reg.college_name.trim()) ||
                (typeof reg.college === 'string' && reg.college.trim()) ||
                collegeByRegId.get(rid) ||
                '';
              const dept =
                (typeof reg.department_name === 'string' && reg.department_name.trim()) ||
                (typeof reg.department === 'string' && reg.department.trim()) ||
                deptByRegId.get(rid) ||
                '';

              if (!target.email && mail) target.email = mail;
              if (!target.college && col) target.college = col;
              if (!target.department && dept) target.department = dept;
            }
          }
        }
      }
    }

    // Also check `onspot_registrations` directly in case the unified view returned partial/ONLINE-only rows
    const extraOnspotRes = await fetchAllRowsPaged(client, 'onspot_registrations', {
      column: 'event_id',
      value: EVENT_ID,
    });
    if (!extraOnspotRes.error && extraOnspotRes.rows.length > 0) {
      let mergedExtra = 0;
      for (const row of extraOnspotRes.rows) {
        const regRef = String(row.id ?? row.reg_ref ?? row.source_ref ?? '').trim();
        if (!regRef) continue;
        const upperKey = regRef.toUpperCase();
        const isGform = String(row.source_ref ?? '').toLowerCase().startsWith('sheet-');
        const teamMembers = parseMembersValue(row.team_members ?? row.members ?? row.participants);
        const existed = resultsByRef.has(upperKey);
        upsertLocalResult({
          id: `onspot-${regRef}`,
          reg_ref: regRef,
          source_type: 'ONSPOT',
          display_name: String(
            row.leader_name ??
              row.display_name ??
              row.participant_name ??
              row.team_name ??
              row.full_name ??
              row.name ??
              teamMembers[0] ??
              regRef
          ).trim(),
          email: row.email ? String(row.email).trim() : null,
          college:
            typeof row.college_name === 'string' && row.college_name.trim()
              ? row.college_name.trim()
              : typeof row.college === 'string' && row.college.trim()
                ? row.college.trim()
                : null,
          department:
            typeof row.department_name === 'string' && row.department_name.trim()
              ? row.department_name.trim()
              : typeof row.department === 'string' && row.department.trim()
                ? row.department.trim()
                : null,
          team_members: teamMembers,
          synced_at: new Date().toISOString(),
        });
        if (!existed) {
          mergedExtra += 1;
          stats.onspotEntries += 1;
          if (isGform) stats.gformMapped += 1;
        }
      }
      if (mergedExtra > 0) {
        warnings.push(
          `Merged ${mergedExtra} additional onspot_registrations row${mergedExtra === 1 ? '' : 's'} not returned by unified view.`
        );
      }
    }

    if (stats.gformMapped > 0) {
      warnings.push(
        `Synced ${resultsByRef.size} total rows (${stats.gformMapped} GFORM mapped to ONSPOT).`
      );
    }

    return { entries: Array.from(resultsByRef.values()), warnings, stats };
  }

  if (unifiedRes.error) {
    warnings.push(`all_registrations_unified unavailable (${unifiedRes.error}); falling back to base tables.`);
  }

  // 0b. Fallback: resolve matching event IDs/UUIDs from `events` table if it exists
  const matchedEventIds = new Set<string>([EVENT_ID, 'vecnas_paradox']);
  const eventsProbe = await fetchAllRowsPaged(client, 'events', undefined, 200, 1000);
  if (!eventsProbe.error) {
    for (const ev of eventsProbe.rows) {
      const evValues = [ev.id, ev.event_id, ev.slug, ev.code, ev.name, ev.title]
        .filter((v): v is string | number => typeof v === 'string' || typeof v === 'number')
        .map((v) => String(v).trim().toLowerCase());
      if (evValues.some((v) => v === EVENT_ID || v.includes('vecna'))) {
        if (ev.id !== undefined && ev.id !== null) {
          matchedEventIds.add(String(ev.id).trim().toLowerCase());
        }
        if (ev.slug !== undefined && ev.slug !== null) {
          matchedEventIds.add(String(ev.slug).trim().toLowerCase());
        }
      }
    }
  }

  // 1. Online event_entries: ALWAYS combine exact match + fallback scan so slug/case/UUID variants are never dropped
  const entryMap = new Map<string, Record<string, unknown>>();
  const addEntryRow = (row: Record<string, unknown>, fallbackIdx: number) => {
    const dedupeKey = String(
      row.id ?? `${row.registration_id ?? ''}-${row.event_id ?? ''}-${row.reg_ref ?? fallbackIdx}`
    );
    if (!entryMap.has(dedupeKey)) {
      entryMap.set(dedupeKey, row);
    }
  };

  const exactRes = await fetchAllRowsPaged(client, 'event_entries', {
    column: 'event_id',
    value: EVENT_ID,
  });
  if (exactRes.error) {
    warnings.push(`event_entries exact query failed: ${exactRes.error}`);
  } else {
    exactRes.rows.forEach((row, i) => addEntryRow(row, i));
  }

  const scanRes = await fetchAllRowsPaged(client, 'event_entries');
  if (scanRes.error) {
    if (entryMap.size === 0) {
      warnings.push(`event_entries scan failed: ${scanRes.error}`);
    }
  } else {
    let fallbackAdded = 0;
    const seenEventVals = new Set<string>();
    scanRes.rows.forEach((row, i) => {
      const evVal = row.event_id ?? row.event_slug ?? row.event_name;
      if (typeof evVal === 'string' && evVal.trim()) {
        seenEventVals.add(evVal.trim());
      }
      if (matchesTargetEvent(row, matchedEventIds)) {
        const before = entryMap.size;
        addEntryRow(row, i + 100000);
        if (entryMap.size > before) fallbackAdded += 1;
      }
    });
    if (fallbackAdded > 0) {
      warnings.push(
        `Matched ${fallbackAdded} additional event_entries via slug/name/UUID fallback.`
      );
    } else if (entryMap.size === 0 && scanRes.rows.length > 0 && seenEventVals.size > 0) {
      warnings.push(
        `No event_entries matched '${EVENT_ID}'. Found event IDs: ${Array.from(seenEventVals)
          .slice(0, 12)
          .join(', ')}.`
      );
    }
  }

  const entryList = Array.from(entryMap.values());
  stats.onlineEntries = entryList.length;

  // 2. Parent registrations lookup (batched to avoid HTTP 414 URI Too Long)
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
    const regRes = await fetchByIdsBatched(client, 'registrations', 'id', regIds);
    if (regRes.error) {
      warnings.push(`registrations lookup warning: ${regRes.error}`);
    }
    for (const reg of regRes.rows) {
      registrationsById.set(String(reg.id), reg);
    }
    stats.registrationsMatched = registrationsById.size;
  }

  // 3. Online registration_participants (batched across foreign key variants)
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
    const partRes = await fetchByIdsBatched(client, 'registration_participants', fkColumn, ids);
    if (partRes.error) {
      if (recordWarningOnMissing) {
        warnings.push(`registration_participants (${fkColumn}): ${partRes.error}`);
      }
      return false;
    }
    for (const p of partRes.rows) {
      const key = String(p[fkColumn] ?? '');
      if (!key) continue;
      const list = participantsByKey.get(key) || [];
      list.push(p);
      participantsByKey.set(key, list);
    }
    stats.participantsMatched += partRes.rows.length;
    return partRes.rows.length > 0;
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

    if (!regRef) continue;

    const joinedMembers =
      participantsByKey.get(entryId) || (regId ? participantsByKey.get(regId) : undefined) || [];

    const memberNames = joinedMembers
      .map((m) => String(m.name ?? m.full_name ?? m.participant_name ?? '').trim())
      .filter(Boolean);

    const inlineMembers = parseMembersValue(
      entry.team_members ?? entry.members ?? parentReg?.team_members
    );
    const combinedMembers = Array.from(new Set([...memberNames, ...inlineMembers]));

    const primaryName = String(
      entry.team_name ??
        entry.participant_name ??
        entry.display_name ??
        parentReg?.team_name ??
        parentReg?.leader_name ??
        parentReg?.full_name ??
        parentReg?.name ??
        combinedMembers[0] ??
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
      (typeof entry.college_name === 'string' && entry.college_name) ||
      (typeof entry.college === 'string' && entry.college) ||
      (typeof parentReg?.college_name === 'string' && parentReg.college_name) ||
      (typeof parentReg?.college === 'string' && parentReg.college) ||
      (typeof parentReg?.institution === 'string' && parentReg.institution) ||
      (joinedMembers[0] && typeof joinedMembers[0].college_name === 'string'
        ? joinedMembers[0].college_name
        : joinedMembers[0] && typeof joinedMembers[0].college === 'string'
          ? joinedMembers[0].college
          : null);

    const department =
      (typeof entry.department_name === 'string' && entry.department_name) ||
      (typeof entry.department === 'string' && entry.department) ||
      (typeof parentReg?.department_name === 'string' && parentReg.department_name) ||
      (typeof parentReg?.department === 'string' && parentReg.department) ||
      (typeof parentReg?.dept === 'string' && parentReg.dept) ||
      (joinedMembers[0] && typeof joinedMembers[0].department_name === 'string'
        ? joinedMembers[0].department_name
        : joinedMembers[0] && typeof joinedMembers[0].department === 'string'
          ? joinedMembers[0].department
          : null);

    upsertLocalResult({
      id: `online-${entryId || regRef}`,
      reg_ref: regRef,
      source_type: 'ONLINE',
      display_name: primaryName,
      email: primaryEmail ? String(primaryEmail).trim() : null,
      college: college ? String(college).trim() : null,
      department: department ? String(department).trim() : null,
      team_members: combinedMembers,
      synced_at: new Date().toISOString(),
    });
  }

  // 4. On-spot / Sheets walk-in entries (ALWAYS combine exact + fallback scan)
  const onspotMap = new Map<string, Record<string, unknown>>();
  const addOnspotRow = (row: Record<string, unknown>, fallbackIdx: number) => {
    const dedupeKey = String(row.id ?? row.reg_ref ?? row.receipt_no ?? fallbackIdx);
    if (!onspotMap.has(dedupeKey)) {
      onspotMap.set(dedupeKey, row);
    }
  };

  const exactOnspotRes = await fetchAllRowsPaged(client, 'onspot_registrations', {
    column: 'event_id',
    value: EVENT_ID,
  });
  if (exactOnspotRes.error) {
    warnings.push(`onspot_registrations exact query failed: ${exactOnspotRes.error}`);
  } else {
    exactOnspotRes.rows.forEach((row, i) => addOnspotRow(row, i));
  }

  const scanOnspotRes = await fetchAllRowsPaged(client, 'onspot_registrations');
  if (scanOnspotRes.error) {
    if (onspotMap.size === 0) {
      warnings.push(`onspot_registrations scan failed: ${scanOnspotRes.error}`);
    }
  } else {
    let fallbackAdded = 0;
    scanOnspotRes.rows.forEach((row, i) => {
      if (matchesTargetEvent(row, matchedEventIds)) {
        const before = onspotMap.size;
        addOnspotRow(row, i + 100000);
        if (onspotMap.size > before) fallbackAdded += 1;
      }
    });
    if (fallbackAdded > 0) {
      warnings.push(
        `Matched ${fallbackAdded} additional onspot_registrations via slug/name/UUID fallback.`
      );
    }
  }

  const onspotList = Array.from(onspotMap.values());
  stats.onspotEntries = onspotList.length;

  for (const row of onspotList) {
    // Prefer `row.id` first to match `all_registrations_unified.reg_ref = id::text` (avoiding `sheet-3` duplicates)
    const regRef = String(
      row.id ??
        row.reg_ref ??
        row.registration_code ??
        row.receipt_no ??
        row.reg_code ??
        row.source_ref ??
        ''
    ).trim();
    if (!regRef) continue;
    const isGform = String(row.source_ref ?? '').toLowerCase().startsWith('sheet-');
    if (isGform) stats.gformMapped += 1;

    const teamMembers = parseMembersValue(row.team_members ?? row.members ?? row.participants);

    upsertLocalResult({
      id: `onspot-${String(row.id ?? regRef)}`,
      reg_ref: regRef,
      source_type: 'ONSPOT',
      display_name: String(
        row.leader_name ??
          row.display_name ??
          row.participant_name ??
          row.team_name ??
          row.full_name ??
          row.name ??
          regRef
      ).trim(),
      email: row.email ? String(row.email).trim() : null,
      college:
        typeof row.college_name === 'string' && row.college_name.trim()
          ? row.college_name.trim()
          : typeof row.college === 'string' && row.college.trim()
            ? row.college.trim()
            : typeof row.institution === 'string' && row.institution.trim()
              ? row.institution.trim()
              : null,
      department:
        typeof row.department_name === 'string' && row.department_name.trim()
          ? row.department_name.trim()
          : typeof row.department === 'string' && row.department.trim()
            ? row.department.trim()
            : typeof row.dept === 'string' && row.dept.trim()
              ? row.dept.trim()
              : null,
      team_members: teamMembers,
      synced_at: new Date().toISOString(),
    });
  }

  return { entries: Array.from(resultsByRef.values()), warnings, stats };
}
