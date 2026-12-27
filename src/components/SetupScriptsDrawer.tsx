import { useEffect, useState, type ChangeEvent } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Download, Music, Save, Trash2, Upload, X } from 'lucide-react';
import type { RuntimeConfig } from '../types/event';
import {
  EVENT_ID,
  REGISTRY_SUPABASE_URL,
  isDriveWebhookConfigured,
  isEventSupabaseConfigured,
} from '../lib/config';
import { CODE_GS_SOURCE, SCHEMA_SQL_SOURCE, downloadTextFile } from '../lib/scriptTemplates';
import {
  clearLocalAudioTrack,
  loadLocalAudioTrack,
  saveLocalAudioTrack,
} from '../lib/localAudioStore';
import { riftAudio } from '../lib/audioEngine';
import { testDriveWebhook } from '../lib/driveSync';

interface SetupScriptsDrawerProps {
  open: boolean;
  config: RuntimeConfig;
  onSaveConfig: (next: RuntimeConfig) => void;
  onClose: () => void;
}

export function SetupScriptsDrawer({
  open,
  config,
  onSaveConfig,
  onClose,
}: SetupScriptsDrawerProps) {
  const [draft, setDraft] = useState<RuntimeConfig>(config);
  const [activeTab, setActiveTab] = useState<'keys' | 'audio' | 'sql' | 'gas'>('keys');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [localTrackName, setLocalTrackName] = useState<string | null>(null);
  const [audioNotice, setAudioNotice] = useState<string | null>(null);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [testingDrive, setTestingDrive] = useState(false);
  const [driveTestResult, setDriveTestResult] = useState<{ ok: boolean; message: string } | null>(
    null
  );

  useEffect(() => {
    if (!open) return;
    setDraft(config);
    void loadLocalAudioTrack().then((rec) => {
      setLocalTrackName(rec?.name ?? null);
    });
  }, [open, config]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(id);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleSave = () => {
    const nextVol =
      typeof draft.audioVolume === 'number'
        ? Math.max(0, Math.min(1, draft.audioVolume))
        : 0.35;
    onSaveConfig({
      eventSupabaseUrl: draft.eventSupabaseUrl.trim(),
      eventSupabaseAnonKey: draft.eventSupabaseAnonKey.trim(),
      gdriveWebhookUrl: draft.gdriveWebhookUrl.trim(),
      customAudioUrl: (draft.customAudioUrl ?? '').trim(),
      audioVolume: nextVol,
    });
    riftAudio.setVolume(nextVol);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleAudioFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const isMedia =
      file.type.startsWith('audio/') ||
      file.type === 'video/mp4' ||
      file.type === 'video/webm' ||
      /\.(mp4|mp3|m4a|wav|ogg|webm)$/i.test(file.name);
    if (!isMedia) {
      setAudioNotice('Please select an .mp4, .mp3, .m4a, .wav, .ogg, or .webm file.');
      return;
    }
    try {
      const saved = await saveLocalAudioTrack(file);
      setLocalTrackName(file.name);
      setDraft((prev) => ({ ...prev, customAudioUrl: '' }));
      riftAudio.setCustomSource(URL.createObjectURL(saved.blob));
      onSaveConfig({
        ...draft,
        customAudioUrl: '',
      });
      setAudioNotice(`Saved "${file.name}" for calm playback on this device.`);
    } catch {
      setAudioNotice('Could not save that file locally in browser storage.');
    }
  };

  const handleClearLocalTrack = async () => {
    await clearLocalAudioTrack();
    setLocalTrackName(null);
    riftAudio.setCustomSource(draft.customAudioUrl?.trim() || null);
    setAudioNotice('Local file removed. Using public URL or built-in calm ambient pad.');
  };

  const handleTogglePreview = () => {
    const next = !previewPlaying;
    setPreviewPlaying(next);
    riftAudio.setVolume(draft.audioVolume ?? 0.35);
    riftAudio.setEnabled(next);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex justify-end bg-black/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Setup and Deploy Scripts"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-2xl flex-col border-l border-white/10 bg-[#0A101A]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#F8FAFC]">
              Setup &amp; Deploy Scripts
            </h2>
            <p className="text-xs text-[#94A3B8]">
              Event ID: <span className="font-mono text-[#CBD5E1]">{EVENT_ID}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg p-2 text-[#94A3B8] transition-colors hover:bg-white/5 hover:text-white"
            aria-label="Close drawer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-white/10 px-6 py-3">
          <button
            type="button"
            onClick={() => setActiveTab('keys')}
            className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              activeTab === 'keys' ? 'bg-[#101927] text-[#F8FAFC]' : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            Endpoints &amp; Keys
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('audio')}
            className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              activeTab === 'audio' ? 'bg-[#101927] text-[#F8FAFC]' : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            Soundtrack
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('sql')}
            className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              activeTab === 'sql' ? 'bg-[#101927] text-[#F8FAFC]' : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            schema.sql
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('gas')}
            className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              activeTab === 'gas' ? 'bg-[#101927] text-[#F8FAFC]' : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            Code.gs
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {activeTab === 'keys' && (
            <div className="space-y-6">
              <div className="rounded-lg border border-white/10 bg-[#050508] p-4 text-xs text-[#94A3B8]">
                <p className="font-medium text-[#F8FAFC]">AF2K27 Registry Supabase (Read-Only)</p>
                <p className="mt-1 font-mono text-[#00F0FF]">{REGISTRY_SUPABASE_URL}</p>
              </div>

              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="cfg-sb-url"
                    className="block text-xs font-medium text-[#CBD5E1]"
                  >
                    New Event SUPABASE_URL
                  </label>
                  <input
                    id="cfg-sb-url"
                    type="url"
                    value={draft.eventSupabaseUrl}
                    onChange={(e) => setDraft({ ...draft, eventSupabaseUrl: e.target.value })}
                    placeholder="https://your-event-project.supabase.co"
                    className="mt-1.5 w-full rounded-lg border border-white/15 bg-[#050508] px-3.5 py-2.5 font-mono text-xs text-[#F8FAFC] placeholder-[#64748B] focus:border-[#00F0FF] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="cfg-sb-key"
                    className="block text-xs font-medium text-[#CBD5E1]"
                  >
                    New Event SUPABASE_ANON_KEY (public publishable key)
                  </label>
                  <input
                    id="cfg-sb-key"
                    type="text"
                    value={draft.eventSupabaseAnonKey}
                    onChange={(e) => setDraft({ ...draft, eventSupabaseAnonKey: e.target.value })}
                    placeholder="sb_publishable_... or eyJ..."
                    className="mt-1.5 w-full rounded-lg border border-white/15 bg-[#050508] px-3.5 py-2.5 font-mono text-xs text-[#F8FAFC] placeholder-[#64748B] focus:border-[#00F0FF] focus:outline-none"
                  />
                  <p className="mt-1.5 text-[11px] text-[#64748B]">
                    Only paste a public anon/publishable browser key here—never a service role key.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="cfg-drive-url"
                    className="block text-xs font-medium text-[#CBD5E1]"
                  >
                    Google Drive Webhook URL (GDRIVE_WEBHOOK_URL)
                  </label>
                  <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
                    <input
                      id="cfg-drive-url"
                      type="url"
                      value={draft.gdriveWebhookUrl}
                      onChange={(e) => {
                        setDraft({ ...draft, gdriveWebhookUrl: e.target.value });
                        setDriveTestResult(null);
                      }}
                      placeholder="https://script.google.com/macros/s/.../exec"
                      className="flex-1 rounded-lg border border-white/15 bg-[#050508] px-3.5 py-2.5 font-mono text-xs text-[#F8FAFC] placeholder-[#64748B] focus:border-[#00F0FF] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={testingDrive || !draft.gdriveWebhookUrl.trim()}
                      onClick={async () => {
                        setTestingDrive(true);
                        setDriveTestResult(null);
                        try {
                          const res = await testDriveWebhook(draft.gdriveWebhookUrl);
                          setDriveTestResult(res);
                        } finally {
                          setTestingDrive(false);
                        }
                      }}
                      className="cursor-pointer whitespace-nowrap rounded-lg border border-[#00F0FF]/40 bg-[#00F0FF]/10 px-3.5 py-2 text-xs font-medium text-[#00F0FF] hover:bg-[#00F0FF]/20 disabled:opacity-45"
                    >
                      {testingDrive ? 'Testing...' : 'Test Webhook'}
                    </button>
                  </div>
                  <p className="mt-1.5 text-[11px] text-[#64748B]">
                    In Apps Script deploy as Web App (<strong className="text-[#CBD5E1]">Execute as: Me</strong>,{' '}
                    <strong className="text-[#CBD5E1]">Who has access: Anyone</strong>) and paste
                    the <code className="font-mono text-[#CBD5E1]">/exec</code> URL (not{' '}
                    <code className="font-mono text-[#CBD5E1]">/dev</code>).
                  </p>
                  {driveTestResult && (
                    <p
                      className={`mt-2 rounded-md border px-3 py-2 text-[11px] ${
                        driveTestResult.ok
                          ? 'border-[#34D399]/35 bg-[#34D399]/10 text-[#6EE7B7]'
                          : 'border-[#E71D36]/40 bg-[#E71D36]/10 text-[#FCA5A5]'
                      }`}
                    >
                      {driveTestResult.message}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-5">
                <div className="text-xs text-[#94A3B8]">
                  <span>Event DB: {isEventSupabaseConfigured(draft) ? 'Configured' : 'Local fallback'}</span>
                  <span className="mx-2">·</span>
                  <span>Drive: {isDriveWebhookConfigured(draft) ? 'Configured' : 'Pending'}</span>
                </div>
                <button
                  type="button"
                  onClick={handleSave}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#00F0FF] px-5 py-2 text-xs font-semibold text-[#050508] transition-colors hover:bg-[#38f4ff]"
                >
                  {savedNotice ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
                  <span>{savedNotice ? 'Saved' : 'Save Endpoints'}</span>
                </button>
              </div>
            </div>
          )}

          {activeTab === 'audio' && (
            <div className="space-y-6">
              <div className="rounded-lg border border-white/10 bg-[#050508] p-4 text-xs text-[#94A3B8]">
                <p className="font-medium text-[#F8FAFC]">Calm Event Soundtrack (.mp4 / .mp3)</p>
                <p className="mt-1 leading-relaxed">
                  Add a custom calm ambient MP4 or MP3 so participants stay focused and relaxed. When
                  no custom track is loaded, the app plays a soft built-in warm pad.
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="cfg-audio-url"
                    className="block text-xs font-medium text-[#CBD5E1]"
                  >
                    Public Soundtrack URL (.mp4, .mp3, .m4a, .wav)
                  </label>
                  <input
                    id="cfg-audio-url"
                    type="url"
                    value={draft.customAudioUrl ?? ''}
                    onChange={(e) => setDraft({ ...draft, customAudioUrl: e.target.value })}
                    placeholder="https://.../calm-ambient.mp4"
                    className="mt-1.5 w-full rounded-lg border border-white/15 bg-[#050508] px-3.5 py-2.5 font-mono text-xs text-[#F8FAFC] placeholder-[#64748B] focus:border-[#00F0FF] focus:outline-none"
                  />
                  <p className="mt-1.5 text-[11px] text-[#64748B]">
                    Tip: Paste a direct public URL (e.g. Supabase Storage public file) so every
                    participant device plays it too.
                  </p>
                </div>

                <div className="rounded-lg border border-dashed border-white/15 bg-[#050508]/60 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[#F8FAFC]">
                        Or Upload Local .mp4 / .mp3 (this browser)
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-[#94A3B8]">
                        {localTrackName
                          ? `Loaded: ${localTrackName}`
                          : 'No local file saved yet'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#00F0FF]/40 bg-[#00F0FF]/10 px-3.5 py-2 text-xs font-medium text-[#00F0FF] hover:bg-[#00F0FF]/20">
                        <Upload className="h-3.5 w-3.5" />
                        <span>Upload File</span>
                        <input
                          type="file"
                          accept="audio/*,video/mp4,video/webm,.mp4,.mp3,.m4a,.wav,.ogg"
                          onChange={(e) => void handleAudioFileUpload(e)}
                          className="hidden"
                        />
                      </label>
                      {localTrackName && (
                        <button
                          type="button"
                          onClick={() => void handleClearLocalTrack()}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/15 px-3 py-2 text-xs text-[#CBD5E1] hover:border-[#E71D36]/50 hover:text-[#E71D36]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="cfg-audio-vol" className="font-medium text-[#CBD5E1]">
                      Calm Playback Volume
                    </label>
                    <span className="font-mono text-[#00F0FF]">
                      {Math.round((draft.audioVolume ?? 0.35) * 100)}%
                    </span>
                  </div>
                  <input
                    id="cfg-audio-vol"
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={draft.audioVolume ?? 0.35}
                    onChange={(e) => {
                      const v = parseFloat(e.target.value);
                      setDraft({ ...draft, audioVolume: v });
                      riftAudio.setVolume(v);
                    }}
                    className="mt-2 w-full accent-[#00F0FF]"
                  />
                </div>
              </div>

              {audioNotice && <p className="text-xs text-[#00F0FF]">{audioNotice}</p>}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-5">
                <button
                  type="button"
                  onClick={handleTogglePreview}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-white/15 bg-[#050508] px-4 py-2 text-xs font-medium text-[#F8FAFC] hover:border-[#00F0FF]/50"
                >
                  <Music className="h-3.5 w-3.5 text-[#00F0FF]" />
                  <span>{previewPlaying ? 'Stop Preview' : 'Preview Calm Audio'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#00F0FF] px-5 py-2 text-xs font-semibold text-[#050508] transition-colors hover:bg-[#38f4ff]"
                >
                  {savedNotice ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
                  <span>{savedNotice ? 'Saved' : 'Save Soundtrack'}</span>
                </button>
              </div>
            </div>
          )}

          {activeTab === 'sql' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-[#94A3B8]">
                  Paste into your dedicated New Event Supabase SQL Editor to create all tables,
                  RLS policies, blank rounds, and Realtime publication.
                </p>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopy('sql', SCHEMA_SQL_SOURCE)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-white/15 bg-[#101927] px-3 py-1.5 text-xs text-[#F8FAFC] hover:border-white/30"
                  >
                    {copiedKey === 'sql' ? <Check className="h-3.5 w-3.5 text-[#00F0FF]" /> : <Copy className="h-3.5 w-3.5" />}
                    Copy
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadTextFile('schema.sql', SCHEMA_SQL_SOURCE, 'application/sql')}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-white/15 bg-[#101927] px-3 py-1.5 text-xs text-[#F8FAFC] hover:border-white/30"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </button>
                </div>
              </div>
              <pre className="max-h-[65vh] overflow-auto rounded-lg border border-white/10 bg-[#050508] p-4 font-mono text-[11px] leading-relaxed text-[#CBD5E1]">
                {SCHEMA_SQL_SOURCE}
              </pre>
            </div>
          )}

          {activeTab === 'gas' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-[#94A3B8]">
                  Deploy in Google Apps Script as a Web App (`Execute as: Me`, `Anyone`) to
                  automatically save files and Round 1 / 2 Sheets inside{' '}
                  <span className="font-mono text-[#F8FAFC]">Vecnas_Paradox_Responses</span>.
                </p>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopy('gas', CODE_GS_SOURCE)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-white/15 bg-[#101927] px-3 py-1.5 text-xs text-[#F8FAFC] hover:border-white/30"
                  >
                    {copiedKey === 'gas' ? <Check className="h-3.5 w-3.5 text-[#00F0FF]" /> : <Copy className="h-3.5 w-3.5" />}
                    Copy
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadTextFile('Code.gs', CODE_GS_SOURCE, 'application/javascript')}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-white/15 bg-[#101927] px-3 py-1.5 text-xs text-[#F8FAFC] hover:border-white/30"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </button>
                </div>
              </div>
              <pre className="max-h-[65vh] overflow-auto rounded-lg border border-white/10 bg-[#050508] p-4 font-mono text-[11px] leading-relaxed text-[#CBD5E1]">
                {CODE_GS_SOURCE}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
