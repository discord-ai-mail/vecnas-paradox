export type AppView = 'portal' | 'arena' | 'admin' | 'projector';

export type CharacterId =
  | 'Max'
  | 'Eleven'
  | 'Dustin'
  | 'Eddie'
  | 'Steve'
  | 'Lucas'
  | 'Hopper'
  | 'Mike';

export type AvatarMood =
  | 'calm_focus'
  | 'alert_sweat'
  | 'panic_sprint'
  | 'cursed_critical'
  | 'escaped_joy'
  | 'trapped_void';

export type RoundStatus = 'scheduled' | 'live' | 'paused' | 'closed';

export type QuestionType = 'mcq' | 'short_text' | 'long_text' | 'cipher' | 'file_upload';

export type EscapeStatus =
  | 'in_lobby'
  | 'running'
  | 'escaped_real_world'
  | 'trapped_upside_down';

export type RosterSourceType = 'ONLINE' | 'ONSPOT';

export interface RosterEntry {
  id: string;
  reg_ref: string;
  source_type: RosterSourceType;
  display_name: string;
  email: string | null;
  college: string | null;
  department?: string | null;
  team_members: string[];
  synced_at?: string;
}

export interface EventRound {
  id: string;
  round_number: 1 | 2;
  title: string;
  purpose_type: string;
  status: RoundStatus;
  start_time: string | null;
  end_time: string | null;
  duration_seconds: number;
  remaining_on_pause: number | null;
  updated_at: string;
}

export interface RoundQuestion {
  id: string;
  round_id: string;
  order_index: number;
  question_type: QuestionType;
  prompt: string;
  options: string[];
  points: number;
  is_required: boolean;
}

export interface UploadedFilePayload {
  name: string;
  mimeType: string;
  size: number;
  base64: string;
  previewUrl?: string;
  /** True when file exceeds inline base64 threshold and should stream via Drive resumable upload */
  isLargeDirect?: boolean;
  /** Populated once uploaded directly to Google Drive */
  driveFileUrl?: string;
  /** Upload progress percentage (0-100) during direct upload */
  uploadProgress?: number;
}

export interface ParticipantSession {
  id: string;
  roster_id: string | null;
  participant_name: string;
  avatar_character: CharacterId;
  round_id: string;
  current_q_index: number;
  answered_count: number;
  idle_hesitation: boolean;
  last_active_at: string;
  submitted_at: string | null;
  escape_status: EscapeStatus;
}

export interface SubmissionRecord {
  id: string;
  session_id: string;
  round_id: string;
  round_number?: 1 | 2;
  participant_name: string;
  avatar_character?: CharacterId;
  escape_status?: EscapeStatus;
  answers: Record<string, string>;
  file_urls: string[];
  file_payloads?: Record<string, UploadedFilePayload>;
  external_links?: Record<string, string>;
  time_taken_seconds: number;
  drive_synced: boolean;
  drive_error?: string;
  sync_attempts?: number;
  submitted_at: string;
}

export type IncidentCategory = 'join' | 'escape' | 'trapped' | 'timer' | 'hesitation' | 'sync';

export interface IncidentEvent {
  id: string;
  category: IncidentCategory;
  message: string;
  created_at: string;
}

export interface RuntimeConfig {
  eventSupabaseUrl: string;
  eventSupabaseAnonKey: string;
  gdriveWebhookUrl: string;
  customAudioUrl?: string;
  audioVolume?: number;
}

export const ALL_CHARACTERS: CharacterId[] = [
  'Max',
  'Eleven',
  'Dustin',
  'Eddie',
  'Steve',
  'Lucas',
  'Hopper',
  'Mike',
];

export const CHARACTER_META: Record<
  CharacterId,
  { role: string; accent: string; trait: string }
> = {
  Max: { role: 'Runner', accent: '#E71D36', trait: 'High-speed rift sprinter' },
  Eleven: { role: 'Cipherbreaker', accent: '#00F0FF', trait: 'Telekinetic focus' },
  Dustin: { role: 'Signal Tech', accent: '#38BDF8', trait: 'Radio & frequency specialist' },
  Eddie: { role: 'Strategist', accent: '#F59E0B', trait: 'Unflinching under pressure' },
  Steve: { role: 'Guardian', accent: '#60A5FA', trait: 'Steady team anchor' },
  Lucas: { role: 'Scout', accent: '#34D399', trait: 'Sharp precision observer' },
  Hopper: { role: 'Chief', accent: '#94A3B8', trait: 'Relentless investigator' },
  Mike: { role: 'Navigator', accent: '#818CF8', trait: 'Keeps the party synced' },
};
