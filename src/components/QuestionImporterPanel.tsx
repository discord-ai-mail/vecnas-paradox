import { useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  FileUp,
  Sparkles,
  X,
} from 'lucide-react';
import {
  SAMPLE_QUESTION_TEMPLATES,
  parseQuestionsFile,
  type ParsedQuestionDraft,
  type QuestionParseResult,
} from '../lib/questionParser';
import { downloadTextFile } from '../lib/scriptTemplates';

interface QuestionImporterPanelProps {
  roundNumber: 1 | 2;
  existingCount: number;
  onImport: (drafts: ParsedQuestionDraft[], mode: 'append' | 'replace') => Promise<void>;
  onClose: () => void;
}

export function QuestionImporterPanel({
  roundNumber,
  existingCount,
  onImport,
  onClose,
}: QuestionImporterPanelProps) {
  const [sourceName, setSourceName] = useState<string>('');
  const [parsed, setParsed] = useState<QuestionParseResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copiedFmt, setCopiedFmt] = useState<string | null>(null);
  const [rawPaste, setRawPaste] = useState('');
  const [pasteFormat, setPasteFormat] = useState<'txt' | 'csv' | 'json' | 'tson'>('json');

  const handleFile = async (file: File | undefined) => {
    setError(null);
    setParsed(null);
    if (!file) return;
    try {
      const text = await file.text();
      const result = parseQuestionsFile(file.name, text);
      if (result.questions.length === 0) {
        setError('No valid questions were found in this file. Check the format template below.');
        return;
      }
      setSourceName(file.name);
      setParsed(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to parse file.');
    }
  };

  const handleParsePaste = () => {
    setError(null);
    setParsed(null);
    if (!rawPaste.trim()) {
      setError('Paste questions first or select a file.');
      return;
    }
    try {
      const result = parseQuestionsFile(`pasted.${pasteFormat}`, rawPaste);
      if (result.questions.length === 0) {
        setError('No valid questions detected in the pasted text.');
        return;
      }
      setSourceName(`pasted.${pasteFormat}`);
      setParsed(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to parse pasted questions.');
    }
  };

  const handleCopyTemplate = async (fmt: 'txt' | 'csv' | 'json' | 'tson') => {
    try {
      await navigator.clipboard.writeText(SAMPLE_QUESTION_TEMPLATES[fmt]);
      setCopiedFmt(fmt);
      window.setTimeout(() => setCopiedFmt(null), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCommit = async (mode: 'append' | 'replace') => {
    if (!parsed || parsed.questions.length === 0) return;
    setBusy(true);
    try {
      await onImport(parsed.questions, mode);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5 rounded-xl border border-[#00F0FF]/35 bg-[#101927] p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 font-display text-base font-semibold text-[#F8FAFC]">
            <Sparkles className="h-4 w-4 text-[#00F0FF]" />
            Import Questions into Round {roundNumber}
          </h3>
          <p className="mt-1 text-xs text-[#94A3B8]">
            Upload <code className="font-mono text-[#CBD5E1]">.txt</code>,{' '}
            <code className="font-mono text-[#CBD5E1]">.csv</code>,{' '}
            <code className="font-mono text-[#CBD5E1]">.json</code>, or{' '}
            <code className="font-mono text-[#CBD5E1]">.tson</code> files. Parsed questions appear
            live for participants right after import.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close importer"
          className="cursor-pointer rounded-md p-1 text-[#94A3B8] hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Upload Drop Zone */}
      <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-[#00F0FF]/40 bg-[#050508] px-4 py-6 text-center transition-colors hover:border-[#00F0FF]">
        <FileUp className="h-5 w-5 text-[#00F0FF]" />
        <span className="text-sm font-medium text-[#F8FAFC]">
          {sourceName ? `Loaded: ${sourceName} (click to choose another)` : 'Choose .txt, .csv, .json, or .tson file'}
        </span>
        <span className="text-[11px] text-[#64748B]">
          Supports MCQ, short_text, long_text, cipher, and file_upload prompts
        </span>
        <input
          type="file"
          accept=".txt,.csv,.json,.tson,.md"
          onChange={(e) => void handleFile(e.target.files?.[0])}
          className="hidden"
        />
      </label>

      {/* Paste fallback */}
      <div className="space-y-2 rounded-lg border border-white/10 bg-[#050508]/75 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium text-[#CBD5E1]">Or paste raw content</span>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={pasteFormat}
              onChange={(e) => setPasteFormat(e.target.value as 'txt' | 'csv' | 'json' | 'tson')}
              aria-label="Pasted question format"
              className="rounded-md border border-white/15 bg-[#0A101A] px-2.5 py-1 text-[11px] text-[#F8FAFC] focus:border-[#00F0FF] focus:outline-none"
            >
              <option value="json">JSON</option>
              <option value="tson">TSON</option>
              <option value="csv">CSV</option>
              <option value="txt">TXT</option>
            </select>
            <button
              type="button"
              onClick={handleParsePaste}
              className="cursor-pointer rounded-md border border-[#00F0FF]/40 bg-[#00F0FF]/10 px-3 py-1 text-[11px] font-medium text-[#00F0FF] hover:bg-[#00F0FF]/20"
            >
              Preview
            </button>
          </div>
        </div>
        <textarea
          rows={3}
          value={rawPaste}
          onChange={(e) => setRawPaste(e.target.value)}
          placeholder="Paste JSON, TSON, CSV, or TXT questions here..."
          className="w-full rounded-md border border-white/10 bg-[#0A101A] px-3 py-2 font-mono text-xs text-[#F8FAFC] placeholder-[#64748B] focus:border-[#00F0FF] focus:outline-none"
        />
      </div>

      {/* Format templates */}
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <span className="text-[#94A3B8]">Sample templates:</span>
        {(['txt', 'csv', 'json', 'tson'] as const).map((fmt) => (
          <div key={fmt} className="inline-flex overflow-hidden rounded-md border border-white/10 bg-[#050508]">
            <button
              type="button"
              onClick={() => void handleCopyTemplate(fmt)}
              className="inline-flex cursor-pointer items-center gap-1 px-2.5 py-1 font-mono uppercase text-[#CBD5E1] hover:bg-white/5 hover:text-white"
            >
              {copiedFmt === fmt ? (
                <Check className="h-3 w-3 text-[#00F0FF]" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
              {fmt}
            </button>
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  `questions-template.${fmt}`,
                  SAMPLE_QUESTION_TEMPLATES[fmt],
                  fmt === 'json'
                    ? 'application/json;charset=utf-8'
                    : fmt === 'csv'
                      ? 'text/csv;charset=utf-8'
                      : 'text/plain;charset=utf-8'
                )
              }
              title={`Download .${fmt} sample`}
              aria-label={`Download ${fmt} template`}
              className="cursor-pointer border-l border-white/10 px-2 py-1 text-[#94A3B8] hover:bg-white/5 hover:text-[#00F0FF]"
            >
              <Download className="h-3 w-3" />
            </button>
          </div>
        ))}
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-[#E71D36]/40 bg-[#E71D36]/10 px-3.5 py-2.5 text-xs text-[#FCA5A5]">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Parsed Preview */}
      {parsed && parsed.questions.length > 0 && (
        <div className="space-y-3 rounded-lg border border-white/10 bg-[#050508] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
            <span className="text-xs font-medium text-[#00F0FF]">
              Parsed {parsed.questions.length} question{parsed.questions.length === 1 ? '' : 's'} ({parsed.format.toUpperCase()})
            </span>
            <span className="font-mono text-[11px] text-[#94A3B8]">
              Current in Round {roundNumber}: {existingCount}
            </span>
          </div>

          {parsed.warnings.length > 0 && (
            <div className="space-y-1 text-[11px] text-[#FCD34D]">
              {parsed.warnings.map((w, i) => (
                <p key={i}>• {w}</p>
              ))}
            </div>
          )}

          <div className="max-h-56 divide-y divide-white/5 overflow-y-auto">
            {parsed.questions.map((q, idx) => (
              <div key={idx} className="py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-2 text-[10px] uppercase text-[#94A3B8]">
                  <span className="font-mono text-[#00F0FF]">#{idx + 1}</span>
                  <span>{q.question_type.replace('_', ' ')}</span>
                  <span>· {q.points} pts</span>
                  <span>· {q.is_required ? 'Required' : 'Optional'}</span>
                </div>
                <p className="mt-0.5 text-[#F8FAFC]">{q.prompt}</p>
                {q.options.length > 0 && (
                  <p className="mt-1 text-[11px] text-[#94A3B8]">
                    Options: {q.options.join(' | ')}
                  </p>
                )}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap justify-end gap-2.5 pt-2">
            {existingCount > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleCommit('replace')}
                className="cursor-pointer rounded-lg border border-[#E71D36]/40 bg-[#E71D36]/10 px-4 py-2 text-xs font-medium text-[#FCA5A5] hover:bg-[#E71D36]/20 disabled:opacity-50"
              >
                Replace Existing ({existingCount})
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleCommit('append')}
              className="cursor-pointer rounded-lg bg-[#00F0FF] px-5 py-2 text-xs font-semibold text-[#050508] hover:bg-[#38f4ff] disabled:opacity-50"
            >
              {busy ? 'Importing...' : `Import & Append (${parsed.questions.length})`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
