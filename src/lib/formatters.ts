import type { UploadedFilePayload } from '../types/event';

export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB direct Drive limit
export const MAX_INLINE_BASE64_BYTES = Math.floor(3.2 * 1024 * 1024); // ~3.2 MB inline JSON proxy limit

export const ACCEPT_ALL_FILE_HINT =
  'DOCX, PDF, ZIP, RAR, 7Z, PNG/JPG, code, or any file (up to 2 GB)';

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

export function makeId(_prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40; // version 4
    bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant 10xx
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function inferMimeType(file: File): string {
  if (file.type && file.type.trim()) return file.type;
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const map: Record<string, string> = {
    pdf: 'application/pdf',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ppt: 'application/vnd.ms-powerpoint',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    zip: 'application/zip',
    rar: 'application/vnd.rar',
    '7z': 'application/x-7z-compressed',
    tar: 'application/x-tar',
    gz: 'application/gzip',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    svg: 'image/svg+xml',
    json: 'application/json',
    tson: 'text/plain',
    csv: 'text/csv',
    txt: 'text/plain',
    md: 'text/markdown',
    mp4: 'video/mp4',
  };
  return map[ext] || 'application/octet-stream';
}

export function readFileAsPayload(file: File): Promise<UploadedFilePayload> {
  return new Promise((resolve, reject) => {
    if (file.size <= 0) {
      reject(new Error('Selected file is empty.'));
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      reject(new Error('File exceeds the 2 GB maximum limit.'));
      return;
    }

    const mime = inferMimeType(file);

    // Large files (>3.2 MB up to 2 GB) bypass base64 encoding to avoid browser/proxy memory caps
    // and stream directly to Google Drive via resumable upload.
    if (file.size > MAX_INLINE_BASE64_BYTES) {
      resolve({
        name: file.name,
        mimeType: mime,
        size: file.size,
        base64: '',
        isLargeDirect: true,
      });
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
        previewUrl: mime.startsWith('image/') && file.size <= 2 * 1024 * 1024 ? result : undefined,
        isLargeDirect: false,
      });
    };
    reader.readAsDataURL(file);
  });
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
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

/**
 * Returns a human-readable Pass ID (e.g. "HK-2K27-144"), or null if the ref is
 * a raw UUID or internal system reference (like "sheet-3", "onspot-...").
 */
export function getVisiblePassId(regRef?: string | null): string | null {
  const value = String(regRef ?? '').trim();
  if (!value) return null;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    return null;
  }
  if (/^(sheet|onspot|online)-/i.test(value)) {
    return null;
  }
  return value;
}


