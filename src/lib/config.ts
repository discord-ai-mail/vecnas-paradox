import type { RuntimeConfig } from '../types/event';

/**
 * Existing AF2K27 Registry Supabase (READ-ONLY roster mapping & Head Admin Auth)
 */
export const EVENT_ID = 'vecnas-paradox';

export const REGISTRY_SUPABASE_URL =
  import.meta.env.VITE_REGISTRY_SUPABASE_URL || 'https://pjjazfeynxthynheadlc.supabase.co';

export const REGISTRY_SUPABASE_ANON_KEY =
  import.meta.env.VITE_REGISTRY_SUPABASE_ANON_KEY ||
  'sb_publishable_HHZKvnHv4o3OIyust7VXeQ_UISjv2Ch';

/**
 * Dedicated New Event Supabase & Google Drive Webhook defaults.
 * Organizers can configure these via environment variables OR live inside
 * the Head Admin Console "Setup & Scripts" drawer.
 */
export const DEFAULT_EVENT_SUPABASE_URL = import.meta.env.VITE_EVENT_SUPABASE_URL || '';
export const DEFAULT_EVENT_SUPABASE_ANON_KEY = import.meta.env.VITE_EVENT_SUPABASE_ANON_KEY || '';
export const DEFAULT_GDRIVE_WEBHOOK_URL = import.meta.env.VITE_GDRIVE_WEBHOOK_URL || '';

const RUNTIME_CONFIG_STORAGE_KEY = 'vecnas_paradox_runtime_config_v1';

export function loadRuntimeConfig(): RuntimeConfig {
  const fallback: RuntimeConfig = {
    eventSupabaseUrl: DEFAULT_EVENT_SUPABASE_URL.trim(),
    eventSupabaseAnonKey: DEFAULT_EVENT_SUPABASE_ANON_KEY.trim(),
    gdriveWebhookUrl: DEFAULT_GDRIVE_WEBHOOK_URL.trim(),
    customAudioUrl: '',
    audioVolume: 0.35,
  };

  try {
    const raw = window.localStorage.getItem(RUNTIME_CONFIG_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<RuntimeConfig>;
    return {
      eventSupabaseUrl: (parsed.eventSupabaseUrl ?? fallback.eventSupabaseUrl).trim(),
      eventSupabaseAnonKey: (parsed.eventSupabaseAnonKey ?? fallback.eventSupabaseAnonKey).trim(),
      gdriveWebhookUrl: (parsed.gdriveWebhookUrl ?? fallback.gdriveWebhookUrl).trim(),
      customAudioUrl: (parsed.customAudioUrl ?? '').trim(),
      audioVolume:
        typeof parsed.audioVolume === 'number'
          ? Math.max(0, Math.min(1, parsed.audioVolume))
          : 0.35,
    };
  } catch {
    return fallback;
  }
}

export function saveRuntimeConfig(config: RuntimeConfig): void {
  try {
    window.localStorage.setItem(
      RUNTIME_CONFIG_STORAGE_KEY,
      JSON.stringify({
        eventSupabaseUrl: config.eventSupabaseUrl.trim(),
        eventSupabaseAnonKey: config.eventSupabaseAnonKey.trim(),
        gdriveWebhookUrl: config.gdriveWebhookUrl.trim(),
        customAudioUrl: (config.customAudioUrl ?? '').trim(),
        audioVolume:
          typeof config.audioVolume === 'number'
            ? Math.max(0, Math.min(1, config.audioVolume))
            : 0.35,
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function isValidHttpUrl(url: string): boolean {
  if (!url.trim()) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isEventSupabaseConfigured(config: RuntimeConfig): boolean {
  return isValidHttpUrl(config.eventSupabaseUrl) && config.eventSupabaseAnonKey.trim().length > 10;
}

export function isDriveWebhookConfigured(config: RuntimeConfig): boolean {
  return isValidHttpUrl(config.gdriveWebhookUrl);
}
