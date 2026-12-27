import { isValidHttpUrl } from './config';
import type { SubmissionRecord } from '../types/event';

export interface DriveSyncResponse {
  ok: boolean;
  syncedIds: string[];
  fileUrlsById?: Record<string, string[]>;
  spreadsheetUrl?: string;
  folderUrl?: string;
  failedCount?: number;
  error?: string;
}

const MAX_SINGLE_FILE_BASE64_CHARS = 7 * 1024 * 1024; // ~5 MB binary

function stripDataUrlPrefix(raw: string): string {
  const str = String(raw || '').trim();
  const commaIdx = str.indexOf(',');
  if (str.startsWith('data:') && commaIdx >= 0) {
    return str.slice(commaIdx + 1).trim();
  }
  return str;
}

export function validateDriveWebhookUrl(rawUrl: string): string | null {
  const url = rawUrl.trim();
  if (!isValidHttpUrl(url)) {
    return 'Google Drive webhook URL is not configured yet. Open Setup & Scripts -> Endpoints & Keys.';
  }
  if (url.includes('drive.google.com') || url.includes('docs.google.com')) {
    return 'You pasted a Google Drive/Sheets link instead of the deployed Apps Script Web App URL (should end with /exec).';
  }
  if (url.includes('script.google.com') && url.endsWith('/dev')) {
    return 'You pasted a /dev test URL. In Apps Script click Deploy -> New deployment -> Web app and copy the /exec URL.';
  }
  if (url.includes('script.google.com') && url.includes('/edit')) {
    return 'You pasted the Apps Script editor link. Deploy it as a Web App and paste the /exec URL.';
  }
  return null;
}

function serializeSubmissionForDrive(sub: SubmissionRecord) {
  const files = sub.file_payloads
    ? Object.values(sub.file_payloads)
        .filter((f) => Boolean(f && f.base64 && f.name))
        .map((f) => ({
          name: f.name,
          mimeType: f.mimeType || 'application/octet-stream',
          base64: stripDataUrlPrefix(f.base64),
        }))
        .filter((f) => f.base64.length > 0 && f.base64.length <= MAX_SINGLE_FILE_BASE64_CHARS)
    : [];

  return {
    id: sub.id,
    session_id: sub.session_id,
    round_id: sub.round_id,
    round_number: sub.round_number ?? 1,
    participant_name: sub.participant_name || 'Participant',
    avatar_character: sub.avatar_character ?? '',
    escape_status: sub.escape_status ?? '',
    time_taken_seconds: Number(sub.time_taken_seconds || 0),
    answers: sub.answers ?? {},
    file_urls: Array.isArray(sub.file_urls) ? sub.file_urls : [],
    files,
    submitted_at: sub.submitted_at || new Date().toISOString(),
  };
}

function explainDriveHttpError(status: number, bodyText: string): string {
  const trimmed = bodyText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const snippet = trimmed ? ` (${trimmed.slice(0, 120)})` : '';

  if (status === 400) {
    return `Drive returned 400 Bad Request — verify Code.gs is deployed as a Web App ("Execute as: Me", "Who has access: Anyone"), the URL ends in /exec, and the payload is under 5 MB${snippet}`;
  }
  if (status === 401 || status === 403) {
    return `Drive access denied (${status}). Re-deploy Code.gs with "Who has access: Anyone".`;
  }
  if (status === 404) {
    return `Drive webhook URL not found (404). Make sure the deployment URL ends in /exec.`;
  }
  return `Drive webhook responded with status ${status}${snippet}.`;
}

async function parseDirectJson(
  response: Response
): Promise<{
  ok: boolean;
  error?: string;
  spreadsheet_url?: string;
  folder_url?: string;
  results?: Array<{ id?: string; synced?: boolean; file_urls?: string[] }>;
}> {
  const text = await response.text();
  if (!response.ok) {
    return { ok: false, error: explainDriveHttpError(response.status, text) };
  }
  try {
    return JSON.parse(text);
  } catch {
    if (text.trim().startsWith('<')) {
      return {
        ok: false,
        error:
          'Google returned an HTML page instead of JSON. Re-deploy Code.gs as Web App with "Who has access: Anyone" and use the /exec URL.',
      };
    }
    return { ok: false, error: 'Unexpected non-JSON response from Drive webhook.' };
  }
}

async function postSingleSubmission(
  webhookUrl: string,
  sub: SubmissionRecord
): Promise<{
  ok: boolean;
  fileUrls?: string[];
  spreadsheetUrl?: string;
  folderUrl?: string;
  error?: string;
}> {
  const payload = { submissions: [serializeSubmissionForDrive(sub)] };

  // Prefer server-side proxy (/api/drive-sync) to completely avoid browser CORS / Failed to fetch errors
  let json: {
    ok?: boolean;
    error?: string;
    spreadsheet_url?: string;
    folder_url?: string;
    results?: Array<{ id?: string; synced?: boolean; file_urls?: string[] }>;
  } | null = null;

  try {
    const proxyRes = await fetch('/api/drive-sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ webhookUrl: webhookUrl.trim(), payload }),
    });
    if (proxyRes.status !== 404) {
      json = (await proxyRes.json()) as typeof json;
    }
  } catch {
    // Fall back to direct fetch below if proxy is unavailable (e.g. static hosting)
  }

  if (!json) {
    const response = await fetch(webhookUrl.trim(), {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
    });
    json = await parseDirectJson(response);
  }

  if (!json?.ok) {
    return {
      ok: false,
      error: json?.error || 'Apps Script webhook reported an error.',
    };
  }

  const matched = (json.results || []).find((r) => r.id === sub.id) || (json.results || [])[0];
  return {
    ok: true,
    fileUrls: Array.isArray(matched?.file_urls) ? matched.file_urls : undefined,
    spreadsheetUrl: json.spreadsheet_url,
    folderUrl: json.folder_url,
  };
}

/**
 * Syncs submissions one at a time via the server-side /api/drive-sync proxy
 * to eliminate browser CORS ("Failed to fetch") and oversized payload 400 errors.
 */
export async function syncSubmissionsToDrive(
  webhookUrl: string,
  submissions: SubmissionRecord[]
): Promise<DriveSyncResponse> {
  const validationError = validateDriveWebhookUrl(webhookUrl);
  if (validationError) {
    return {
      ok: false,
      syncedIds: [],
      error: validationError,
    };
  }

  if (submissions.length === 0) {
    return { ok: true, syncedIds: [] };
  }

  const syncedIds: string[] = [];
  const fileUrlsById: Record<string, string[]> = {};
  let spreadsheetUrl: string | undefined;
  let folderUrl: string | undefined;
  let lastError: string | undefined;
  let failedCount = 0;

  for (const sub of submissions) {
    try {
      const res = await postSingleSubmission(webhookUrl, sub);
      if (res.ok) {
        syncedIds.push(sub.id);
        if (res.fileUrls) fileUrlsById[sub.id] = res.fileUrls;
        if (res.spreadsheetUrl) spreadsheetUrl = res.spreadsheetUrl;
        if (res.folderUrl) folderUrl = res.folderUrl;
      } else {
        failedCount += 1;
        lastError = res.error || `Failed syncing ${sub.participant_name}.`;
      }
    } catch (err) {
      failedCount += 1;
      lastError =
        err instanceof Error
          ? `${err.message} — Make sure Code.gs is deployed as Web App ("Who has access: Anyone") ending in /exec.`
          : 'Network error calling Drive webhook.';
    }
  }

  if (syncedIds.length === 0) {
    return {
      ok: false,
      syncedIds: [],
      failedCount,
      error: lastError || 'Google Drive sync failed.',
    };
  }

  return {
    ok: failedCount === 0,
    syncedIds,
    fileUrlsById,
    spreadsheetUrl,
    folderUrl,
    failedCount,
    error: failedCount > 0 ? lastError : undefined,
  };
}

/**
 * Verifies the Google Apps Script Web App URL via the server-side /api/drive-test proxy.
 */
export async function testDriveWebhook(
  webhookUrl: string
): Promise<{ ok: boolean; message: string }> {
  const validationError = validateDriveWebhookUrl(webhookUrl);
  if (validationError) return { ok: false, message: validationError };

  try {
    const proxyRes = await fetch('/api/drive-test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ webhookUrl: webhookUrl.trim() }),
    });
    if (proxyRes.status !== 404) {
      const data = (await proxyRes.json()) as { ok?: boolean; message?: string };
      return {
        ok: Boolean(data.ok),
        message: data.message || 'Unable to verify webhook.',
      };
    }
  } catch {
    // Fall back to direct check if proxy is not available
  }

  try {
    const res = await fetch(webhookUrl.trim(), {
      method: 'GET',
      redirect: 'follow',
    });
    const text = await res.text();
    if (!res.ok) {
      return { ok: false, message: explainDriveHttpError(res.status, text) };
    }
    try {
      const json = JSON.parse(text) as { ok?: boolean; folder?: string };
      if (json.ok) {
        return {
          ok: true,
          message: `Connected! Ready to write to Drive folder "${json.folder || 'Vecnas_Paradox_Responses'}".`,
        };
      }
      return { ok: false, message: 'Endpoint responded, but ok was false.' };
    } catch {
      return {
        ok: false,
        message:
          'Received HTML instead of JSON. Ensure Code.gs is deployed as a Web App ("Who has access: Anyone") using the /exec URL.',
      };
    }
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? `${err.message} — Re-deploy Code.gs with "Who has access: Anyone" and use the /exec URL.`
          : 'Network error reaching Drive webhook.',
    };
  }
}
