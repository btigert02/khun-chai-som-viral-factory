import type { CandidateStatus, ProductionStatus, PublishStatus } from "./types";

export const MAX_SLOTS_PER_DAY = 3;
export const DEFAULT_SLOTS = ["07:00", "11:00", "18:00"];
export const DEFAULT_TIMEZONE = "Asia/Bangkok";
/** ต้องจองล่วงหน้าอย่างน้อย 15 นาที (กฎ Meta บังคับ >= 10 นาทีสำหรับ video_state=SCHEDULED + เผื่อเวลาอัปโหลดคลิป) */
export const SLOT_BUFFER_MINUTES = 15;
/** Meta Graph API อนุญาตให้ตั้งเวลา video_reels ล่วงหน้าได้สูงสุด 29 วัน */
export const FB_MAX_SCHEDULE_DAYS = 29;

export const BASE_CHARACTER_DESC =
  'a chubby ginger-orange tabby cat ("Khun Chai Som") wearing a neat crimson-red velvet bowtie around its neck';

export const REQUIRED_HASHTAGS = ["#คุณชายส้ม", "#แมวส้ม", "#ทาสแมว", "#ReelsThailand"];
export const FALLBACK_HASHTAGS = ["#แมวตลก", "#แมวน่ารัก", "#คลิปตลก", "#สัตว์เลี้ยงน่ารัก"];

export const FLOW_WEB_URL = process.env.NEXT_PUBLIC_FLOW_WEB_URL || "https://flow.google.com";

export const STORAGE_BUCKETS = {
  ingredients: "ingredients",
  reels: "rendered-reels",
} as const;

export const MAX_MP4_BYTES = 50 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export const DEFAULT_NANO_BANANA_PROMPT =
  'Vertical 9:16 full-body character reference of a chubby ginger-orange tabby cat named "Khun Chai Som" wearing a neat crimson-red velvet bowtie around its neck, sitting upright and facing the camera with a slightly proud gentleman expression, soft warm studio key light, clean cream background, photorealistic fluffy fur detail, consistent character design, no text, no logo, no watermark';

export type BadgeVariant =
  | "default"
  | "secondary"
  | "outline"
  | "success"
  | "warning"
  | "destructive"
  | "velvet";

export const PRODUCTION_STATUS_META: Record<ProductionStatus, { label: string; variant: BadgeVariant }> = {
  DRAFT: { label: "ฉบับร่าง", variant: "outline" },
  AWAITING_VIDEO: { label: "รอเจนวิดีโอ", variant: "warning" },
  READY_TO_SCHEDULE: { label: "พร้อมเข้าคิว", variant: "default" },
  SCHEDULED: { label: "อยู่ในคิวโพสต์", variant: "velvet" },
  PUBLISHED: { label: "โพสต์สำเร็จ", variant: "success" },
  FAILED: { label: "ผิดพลาด", variant: "destructive" },
};

export const PUBLISH_STATUS_META: Record<PublishStatus, { label: string; variant: BadgeVariant }> = {
  PENDING: { label: "รอโพสต์", variant: "warning" },
  UPLOADING: { label: "กำลังอัปโหลด", variant: "default" },
  PUBLISHED: { label: "โพสต์สำเร็จ", variant: "success" },
  FAILED: { label: "โพสต์ไม่สำเร็จ", variant: "destructive" },
};

export const CANDIDATE_STATUS_META: Record<CandidateStatus, { label: string; variant: BadgeVariant }> = {
  NEW: { label: "ใหม่", variant: "default" },
  ADAPTED: { label: "แปลงบทแล้ว", variant: "success" },
  SKIPPED: { label: "ข้ามแล้ว", variant: "outline" },
};
