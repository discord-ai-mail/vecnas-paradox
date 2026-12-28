import { isValidHttpUrl } from './config';
import type { SubmissionRecord } from '../types/event';

export interface DriveLinks {
  spreadsheetUrl?: string;
  folderUrl?: string;
  updatedAt?: string;
}

export interface DriveSyncResponse {
  ok: boolean;
  syncedIds: string[];
  fileUrlsById?: Record<string, string[]>;
  errorsById?: Record<string, string>;
  spreadsheetUrl?: string;
  folderUrl?: string;
  failedCount?: number;
  error?: string;
}

const DRIVE_LINKS_KEY = 'vecnas_paradox_drive_links_v1';
const MAX_SINGLE_FILE_BASE64_CHARS = Math.floor(4.35 * 1024 * 1024); // ~3.2 MB binary (safe for serverless JSON cap)
const RESUMABLE_CHUNK_BYTES = 8 * 1024 * 1024; // 8 MB chunks (multiple of 256 KB required by Drive API)

export function loadDriveLinks(): DriveLinks {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(DRIVE_LINKS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as DriveLinks;
    return {
      spreadsheetUrl:
        parsed.spreadsheetUrl && isValidHttpUrl(parsed.spreadsheetUrl)
          ? parsed.spreadsheetUrl
          : undefined,
      folderUrl:
        parsed.folderUrl && isValidHttpUrl(parsed.folderUrl) ? parsed.folderUrl : undefined,
      updatedAt: parsed.updatedAt,
    };
  } catch {
    return {};
  }
}

export function saveDriveLinks(next: DriveLinks): DriveLinks {
  const prev = loadDriveLinks();
  const merged: DriveLinks = {
    spreadsheetUrl:
      next.spreadsheetUrl && isValidHttpUrl(next.spreadsheetUrl)
        ? next.spreadsheetUrl
        : prev.spreadsheetUrl,
    folderUrl:
      next.folderUrl && isValidHttpUrl(next.folderUrl) ? next.folderUrl : prev.folderUrl,
    updatedAt: new Date().toISOString(),
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(DRIVE_LINKS_KEY, JSON.stringify(merged));
    } catch {
      // Ignore storage quota errors
    }
  }
  return merged;
}

function stripDataUrlPrefix(raw: string): string {
  const str = String(raw || '').trim();
  const commaIdx = str.indexOf(',');
  if (str.startsWith('data:') && commaIdx >= 0) {
    return str.slice(commaIdx + 1).trim();
  }
  return str;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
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
        .filter((f) => Boolean(f && !f.isLargeDirect && f.base64 && f.name))
        .map((f) => ({
          name: f.name,
          mimeType: f.mimeType || 'application/octet-stream',
          base64: stripDataUrlPrefix(f.base64),
        }))
        .filter((f) => f.base64.length > 0 && f.base64.length <= MAX_SINGLE_FILE_BASE64_CHARS)
    : [];

  const combinedUrls = new Set<string>();
  for (const u of sub.file_urls || []) {
    if (u && isValidHttpUrl(u)) combinedUrls.add(u.trim());
  }
  if (sub.file_payloads) {
    for (const f of Object.values(sub.file_payloads)) {
      if (f?.driveFileUrl && isValidHttpUrl(f.driveFileUrl)) {
        combinedUrls.add(f.driveFileUrl.trim());
      }
    }
  }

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
    file_urls: Array.from(combinedUrls),
    external_links: sub.external_links ?? {},
    files,
    submitted_at: sub.submitted_at || new Date().toISOString(),
  };
}

function explainDriveHttpError(status: number, bodyText: string): string {
  const trimmed = bodyText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const snippet = trimmed ? ` (${trimmed.slice(0, 120)})` : '';

  if (status === 400) {
    return `Drive returned 400 Bad Request — verify Code.gs is deployed as a Web App ("Execute as: Me", "Who has access: Anyone") ending in /exec${snippet}`;
  }
  if (status === 401 || status === 403) {
    return `Drive access denied (${status}). Re-deploy Code.gs with "Who has access: Anyone".`;
  }
  if (status === 404) {
    return `Drive webhook URL not found (404). Make sure the deployment URL ends in /exec.`;
  }
  return `Drive webhook responded with status ${status}${snippet}.`;
}

interface WebhookJsonPayload {
  ok?: boolean;
  retryable?: boolean;
  error?: string;
  uploadUrl?: string;
  fileName?: string;
  spreadsheet_url?: string;
  folder_url?: string;
  results?: Array<{ id?: string; synced?: boolean; file_urls?: string[] }>;
}

async function postJsonToWebhook(
  webhookUrl: string,
  payload: Record<string, unknown>
): Promise<{
  ok: boolean;
  retryable?: boolean;
  error?: string;
  uploadUrl?: string;
  fileName?: string;
  spreadsheet_url?: string;
  folder_url?: string;
  results?: Array<{ id?: string; synced?: boolean; file_urls?: string[] }>;
}> {
  let json: WebhookJsonPayload | null = null;

  try {
    const proxyRes = await fetch('/api/drive-sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ webhookUrl: webhookUrl.trim(), payload }),
    });
    if (proxyRes.status !== 404) {
      json = (await proxyRes.json()) as WebhookJsonPayload;
    }
  } catch {
    // Fall back to direct fetch below if proxy is unavailable (e.g. static hosting)
  }

  let parsed: WebhookJsonPayload | null = json;
  if (!parsed) {
    const response = await fetch(webhookUrl.trim(), {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
    });
    const text = await response.text();
    if (!response.ok) {
      return { ok: false, error: explainDriveHttpError(response.status, text) };
    }
    try {
      parsed = JSON.parse(text) as WebhookJsonPayload;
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

  return {
    ok: Boolean(parsed?.ok),
    retryable: Boolean(parsed?.retryable),
    error: parsed?.error,
    uploadUrl: parsed?.uploadUrl,
    fileName: parsed?.fileName,
    spreadsheet_url: parsed?.spreadsheet_url,
    folder_url: parsed?.folder_url,
    results: parsed?.results,
  };
}

/**
 * Uploads a large file (up to 2 GB) directly from the browser to Google Drive
 * using a resumable upload session initiated by Code.gs.
 */
export async function uploadLargeFileToDriveResumable(params: {
  webhookUrl: string;
  file: File;
  participantName: string;
  roundNumber: 1 | 2;
  onProgress?: (percent: number) => void;
}): Promise<{ ok: boolean; fileUrl?: string; error?: string }> {
  const validationError = validateDriveWebhookUrl(params.webhookUrl);
  if (validationError) return { ok: false, error: validationError };

  const initRes = await postJsonToWebhook(params.webhookUrl, {
    action: 'init_resumable_upload',
    fileName: params.file.name,
    mimeType: params.file.type || 'application/octet-stream',
    fileSize: params.file.size,
    participantName: params.participantName,
    roundNumber: params.roundNumber,
    origin: typeof window !== 'undefined' ? window.location.origin : '',
  });

  if (initRes.folder_url) {
    saveDriveLinks({ folderUrl: initRes.folder_url });
  }

  if (!initRes.ok || !initRes.uploadUrl) {
    return {
      ok: false,
      error:
        initRes.error ||
        'Direct 2 GB Drive upload is not enabled on this script yet. Paste a GitHub or Google Drive link alongside your submission.',
    };
  }

  const total = params.file.size;
  let offset = 0;

  while (offset < total) {
    const end = Math.min(offset + RESUMABLE_CHUNK_BYTES, total);
    const chunk = params.file.slice(offset, end);
    const contentRange = `bytes ${offset}-${end - 1}/${total}`;

    let res: Response;
    try {
      res = await fetch(initRes.uploadUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': params.file.type || 'application/octet-stream',
          'Content-Range': contentRange,
        },
        body: chunk,
      });
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? `Direct Drive stream blocked (${err.message}). Add a GitHub or Drive link as backup.`
            : 'Direct Drive upload network error.',
      };
    }

    if (res.status === 308) {
      const rangeHeader = res.headers.get('Range');
      if (rangeHeader) {
        const match = rangeHeader.match(/bytes=0-(\d+)/);
        offset = match ? Number(match[1]) + 1 : end;
      } else {
        offset = end;
      }
      params.onProgress?.(Math.min(99, Math.round((offset / total) * 100)));
      continue;
    }

    if (res.status === 200 || res.status === 201) {
      params.onProgress?.(100);
      try {
        const data = (await res.json()) as { id?: string; webViewLink?: string };
        const fileUrl =
          data.webViewLink ||
          (data.id ? `https://drive.google.com/file/d/${data.id}/view` : undefined);
        return { ok: true, fileUrl };
      } catch {
        return { ok: true };
      }
    }

    return {
      ok: false,
      error: `Google Drive rejected chunk (HTTP ${res.status}). Re-try or attach a Drive/GitHub link.`,
    };
  }

  return { ok: false, error: 'Upload ended without confirmation from Google Drive.' };
}

async function postSingleSubmissionWithRetry(
  webhookUrl: string,
  sub: SubmissionRecord,
  maxAttempts = 3
): Promise<{
  ok: boolean;
  fileUrls?: string[];
  spreadsheetUrl?: string;
  folderUrl?: string;
  error?: string;
}> {
  const payload = { submissions: [serializeSubmissionForDrive(sub)] };
  let lastError = 'Apps Script webhook reported an error.';

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const json = await postJsonToWebhook(webhookUrl, payload);
      if (json.ok) {
        if (json.spreadsheet_url || json.folder_url) {
          saveDriveLinks({
            spreadsheetUrl: json.spreadsheet_url,
            folderUrl: json.folder_url,
          });
        }
        const matched = (json.results || []).find((r) => r.id === sub.id) || (json.results || [])[0];
        return {
          ok: true,
          fileUrls: Array.isArray(matched?.file_urls) ? matched.file_urls : undefined,
          spreadsheetUrl: json.spreadsheet_url,
          folderUrl: json.folder_url,
        };
      }
      lastError = json.error || lastError;
      if (attempt < maxAttempts && (json.retryable || /busy|timeout|lock/i.test(lastError))) {
        // Jittered backoff so 10-15 simultaneous teams stagger cleanly into LockService
        const delayMs = 600 * attempt + Math.floor(Math.random() * 700);
        await sleep(delayMs);
        continue;
      }
      break;
    } catch (err) {
      lastError =
        err instanceof Error
          ? `${err.message} — Make sure Code.gs is deployed as Web App ("Who has access: Anyone") ending in /exec.`
          : 'Network error calling Drive webhook.';
      if (attempt < maxAttempts) {
        await sleep(600 * attempt + Math.floor(Math.random() * 600));
        continue;
      }
    }
  }

  return { ok: false, error: lastError };
}

/**
 * Syncs submissions one at a time via /api/drive-sync proxy (or direct fallback)
 * with retry/backoff to handle 10–15 concurrent team submissions safely.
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
  const errorsById: Record<string, string> = {};
  let spreadsheetUrl: string | undefined;
  let folderUrl: string | undefined;
  let lastError: string | undefined;
  let failedCount = 0;

  for (const sub of submissions) {
    const res = await postSingleSubmissionWithRetry(webhookUrl, sub, 3);
    if (res.ok) {
      syncedIds.push(sub.id);
      if (res.fileUrls) fileUrlsById[sub.id] = res.fileUrls;
      if (res.spreadsheetUrl) spreadsheetUrl = res.spreadsheetUrl;
      if (res.folderUrl) folderUrl = res.folderUrl;
    } else {
      failedCount += 1;
      lastError = res.error || `Failed syncing ${sub.participant_name}.`;
      errorsById[sub.id] = lastError;
    }
  }

  if (syncedIds.length === 0) {
    return {
      ok: false,
      syncedIds: [],
      errorsById,
      failedCount,
      error: lastError || 'Google Drive sync failed.',
    };
  }

  return {
    ok: failedCount === 0,
    syncedIds,
    fileUrlsById,
    errorsById,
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
): Promise<{ ok: boolean; message: string; folderUrl?: string; spreadsheetUrl?: string }> {
  const validationError = validateDriveWebhookUrl(webhookUrl);
  if (validationError) return { ok: false, message: validationError };

  try {
    const proxyRes = await fetch('/api/drive-test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ webhookUrl: webhookUrl.trim() }),
    });
    if (proxyRes.status !== 404) {
      const data = (await proxyRes.json()) as {
        ok?: boolean;
        message?: string;
        folder_url?: string;
        spreadsheet_url?: string;
      };
      if (data.folder_url || data.spreadsheet_url) {
        saveDriveLinks({
          folderUrl: data.folder_url,
          spreadsheetUrl: data.spreadsheet_url,
        });
      }
      return {
        ok: Boolean(data.ok),
        message: data.message || 'Unable to verify webhook.',
        folderUrl: data.folder_url,
        spreadsheetUrl: data.spreadsheet_url,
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
      const json = JSON.parse(text) as {
        ok?: boolean;
        folder?: string;
        folder_url?: string;
        spreadsheet_url?: string;
      };
      if (json.ok) {
        if (json.folder_url || json.spreadsheet_url) {
          saveDriveLinks({
            folderUrl: json.folder_url,
            spreadsheetUrl: json.spreadsheet_url,
          });
        }
        return {
          ok: true,
          message: `Connected! Ready to write to Drive folder "${json.folder || 'Vecnas_Paradox_Responses'}".`,
          folderUrl: json.folder_url,
          spreadsheetUrl: json.spreadsheet_url,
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
