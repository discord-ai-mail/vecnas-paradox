import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Clock,
  CloudUpload,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FileText,
  FolderOpen,
  Gauge,
  Image as ImageIcon,
  LayoutGrid,
  Link2,
  List,
  Paperclip,
  Search,
  Table2,
  Trophy,
  X,
} from 'lucide-react';
import type {
  EventRound,
  ParticipantSession,
  RoundQuestion,
  SubmissionRecord,
  UploadedFilePayload,
} from '../types/event';
import { isValidHttpUrl } from '../lib/config';
import { loadDriveLinks } from '../lib/driveSync';
import { formatBytes, formatClock } from '../lib/formatters';
import { CharacterAvatar } from './CharacterAvatar';

interface ResponsesViewerProps {
  rounds: EventRound[];
  activeRound: EventRound | undefined;
  questions: RoundQuestion[];
  sessions: ParticipantSession[];
  submissions: SubmissionRecord[];
  driveBusy: boolean;
  onSyncAllToDrive: () => Promise<void>;
  onInspectSession: (sessionId: string) => void;
}

type ViewMode = 'form' | 'question' | 'table';
type StatusFilter = 'all' | 'escaped' | 'trapped' | 'pending_drive' | 'synced_drive';
type SortMode = 'latest' | 'fastest' | 'slowest' | 'most_answered' | 'name';

function looksLikeCode(text: string): boolean {
  if (!text || text.length < 18) return false;
  const hasNewline = text.includes('\n');
  const codeSignals =
    /(^|\s)(def |function |const |let |var |class |import |export |return |#include|public static|console\.log|System\.out|printf\(|SELECT |INSERT |UPDATE )/m.test(
      text
    ) ||
    (hasNewline && /[{}();=>]/.test(text));
  return codeSignals;
}

function isTextLikeFile(file: UploadedFilePayload): boolean {
  const mime = (file.mimeType || '').toLowerCase();
  if (
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    mime === 'application/javascript' ||
    mime === 'application/x-javascript' ||
    mime === 'application/xml'
  ) {
    return true;
  }
  return /\.(txt|md|json|csv|xml|html|css|js|mjs|ts|tsx|jsx|py|java|c|cpp|h|cs|go|rs|php|rb|sh|sql)$/i.test(
    file.name
  );
}

function decodeBase64ToBytes(rawBase64: string): Uint8Array {
  const str = String(rawBase64 || '').trim();
  const commaIdx = str.indexOf(',');
  const pure = str.startsWith('data:') && commaIdx >= 0 ? str.slice(commaIdx + 1).trim() : str;
  const binary = window.atob(pure);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeBase64Text(rawBase64: string): string {
  try {
    const bytes = decodeBase64ToBytes(rawBase64);
    const decoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    return decoded.length > 16000 ? `${decoded.slice(0, 16000)}\n\n... (preview truncated)` : decoded;
  } catch {
    return '';
  }
}

function downloadUploadedFile(file: UploadedFilePayload): void {
  try {
    const bytes = decodeBase64ToBytes(file.base64);
    const blob = new Blob([bytes.buffer as ArrayBuffer], {
      type: file.mimeType || 'application/octet-stream',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name || 'submission-file';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  } catch {
    // Ignore invalid base64 payload
  }
}

function safeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function triggerDownload(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

interface ResponseAnswerCardProps {
  question?: RoundQuestion;
  questionId: string;
  answerValue: string;
  filePayload?: UploadedFilePayload;
  externalLink?: string;
  driveUrls?: string[];
  compact?: boolean;
}

/**
 * Reusable rich answer card rendering code blocks (with line numbers & copy),
 * file uploads (inline preview, safe download, Drive link), external links, MCQ badges, and formatted text.
 */
export function ResponseAnswerCard({
  question,
  questionId,
  answerValue,
  filePayload,
  externalLink,
  driveUrls = [],
  compact = false,
}: ResponseAnswerCardProps) {
  const [copied, setCopied] = useState(false);
  const [showTextPreview, setShowTextPreview] = useState(false);
  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);

  const qType = question?.question_type;
  const promptText = question?.prompt || `Question ${questionId.slice(0, 8)}`;
  const isFile = qType === 'file_upload' || Boolean(filePayload) || Boolean(externalLink);
  const isCode = !isFile && (qType === 'cipher' || looksLikeCode(answerValue));
  const safeDriveUrls = driveUrls.filter((u) => isValidHttpUrl(u));
  const safeExternalLink = externalLink && isValidHttpUrl(externalLink) ? externalLink.trim() : undefined;

  const decodedTextPreview = useMemo(() => {
    if (!showTextPreview || !filePayload || !isTextLikeFile(filePayload)) return '';
    return decodeBase64Text(filePayload.base64);
  }, [showTextPreview, filePayload]);

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  const typeBadge = isFile
    ? { label: 'File Upload', icon: Paperclip, cls: 'text-[#F59E0B] border-[#F59E0B]/30 bg-[#F59E0B]/10' }
    : isCode
      ? {
          label: qType === 'cipher' ? 'Cipher / Code' : 'Code',
          icon: Code2,
          cls: 'text-[#00F0FF] border-[#00F0FF]/30 bg-[#00F0FF]/10',
        }
      : qType === 'mcq'
        ? { label: 'MCQ', icon: Check, cls: 'text-[#34D399] border-[#34D399]/30 bg-[#34D399]/10' }
        : { label: qType === 'long_text' ? 'Long Text' : 'Text', icon: FileText, cls: 'text-[#CBD5E1] border-white/15 bg-white/5' };

  const TypeIcon = typeBadge.icon;
  const codeLines = isCode ? (answerValue || '').split('\n') : [];

  return (
    <div className={`rounded-lg border border-white/10 bg-[#050508] ${compact ? 'p-3' : 'p-4'}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider ${typeBadge.cls}`}
            >
              <TypeIcon className="h-3 w-3" />
              {typeBadge.label}
            </span>
            {question && (
              <span className="font-mono text-[10px] text-[#64748B]">{question.points} pts</span>
            )}
          </div>
          <p className="mt-1.5 text-xs font-medium text-[#CBD5E1]">{promptText}</p>
        </div>

        {!isFile && answerValue && (
          <button
            type="button"
            onClick={() => void handleCopy(answerValue)}
            className="inline-flex cursor-pointer items-center gap-1 rounded border border-white/10 bg-[#0A101A] px-2 py-1 text-[11px] text-[#94A3B8] hover:border-white/25 hover:text-white"
          >
            {copied ? <Check className="h-3 w-3 text-[#00F0FF]" /> : <Copy className="h-3 w-3" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        )}
      </div>

      <div className="mt-3">
        {isFile ? (
          <div className="space-y-3">
            {filePayload ? (
              <div className="rounded-lg border border-white/10 bg-[#0A101A] p-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    {filePayload.mimeType.startsWith('image/') ? (
                      <ImageIcon className="h-4 w-4 shrink-0 text-[#F59E0B]" />
                    ) : isTextLikeFile(filePayload) ? (
                      <FileCode2 className="h-4 w-4 shrink-0 text-[#00F0FF]" />
                    ) : (
                      <Paperclip className="h-4 w-4 shrink-0 text-[#CBD5E1]" />
                    )}
                    <div className="min-w-0">
                      <p className="truncate font-mono text-xs font-medium text-[#F8FAFC]">
                        {filePayload.name}
                      </p>
                      <p className="text-[11px] text-[#94A3B8]">
                        {filePayload.mimeType || 'file'} · {formatBytes(filePayload.size)}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {filePayload.base64 && isTextLikeFile(filePayload) && (
                      <button
                        type="button"
                        onClick={() => setShowTextPreview((prev) => !prev)}
                        className="cursor-pointer rounded-md border border-white/15 bg-[#050508] px-2.5 py-1 text-[11px] font-medium text-[#CBD5E1] hover:border-[#00F0FF]/50 hover:text-white"
                      >
                        {showTextPreview ? 'Hide Code/Text' : 'Preview Code/Text'}
                      </button>
                    )}
                    {filePayload.base64 ? (
                      <button
                        type="button"
                        onClick={() => downloadUploadedFile(filePayload)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#00F0FF]/40 bg-[#00F0FF]/10 px-2.5 py-1 text-[11px] font-medium text-[#00F0FF] hover:bg-[#00F0FF]/20"
                      >
                        <Download className="h-3 w-3" />
                        Download
                      </button>
                    ) : filePayload.driveFileUrl && isValidHttpUrl(filePayload.driveFileUrl) ? (
                      <a
                        href={filePayload.driveFileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-[#00F0FF]/40 bg-[#00F0FF]/10 px-2.5 py-1 text-[11px] font-medium text-[#00F0FF] hover:bg-[#00F0FF]/20"
                      >
                        <ExternalLink className="h-3 w-3" />
                        Open in Drive
                      </a>
                    ) : (
                      <span className="font-mono text-[11px] text-[#FCD34D]">
                        {typeof filePayload.uploadProgress === 'number' && filePayload.uploadProgress < 100
                          ? `Uploading ${filePayload.uploadProgress}%`
                          : 'Direct Drive upload'}
                      </span>
                    )}
                  </div>
                </div>

                {filePayload.previewUrl && filePayload.mimeType.startsWith('image/') && (
                  <button
                    type="button"
                    onClick={() => setZoomImageUrl(filePayload.previewUrl || null)}
                    className="mt-3 block cursor-zoom-in overflow-hidden rounded-md border border-white/10"
                    aria-label={`Preview ${filePayload.name}`}
                  >
                    <img
                      src={filePayload.previewUrl}
                      alt={filePayload.name}
                      className="max-h-56 w-auto object-contain"
                    />
                  </button>
                )}

                {showTextPreview && decodedTextPreview && (
                  <div className="mt-3 overflow-hidden rounded-md border border-white/10 bg-[#050508]">
                    <div className="flex items-center justify-between border-b border-white/10 px-3 py-1.5">
                      <span className="font-mono text-[10px] uppercase tracking-wider text-[#94A3B8]">
                        {filePayload.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopy(decodedTextPreview)}
                        className="inline-flex cursor-pointer items-center gap-1 text-[10px] text-[#00F0FF] hover:underline"
                      >
                        {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        {copied ? 'Copied' : 'Copy contents'}
                      </button>
                    </div>
                    <pre className="max-h-72 overflow-auto p-3 font-mono text-xs leading-relaxed text-[#E2E8F0]">
                      {decodedTextPreview}
                    </pre>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-white/15 bg-[#0A101A]/60 px-3.5 py-2.5 text-xs text-[#CBD5E1]">
                <span className="font-mono text-[#F8FAFC]">{answerValue || 'No file attached'}</span>
                {safeDriveUrls.length === 0 && (
                  <span className="mt-1 block text-[11px] text-[#94A3B8]">
                    File binary stays on the submitting browser until synced to Google Drive.
                  </span>
                )}
              </div>
            )}

            {safeExternalLink && (
              <a
                href={safeExternalLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-[#34D399]/35 bg-[#34D399]/10 px-2.5 py-1.5 text-[11px] font-medium text-[#34D399] hover:bg-[#34D399]/20"
              >
                <Link2 className="h-3 w-3 shrink-0" />
                <span className="truncate">{safeExternalLink}</span>
              </a>
            )}

            {safeDriveUrls.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {safeDriveUrls.map((url, idx) => (
                  <a
                    key={url}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#00F0FF]/35 bg-[#00F0FF]/10 px-2.5 py-1 text-[11px] font-medium text-[#00F0FF] hover:bg-[#00F0FF]/20"
                  >
                    <ExternalLink className="h-3 w-3" />
                    Open Link {safeDriveUrls.length > 1 ? idx + 1 : ''}
                  </a>
                ))}
              </div>
            )}
          </div>
        ) : isCode ? (
          <div className="max-h-72 overflow-auto rounded-lg border border-[#00F0FF]/20 bg-[#070B12] p-3 font-mono text-xs leading-relaxed">
            {answerValue ? (
              codeLines.map((line, i) => (
                <div key={i} className="flex gap-3">
                  <span className="w-6 shrink-0 select-none text-right text-[#475569]">
                    {i + 1}
                  </span>
                  <span className="whitespace-pre text-[#67E8F9]">{line || ' '}</span>
                </div>
              ))
            ) : (
              <span className="text-[#64748B]">—</span>
            )}
          </div>
        ) : (
          <div className="rounded-lg border border-white/10 bg-[#0A101A]/75 px-3.5 py-2.5 text-sm leading-relaxed text-[#F8FAFC]">
            <p className="whitespace-pre-wrap break-words">{answerValue || '—'}</p>
          </div>
        )}
      </div>

      {zoomImageUrl &&
        createPortal(
          <div
            className="fixed inset-0 z-[120] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label="Expanded file preview"
            onClick={() => setZoomImageUrl(null)}
          >
            <button
              type="button"
              onClick={() => setZoomImageUrl(null)}
              aria-label="Close preview"
              className="absolute right-5 top-5 cursor-pointer rounded-full border border-white/20 bg-[#0A101A] p-2 text-white hover:border-[#00F0FF]"
            >
              <X className="h-5 w-5" />
            </button>
            <img
              src={zoomImageUrl}
              alt={filePayload?.name || 'Uploaded image'}
              className="max-h-[88vh] max-w-[92vw] rounded-lg border border-white/15 object-contain"
              onClick={(e) => e.stopPropagation()}
            />
          </div>,
          document.body
        )}
    </div>
  );
}

export function ResponsesViewer({
  rounds,
  activeRound,
  questions,
  sessions,
  submissions,
  driveBusy,
  onSyncAllToDrive,
  onInspectSession,
}: ResponsesViewerProps) {
  const [viewMode, setViewMode] = useState<ViewMode>('form');
  const [scopeRound, setScopeRound] = useState<'active' | 'all'>('active');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortMode, setSortMode] = useState<SortMode>('latest');
  const [search, setSearch] = useState('');
  const [selectedQuestionId, setSelectedQuestionId] = useState<string>('');
  const driveLinks = loadDriveLinks();

  const scopedRoundIds = useMemo(
    () =>
      scopeRound === 'all'
        ? rounds.map((r) => r.id)
        : activeRound
          ? [activeRound.id]
          : [],
    [scopeRound, rounds, activeRound]
  );

  const scopedQuestions = useMemo(
    () =>
      questions
        .filter((q) => scopedRoundIds.includes(q.round_id))
        .sort((a, b) => a.order_index - b.order_index),
    [questions, scopedRoundIds]
  );

  const qById = useMemo(() => {
    const map = new Map<string, RoundQuestion>();
    for (const q of questions) map.set(q.id, q);
    return map;
  }, [questions]);

  const sessionById = useMemo(() => {
    const map = new Map<string, ParticipantSession>();
    for (const s of sessions) map.set(s.id, s);
    return map;
  }, [sessions]);

  const roundNumberById = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of rounds) map.set(r.id, r.round_number);
    return map;
  }, [rounds]);

  const roundDurationById = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of rounds) map.set(r.id, Math.max(1, r.duration_seconds || 1800));
    return map;
  }, [rounds]);

  const countAnswered = (sub: SubmissionRecord) =>
    Object.values(sub.answers || {}).filter((v) => String(v ?? '').trim()).length;

  const speedRankBySubId = useMemo(() => {
    const scoped = submissions
      .filter((s) => scopedRoundIds.includes(s.round_id))
      .sort((a, b) => (a.time_taken_seconds || 0) - (b.time_taken_seconds || 0));
    const map = new Map<string, number>();
    scoped.forEach((s, idx) => map.set(s.id, idx + 1));
    return map;
  }, [submissions, scopedRoundIds]);

  const scopedStats = useMemo(() => {
    const scoped = submissions.filter((s) => scopedRoundIds.includes(s.round_id));
    if (scoped.length === 0) {
      return {
        fastestSec: 0,
        avgSec: 0,
        avgSecPerQ: 0,
        syncedCount: 0,
        pendingCount: 0,
        fastestName: '',
        speedBars: [] as Array<{
          id: string;
          sessionId: string;
          name: string;
          timeSec: number;
          ratioPct: number;
          secPerQ: number;
          escaped: boolean;
        }>,
      };
    }
    const sorted = [...scoped].sort(
      (a, b) => (a.time_taken_seconds || 0) - (b.time_taken_seconds || 0)
    );
    const totalSec = scoped.reduce((acc, s) => acc + Math.max(0, s.time_taken_seconds || 0), 0);
    const totalAns = scoped.reduce((acc, s) => acc + countAnswered(s), 0);
    const syncedCount = scoped.filter((s) => s.drive_synced).length;
    return {
      fastestSec: Math.max(0, sorted[0].time_taken_seconds || 0),
      fastestName: sorted[0].participant_name,
      avgSec: Math.round(totalSec / scoped.length),
      avgSecPerQ: totalAns > 0 ? Math.round((totalSec / totalAns) * 10) / 10 : 0,
      syncedCount,
      pendingCount: scoped.length - syncedCount,
      speedBars: sorted.slice(0, 12).map((s) => {
        const dur = roundDurationById.get(s.round_id) || 1800;
        const ans = countAnswered(s);
        const sess = sessionById.get(s.session_id);
        const esc = (s.escape_status || sess?.escape_status) === 'escaped_real_world';
        return {
          id: s.id,
          sessionId: s.session_id,
          name: s.participant_name,
          timeSec: Math.max(0, s.time_taken_seconds || 0),
          ratioPct: Math.min(100, Math.max(6, Math.round(((s.time_taken_seconds || 0) / dur) * 100))),
          secPerQ: ans > 0 ? Math.round(((s.time_taken_seconds || 0) / ans) * 10) / 10 : 0,
          escaped: esc,
        };
      }),
    };
  }, [submissions, scopedRoundIds, roundDurationById, sessionById]);

  const filteredSubmissions = useMemo(() => {
    const term = search.trim().toLowerCase();
    const list = submissions
      .filter((sub) => scopedRoundIds.includes(sub.round_id))
      .filter((sub) => {
        const sess = sessionById.get(sub.session_id);
        const esc = sub.escape_status || sess?.escape_status;
        if (statusFilter === 'escaped' && esc !== 'escaped_real_world') return false;
        if (statusFilter === 'trapped' && esc !== 'trapped_upside_down') return false;
        if (statusFilter === 'pending_drive' && sub.drive_synced) return false;
        if (statusFilter === 'synced_drive' && !sub.drive_synced) return false;
        if (!term) return true;
        if (sub.participant_name.toLowerCase().includes(term)) return true;
        for (const v of Object.values(sub.answers || {})) {
          if (String(v).toLowerCase().includes(term)) return true;
        }
        if (sub.external_links) {
          for (const l of Object.values(sub.external_links)) {
            if (String(l).toLowerCase().includes(term)) return true;
          }
        }
        if (sub.file_payloads) {
          for (const f of Object.values(sub.file_payloads)) {
            if (f.name.toLowerCase().includes(term)) return true;
          }
        }
        return false;
      });

    return [...list].sort((a, b) => {
      if (sortMode === 'fastest') return (a.time_taken_seconds || 0) - (b.time_taken_seconds || 0);
      if (sortMode === 'slowest') return (b.time_taken_seconds || 0) - (a.time_taken_seconds || 0);
      if (sortMode === 'most_answered') return countAnswered(b) - countAnswered(a);
      if (sortMode === 'name') return a.participant_name.localeCompare(b.participant_name);
      return new Date(b.submitted_at).getTime() - new Date(a.submitted_at).getTime();
    });
  }, [submissions, scopedRoundIds, statusFilter, sortMode, search, sessionById]);

  const unsyncedCount = submissions.filter((s) => !s.drive_synced).length;
  const totalScopedSessions = sessions.filter((s) => scopedRoundIds.includes(s.round_id)).length;
  const focusedQuestion =
    scopedQuestions.find((q) => q.id === selectedQuestionId) || scopedQuestions[0];

  const handleExportCsv = () => {
    const cols = scopedQuestions;
    const header = [
      'Round',
      'Participant Name',
      'Character',
      'Status',
      'Time Taken (s)',
      'Drive Synced',
      'Submitted At',
      ...cols.map((q, i) => `Q${i + 1}: ${q.prompt}`),
      'Drive File URLs',
    ];
    const rows = filteredSubmissions.map((sub) => {
      const sess = sessionById.get(sub.session_id);
      const rNum = sub.round_number ?? roundNumberById.get(sub.round_id) ?? 1;
      const esc = sub.escape_status || sess?.escape_status || '';
      return [
        `Round ${rNum}`,
        sub.participant_name,
        sub.avatar_character || sess?.avatar_character || '',
        esc,
        sub.time_taken_seconds,
        sub.drive_synced ? 'Yes' : 'No',
        sub.submitted_at,
        ...cols.map((q) => sub.answers?.[q.id] ?? ''),
        (sub.file_urls || []).join(' | '),
      ];
    });
    const csv = [header, ...rows].map((row) => row.map(safeCsvCell).join(',')).join('\n');
    const slug = scopeRound === 'all' ? 'all-rounds' : `round-${activeRound?.round_number ?? 1}`;
    triggerDownload(`vecnas-paradox-responses-${slug}.csv`, csv, 'text/csv;charset=utf-8');
  };

  const handleExportJson = () => {
    const payload = filteredSubmissions.map((sub) => ({
      ...sub,
      labeled_answers: Object.entries(sub.answers || {}).map(([qId, answer]) => ({
        question_id: qId,
        type: qById.get(qId)?.question_type || 'unknown',
        prompt: qById.get(qId)?.prompt || qId,
        answer,
        file_name: sub.file_payloads?.[qId]?.name || null,
      })),
    }));
    const slug = scopeRound === 'all' ? 'all-rounds' : `round-${activeRound?.round_number ?? 1}`;
    triggerDownload(
      `vecnas-paradox-responses-${slug}.json`,
      JSON.stringify(payload, null, 2),
      'application/json;charset=utf-8'
    );
  };

  return (
    <section className="mt-6 space-y-5">
      {/* Timing, Speed & Storage Analytics Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-white/10 bg-[#0A101A]/95 p-4">
          <div className="flex items-center gap-2 text-[11px] text-[#94A3B8]">
            <Trophy className="h-3.5 w-3.5 text-[#00F0FF]" />
            Fastest Submission
          </div>
          <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-[#F8FAFC]">
            {filteredSubmissions.length > 0 ? formatClock(scopedStats.fastestSec) : '—'}
          </p>
          <p className="truncate text-[11px] text-[#64748B]">
            {scopedStats.fastestName || 'No submissions yet'}
          </p>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#0A101A]/95 p-4">
          <div className="flex items-center gap-2 text-[11px] text-[#94A3B8]">
            <Clock className="h-3.5 w-3.5 text-[#34D399]" />
            Average Completion
          </div>
          <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-[#F8FAFC]">
            {filteredSubmissions.length > 0 ? formatClock(scopedStats.avgSec) : '—'}
          </p>
          <p className="text-[11px] text-[#64748B]">
            Joined: {totalScopedSessions} · Submitted: {scopedStats.syncedCount + scopedStats.pendingCount}
          </p>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#0A101A]/95 p-4">
          <div className="flex items-center gap-2 text-[11px] text-[#94A3B8]">
            <Gauge className="h-3.5 w-3.5 text-[#F59E0B]" />
            Average Pace
          </div>
          <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-[#F8FAFC]">
            {scopedStats.avgSecPerQ > 0 ? `${scopedStats.avgSecPerQ}s / Q` : '—'}
          </p>
          <p className="text-[11px] text-[#64748B]">
            Submission time locked
          </p>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#0A101A]/95 p-4">
          <div className="flex items-center gap-2 text-[11px] text-[#94A3B8]">
            <CloudUpload className="h-3.5 w-3.5 text-[#00F0FF]" />
            Backup
          </div>
          <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-[#F8FAFC]">
            {scopedStats.syncedCount}
            <span className="text-sm font-normal text-[#64748B]">
              {' '}
              / {scopedStats.syncedCount + scopedStats.pendingCount}
            </span>
          </p>
          {scopedStats.pendingCount > 0 && (
            <p className="text-[11px] text-[#FCD34D]">
              {scopedStats.pendingCount} queued in background
            </p>
          )}
        </div>
      </div>

      {/* Interactive Speed Timeline Leaderboard */}
      {scopedStats.speedBars.length > 0 && (
        <div className="rounded-xl border border-white/10 bg-[#0A101A]/95 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-xs font-semibold uppercase tracking-[0.14em] text-[#CBD5E1]">
              Submission Speed Timeline
            </h3>
            <span className="text-[11px] text-[#64748B]">
              Click any team to inspect full response
            </span>
          </div>
          <div className="space-y-2">
            {scopedStats.speedBars.map((bar, idx) => (
              <button
                key={bar.id}
                type="button"
                onClick={() => onInspectSession(bar.sessionId)}
                className="group flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-1 text-left transition-colors hover:bg-white/[0.04]"
              >
                <span className="w-6 shrink-0 font-mono text-[11px] text-[#64748B]">
                  #{idx + 1}
                </span>
                <span className="w-32 shrink-0 truncate text-xs font-medium text-[#F8FAFC] group-hover:text-[#00F0FF] sm:w-40">
                  {bar.name}
                </span>
                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-[#050508]">
                  <div
                    className={`h-full rounded-full transition-all ${
                      bar.escaped ? 'bg-[#00F0FF]' : 'bg-[#E71D36]'
                    }`}
                    style={{ width: `${bar.ratioPct}%` }}
                  />
                </div>
                <span className="w-16 shrink-0 text-right font-mono text-[11px] tabular-nums text-[#F8FAFC]">
                  {formatClock(bar.timeSec)}
                </span>
                <span className="hidden w-16 shrink-0 text-right font-mono text-[11px] tabular-nums text-[#94A3B8] sm:inline">
                  {bar.secPerQ > 0 ? `${bar.secPerQ}s/Q` : '—'}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Summary & Export Header */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-white/10 bg-[#0A101A]/95 p-4 lg:flex-row lg:items-center">
        <div className="flex flex-wrap items-center gap-3 text-xs text-[#94A3B8]">
          <span>
            Showing{' '}
            <strong className="font-mono text-[#F8FAFC]">{filteredSubmissions.length}</strong>{' '}
            submitted response{filteredSubmissions.length === 1 ? '' : 's'}
          </span>
          {driveLinks.folderUrl && (
            <a
              href={driveLinks.folderUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md border border-[#34D399]/35 bg-[#34D399]/10 px-2.5 py-1 text-[11px] font-medium text-[#34D399] hover:bg-[#34D399]/20"
            >
              <FolderOpen className="h-3 w-3" />
              Open Drive Folder
            </a>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={filteredSubmissions.length === 0}
            onClick={handleExportCsv}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-[#050508] px-3 py-1.5 text-xs font-medium text-[#F8FAFC] hover:border-white/30 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            disabled={filteredSubmissions.length === 0}
            onClick={handleExportJson}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-[#050508] px-3 py-1.5 text-xs font-medium text-[#F8FAFC] hover:border-white/30 disabled:opacity-40"
          >
            <FileCode2 className="h-3.5 w-3.5" />
            Export JSON
          </button>
          <button
            type="button"
            disabled={driveBusy}
            onClick={() => void onSyncAllToDrive()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#00F0FF]/40 bg-[#00F0FF]/10 px-3.5 py-1.5 text-xs font-medium text-[#00F0FF] hover:bg-[#00F0FF]/20 disabled:opacity-50"
          >
            <CloudUpload className="h-3.5 w-3.5" />
            Sync Drive ({unsyncedCount})
          </button>
        </div>
      </div>

      {/* Filters & View Switcher */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1 sm:flex-none">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#64748B]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, code, text, link..."
              className="w-full rounded-lg border border-white/15 bg-[#0A101A] py-2 pl-8 pr-3 text-xs text-[#F8FAFC] placeholder-[#64748B] focus:border-[#00F0FF] focus:outline-none"
            />
          </div>

          <select
            value={scopeRound}
            onChange={(e) => setScopeRound(e.target.value as 'active' | 'all')}
            aria-label="Round scope"
            className="rounded-lg border border-white/15 bg-[#0A101A] px-3 py-2 text-xs text-[#F8FAFC] focus:border-[#00F0FF] focus:outline-none"
          >
            <option value="active">
              Round {activeRound?.round_number ?? 1} Only
            </option>
            <option value="all">All Rounds</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            aria-label="Response status filter"
            className="rounded-lg border border-white/15 bg-[#0A101A] px-3 py-2 text-xs text-[#F8FAFC] focus:border-[#00F0FF] focus:outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="escaped">Escaped (Submitted)</option>
            <option value="trapped">Trapped (Timeout)</option>
            <option value="pending_drive">Drive Pending</option>
            <option value="synced_drive">Drive Synced</option>
          </select>

          <select
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            aria-label="Sort responses"
            className="rounded-lg border border-white/15 bg-[#0A101A] px-3 py-2 text-xs text-[#F8FAFC] focus:border-[#00F0FF] focus:outline-none"
          >
            <option value="latest">Sort: Latest</option>
            <option value="fastest">Sort: Fastest Speed</option>
            <option value="slowest">Sort: Slowest Time</option>
            <option value="most_answered">Sort: Most Answered</option>
            <option value="name">Sort: Name A–Z</option>
          </select>
        </div>

        <div className="inline-flex rounded-lg border border-white/10 bg-[#0A101A] p-1">
          {[
            { id: 'form' as const, label: 'Form View', icon: LayoutGrid },
            { id: 'question' as const, label: 'By Question', icon: List },
            { id: 'table' as const, label: 'Table', icon: Table2 },
          ].map((m) => {
            const Icon = m.icon;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setViewMode(m.id)}
                className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  viewMode === m.id
                    ? 'bg-[#101927] text-[#00F0FF]'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {m.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Empty State */}
      {filteredSubmissions.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/15 bg-[#0A101A]/75 p-12 text-center">
          <p className="font-display text-base font-semibold text-[#F8FAFC]">
            No submitted responses match this filter
          </p>
          <p className="mt-1.5 text-xs text-[#94A3B8]">
            Once participants submit answers (code, text, MCQ, or file uploads), every response
            will appear cleanly here.
          </p>
        </div>
      ) : viewMode === 'form' ? (
        /* FORM VIEW: Clean per-participant submission forms showing all text, code & files clearly */
        <div className="space-y-5">
          {filteredSubmissions.map((sub) => {
            const sess = sessionById.get(sub.session_id);
            const charId = sub.avatar_character || sess?.avatar_character || 'Max';
            const rNum = sub.round_number ?? roundNumberById.get(sub.round_id) ?? 1;
            const escStatus = sub.escape_status || sess?.escape_status || 'escaped_real_world';
            const isEscaped = escStatus === 'escaped_real_world';

            const roundQs = questions
              .filter((q) => q.round_id === sub.round_id)
              .sort((a, b) => a.order_index - b.order_index);
            const answerKeys = Array.from(
              new Set([
                ...roundQs.map((q) => q.id),
                ...Object.keys(sub.answers || {}),
                ...Object.keys(sub.file_payloads || {}),
              ])
            );

            return (
              <article
                key={sub.id}
                className="overflow-hidden rounded-xl border border-white/10 bg-[#0A101A]/95"
              >
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 bg-[#070C14] px-5 py-3.5">
                  <div className="flex items-center gap-3">
                    <CharacterAvatar
                      character={charId}
                      mood={isEscaped ? 'escaped_joy' : 'trapped_void'}
                      size={34}
                      interactive={false}
                    />
                    <div>
                      <h3 className="font-display text-sm font-semibold text-[#F8FAFC]">
                        {sub.participant_name}
                      </h3>
                      <p className="text-[11px] text-[#94A3B8]">
                        Round {rNum} · {charId} ·{' '}
                        {new Date(sub.submitted_at).toLocaleString()}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    {speedRankBySubId.get(sub.id) && (
                      <span className="rounded border border-white/10 bg-[#050508] px-2 py-0.5 font-mono text-[#CBD5E1]">
                        #{speedRankBySubId.get(sub.id)} Speed
                      </span>
                    )}
                    <span
                      className={`rounded border px-2 py-0.5 font-mono uppercase tracking-wider ${
                        isEscaped
                          ? 'border-[#00F0FF]/40 bg-[#00F0FF]/10 text-[#00F0FF]'
                          : 'border-[#E71D36]/40 bg-[#E71D36]/10 text-[#FCA5A5]'
                      }`}
                    >
                      {isEscaped ? 'Escaped' : 'Trapped'}
                    </span>
                    <span className="rounded border border-white/10 bg-[#050508] px-2 py-0.5 font-mono tabular-nums text-[#F8FAFC]">
                      {formatClock(sub.time_taken_seconds)}
                      {countAnswered(sub) > 0
                        ? ` · ${Math.round(((sub.time_taken_seconds || 0) / countAnswered(sub)) * 10) / 10}s/Q`
                        : ''}
                    </span>
                    <span
                      title={sub.drive_error || (sub.drive_synced ? 'Backed up to Google Drive' : 'Queued for Google Drive backup')}
                      className={`rounded border px-2 py-0.5 font-mono ${
                        sub.drive_synced
                          ? 'border-[#34D399]/30 bg-[#34D399]/10 text-[#34D399]'
                          : 'border-[#F59E0B]/30 bg-[#F59E0B]/10 text-[#FCD34D]'
                      }`}
                    >
                      {sub.drive_synced ? 'Stored in Drive' : 'Drive Queued'}
                    </span>
                  </div>
                </div>

                {sub.drive_error && !sub.drive_synced && (
                  <div className="border-b border-white/5 bg-[#F59E0B]/10 px-5 py-2 text-[11px] text-[#FCD34D]">
                    Submission &amp; time saved safely · Drive retry note: {sub.drive_error}
                  </div>
                )}

                <div className="grid gap-3 p-5">
                  {answerKeys.length === 0 ? (
                    <p className="text-xs text-[#94A3B8]">No answers recorded in this submission.</p>
                  ) : (
                    answerKeys.map((qId) => (
                      <ResponseAnswerCard
                        key={qId}
                        question={qById.get(qId)}
                        questionId={qId}
                        answerValue={sub.answers?.[qId] ?? ''}
                        filePayload={sub.file_payloads?.[qId]}
                        externalLink={sub.external_links?.[qId]}
                        driveUrls={
                          qById.get(qId)?.question_type === 'file_upload' ||
                          Boolean(sub.file_payloads?.[qId])
                            ? sub.file_urls
                            : undefined
                        }
                      />
                    ))
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : viewMode === 'question' ? (
        /* BY QUESTION VIEW: Compare every participant's response for a single prompt */
        <div className="space-y-4">
          {scopedQuestions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 bg-[#0A101A]/75 p-10 text-center text-xs text-[#94A3B8]">
              No questions configured for this round scope yet.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {scopedQuestions.map((q, idx) => {
                  const active = focusedQuestion?.id === q.id;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setSelectedQuestionId(q.id)}
                      className={`cursor-pointer rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                        active
                          ? 'border-[#00F0FF]/60 bg-[#00F0FF]/10 text-[#F8FAFC]'
                          : 'border-white/10 bg-[#0A101A] text-[#94A3B8] hover:border-white/25 hover:text-white'
                      }`}
                    >
                      <span className="font-mono text-[#00F0FF]">Q{idx + 1}</span> ·{' '}
                      <span className="uppercase">{q.question_type.replace('_', ' ')}</span>
                    </button>
                  );
                })}
              </div>

              {focusedQuestion && (
                <div className="rounded-xl border border-white/10 bg-[#0A101A]/95 p-5">
                  <div className="border-b border-white/10 pb-4">
                    <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#00F0FF]">
                      {focusedQuestion.question_type.replace('_', ' ')} · {focusedQuestion.points}{' '}
                      pts
                    </p>
                    <h3 className="mt-1 font-display text-lg font-semibold text-[#F8FAFC]">
                      {focusedQuestion.prompt}
                    </h3>
                  </div>

                  <div className="mt-4 grid gap-3">
                    {filteredSubmissions
                      .filter((sub) => sub.round_id === focusedQuestion.round_id)
                      .map((sub) => (
                        <div key={sub.id} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-[#F8FAFC]">
                              {sub.participant_name}
                            </span>
                            <span className="font-mono text-[#94A3B8]">
                              {formatClock(sub.time_taken_seconds)}
                            </span>
                          </div>
                          <ResponseAnswerCard
                            question={focusedQuestion}
                            questionId={focusedQuestion.id}
                            answerValue={sub.answers?.[focusedQuestion.id] ?? ''}
                            filePayload={sub.file_payloads?.[focusedQuestion.id]}
                            externalLink={sub.external_links?.[focusedQuestion.id]}
                            driveUrls={
                              focusedQuestion.question_type === 'file_upload' ||
                              Boolean(sub.file_payloads?.[focusedQuestion.id])
                                ? sub.file_urls
                                : undefined
                            }
                            compact
                          />
                        </div>
                      ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        /* TABLE VIEW: Clean spreadsheet grid with click-to-open full Form Drawer */
        <div className="overflow-hidden rounded-xl border border-white/10 bg-[#0A101A]/95">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/10 bg-[#050508] text-[#94A3B8]">
                <tr>
                  <th className="whitespace-nowrap px-4 py-3 font-medium">Participant</th>
                  <th className="whitespace-nowrap px-4 py-3 font-medium">Round</th>
                  <th className="whitespace-nowrap px-4 py-3 font-medium">Status</th>
                  <th className="whitespace-nowrap px-4 py-3 font-medium">Time</th>
                  <th className="whitespace-nowrap px-4 py-3 font-medium">Answered</th>
                  <th className="whitespace-nowrap px-4 py-3 font-medium">Files</th>
                  <th className="whitespace-nowrap px-4 py-3 font-medium">Drive</th>
                  <th className="whitespace-nowrap px-4 py-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-[#CBD5E1]">
                {filteredSubmissions.map((sub) => {
                  const sess = sessionById.get(sub.session_id);
                  const rNum = sub.round_number ?? roundNumberById.get(sub.round_id) ?? 1;
                  const escStatus = sub.escape_status || sess?.escape_status;
                  const isEscaped = escStatus === 'escaped_real_world';
                  const fileCount = Math.max(
                    Object.keys(sub.file_payloads || {}).length,
                    (sub.file_urls || []).length
                  );
                  const answeredCount = Object.values(sub.answers || {}).filter((v) =>
                    String(v).trim()
                  ).length;
                  return (
                    <tr key={sub.id} className="hover:bg-white/[0.03]">
                      <td className="whitespace-nowrap px-4 py-3 font-medium text-[#F8FAFC]">
                        {sub.participant_name}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono">R{rNum}</td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span className={isEscaped ? 'text-[#00F0FF]' : 'text-[#FCA5A5]'}>
                          {isEscaped ? 'Escaped' : 'Trapped'}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono tabular-nums">
                        {formatClock(sub.time_taken_seconds)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono">{answeredCount}</td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono">{fileCount}</td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span className={sub.drive_synced ? 'text-[#34D399]' : 'text-[#FCD34D]'}>
                          {sub.drive_synced ? 'Synced' : 'Pending'}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => onInspectSession(sub.session_id)}
                          className="cursor-pointer rounded border border-white/15 bg-[#050508] px-2.5 py-1 text-[11px] font-medium text-[#00F0FF] hover:border-[#00F0FF]/50"
                        >
                          Open Form
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
