import type { UploadedFilePayload } from '../types/event';

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

export const ALLOWED_UPLOAD_MIME_PREFIXES = [
  'image/',
  'application/pdf',
  'text/',
  'application/json',
  'application/javascript',
  'application/x-javascript',
  'application/zip',
  'application/x-zip-compressed',
];

const ALLOWED_CODE_EXT_REGEX =
  /\.(txt|md|json|csv|xml|html|css|js|mjs|ts|tsx|jsx|py|java|c|cpp|h|cs|go|rs|php|rb|sh|sql|pdf|zip|png|jpe?g|gif|webp|svg)$/i;

export function formatClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

export function makeId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function readFileAsPayload(file: File): Promise<UploadedFilePayload> {
  return new Promise((resolve, reject) => {
    if (file.size > MAX_UPLOAD_BYTES) {
      reject(new Error('File exceeds the 5 MB limit.'));
      return;
    }

    const mime = file.type || 'application/octet-stream';
    const isAllowed =
      ALLOWED_UPLOAD_MIME_PREFIXES.some((prefix) => mime.toLowerCase().startsWith(prefix)) ||
      ALLOWED_CODE_EXT_REGEX.test(file.name);
    if (!isAllowed) {
      reject(new Error('Allowed formats: code/text files, images, PDF, JSON, CSV, or ZIP archives.'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      resolve({
        name: file.name,
        mimeType: mime,
        size: file.size,
        base64,
        previewUrl: mime.startsWith('image/') ? result : undefined,
      });
    };
    reader.readAsDataURL(file);
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function toLocalDateTimeInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function formatScheduledTime(iso: string | null, nowMs = Date.now()): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date(nowMs);
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const timeStr = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (sameDay) return `Today, ${timeStr}`;
  const dateStr = d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  return `${dateStr}, ${timeStr}`;
}

