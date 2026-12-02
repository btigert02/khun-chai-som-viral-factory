export type CandidateStatus = "NEW" | "ADAPTED" | "SKIPPED";
export type ProductionStatus =
  | "DRAFT"
  | "AWAITING_VIDEO"
  | "READY_TO_SCHEDULE"
  | "SCHEDULED"
  | "PUBLISHED"
  | "FAILED";
export type GenerationMode = "ASSISTED" | "WRAPPER_API";
export type PublishStatus = "PENDING" | "UPLOADING" | "PUBLISHED" | "FAILED";

export interface ScheduleConfig {
  id: string;
  page_id: string | null;
  active_slots: string[];
  max_per_day: number;
  timezone: string;
  target_ig_sources: string[];
  updated_at: string | null;
}

export interface MasterIngredient {
  id: string;
  name: string;
  image_url: string;
  base_character_desc: string;
  source_prompt: string | null;
  is_default: boolean | null;
  created_at: string | null;
}

export interface ViralCandidate {
  id: string;
  ig_shortcode: string;
  owner_username: string | null;
  reel_url: string;
  video_url: string | null;
  thumbnail_url: string | null;
  original_caption: string | null;
  views_count: number | null;
  likes_count: number | null;
  comments_count: number | null;
  duration_sec: number | null;
  posted_at: string | null;
  viral_score: number | null;
  status: CandidateStatus;
  scraped_at: string | null;
}

export interface SomProduction {
  id: string;
  candidate_id: string | null;
  ingredient_id: string | null;
  title_th: string;
  viral_formula_notes: string | null;
  flow_ingredient_prompt: string | null;
  flow_video_prompt_15s: string;
  fb_caption_th: string;
  fb_hashtags: string;
  mp4_storage_url: string | null;
  generation_mode: GenerationMode;
  status: ProductionStatus;
  error_message: string | null;
  created_at: string | null;
}

export interface PublishSlot {
  id: string;
  scheduled_date: string;
  slot_index: number;
  slot_time: string;
  scheduled_at_utc: string;
  production_id: string | null;
  fb_reel_id: string | null;
  fb_permalink: string | null;
  publish_status: PublishStatus;
  log_detail: string | null;
}

export interface ProductionWithRelations extends SomProduction {
  candidate: ViralCandidate | null;
  ingredient: MasterIngredient | null;
}

export interface ProductionListItem extends SomProduction {
  candidate: Pick<ViralCandidate, "thumbnail_url" | "owner_username" | "reel_url"> | null;
  ingredient: Pick<MasterIngredient, "name" | "image_url"> | null;
}

export interface SlotProduction
  extends Pick<
    SomProduction,
    "id" | "title_th" | "fb_caption_th" | "fb_hashtags" | "mp4_storage_url" | "status"
  > {
  candidate: Pick<ViralCandidate, "thumbnail_url"> | null;
  ingredient: Pick<MasterIngredient, "image_url"> | null;
}

export interface SlotWithProduction extends PublishSlot {
  production: SlotProduction | null;
}

export interface DashboardStats {
  newViral7d: number;
  awaitingVideo: number;
  todayQueue: number;
  maxPerDay: number;
  nextPost: { scheduled_at_utc: string; slot_time: string; scheduled_date: string } | null;
}

export type UserRole = "ADMIN" | "MEMBER";
export type UserStatus = "ACTIVE" | "SUSPENDED";

export interface AppUser {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  google_sub: string | null;
  role: UserRole;
  status: UserStatus;
  login_count: number;
  last_login_at: string | null;
  created_at: string;
}

export interface SessionUser {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  role: UserRole;
  status: UserStatus;
}
