import "server-only";
import crypto from "node:crypto";
import { BASE_CHARACTER_DESC, DEFAULT_SLOTS, DEFAULT_TIMEZONE, MAX_SLOTS_PER_DAY } from "./constants";
import { getSupabaseAdmin } from "./supabase/server";
import { normalizeSlots } from "./time";
import type { PublicUserSettings, ScheduleConfig, SessionUser, StoredUserSettings } from "./types";
import { getActiveServerSession, OWNER_EMAIL } from "./users";

const PRIVATE_AUTH_BUCKET = "system-auth";
const RESOURCE_OWNERS_PATH = "resource-owners.json";

export type ResourceKind = "ingredients" | "candidates" | "productions" | "slots";

type ResourceOwnerMap = Record<ResourceKind, Record<string, string>>;

export interface EffectiveUserSettings {
  email: string;
  isOwnerAdmin: boolean;
  apifyApiToken: string | null;
  apifyTokenSource: "USER" | "OWNER_ENV" | "NONE";
  apifyActorId: string;
  geminiApiKey: string | null;
  geminiKeySource: "USER" | "OWNER_ENV" | "NONE";
  geminiModel: string;
  fbPageId: string | null;
  fbPageAccessToken: string | null;
  fbTokenSource: "USER" | "OWNER_ENV" | "NONE";
  timezone: string;
  activeSlots: string[];
  maxPerDay: number;
  targetIgSources: string[];
  personaName: string;
  defaultCharacterDesc: string;
  defaultHashtags: string;
  flowWorkerUrl: string;
  tourCompleted: boolean;
  updatedAt: string | null;
}

const DEFAULT_IG_SOURCES = ["the.meow.moves", "sillyneural", "pubity"];
const DEFAULT_HASHTAGS = "#คุณชายส้ม #แมวส้ม #ทาสแมว #ReelsThailand";

let bucketReadyPromise: Promise<void> | null = null;

async function ensurePrivateBucket(): Promise<void> {
  if (!bucketReadyPromise) {
    bucketReadyPromise = (async () => {
      const sb = getSupabaseAdmin();
      const { data: buckets } = await sb.storage.listBuckets();
      if (!buckets?.some((b) => b.name === PRIVATE_AUTH_BUCKET)) {
        await sb.storage.createBucket(PRIVATE_AUTH_BUCKET, {
          public: false,
          fileSizeLimit: 5 * 1024 * 1024,
        });
      }
    })().catch((err) => {
      bucketReadyPromise = null;
      throw err;
    });
  }
  return bucketReadyPromise;
}

function userSettingsPath(email: string): string {
  const normalized = email.trim().toLowerCase();
  const hash = crypto.createHash("sha256").update(normalized).digest("hex").slice(0, 28);
  return `user-settings/${hash}.json`;
}

function maskSecret(secret: string | null | undefined): string | null {
  const clean = secret?.trim();
  if (!clean) return null;
  if (clean.length <= 8) return "••••••••";
  return `${clean.slice(0, 4)}••••••••${clean.slice(-4)}`;
}

async function readPrivateJson<T>(path: string, fallback: T): Promise<T> {
  await ensurePrivateBucket();
  const { data, error } = await getSupabaseAdmin().storage.from(PRIVATE_AUTH_BUCKET).download(path);
  if (error || !data) return fallback;
  try {
    return JSON.parse(await data.text()) as T;
  } catch {
    return fallback;
  }
}

async function writePrivateJson(path: string, payload: unknown): Promise<void> {
  await ensurePrivateBucket();
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const { error } = await getSupabaseAdmin()
    .storage.from(PRIVATE_AUTH_BUCKET)
    .upload(path, blob, { contentType: "application/json", upsert: true });
  if (error) throw new Error(`บันทึกการตั้งค่าไม่สำเร็จ: ${error.message}`);
}

export function isOwnerEmail(email: string | null | undefined): boolean {
  return Boolean(email && email.trim().toLowerCase() === OWNER_EMAIL);
}

/** อ่านแถว schedule_config เดิมในฐานข้อมูล (สำหรับบัญชี Admin btigert02@gmail.com) */
export async function getLegacyAdminScheduleRow(): Promise<ScheduleConfig> {
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("schedule_config")
    .select("*")
    .order("updated_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`อ่าน schedule_config ไม่สำเร็จ: ${error.message}`);
  if (data) return data as ScheduleConfig;

  const envSlots = normalizeSlots((process.env.NEXT_PUBLIC_DEFAULT_SLOTS ?? "").split(","));
  const activeSlots = envSlots.length ? envSlots : DEFAULT_SLOTS;
  const rawMax = Number(process.env.NEXT_PUBLIC_MAX_DAILY_POSTS ?? MAX_SLOTS_PER_DAY);
  const maxPerDay = Math.min(MAX_SLOTS_PER_DAY, Math.max(1, Number.isFinite(rawMax) ? Math.floor(rawMax) : 3));

  const { data: created, error: insertError } = await sb
    .from("schedule_config")
    .insert({
      page_id: process.env.FB_PAGE_ID ?? null,
      active_slots: activeSlots,
      max_per_day: maxPerDay,
      timezone: process.env.NEXT_PUBLIC_DEFAULT_TIMEZONE || DEFAULT_TIMEZONE,
    })
    .select("*")
    .single();
  if (insertError) throw new Error(`สร้าง schedule_config ไม่สำเร็จ: ${insertError.message}`);
  return created as ScheduleConfig;
}

export async function readStoredUserSettings(email: string): Promise<StoredUserSettings | null> {
  const clean = email.trim().toLowerCase();
  if (!clean) return null;
  return readPrivateJson<StoredUserSettings | null>(userSettingsPath(clean), null);
}

/**
 * รวมค่าตั้งค่าที่ใช้งานจริงของผู้ใช้แต่ละคน:
 * - หากเป็น btigert02@gmail.com (Owner Admin): ใช้ค่าเดิมจาก .env / schedule_config อัตโนมัติ (เว้นแต่ตั้งค่าทับเอง)
 * - หากเป็นผู้ใช้คนอื่น: แยกอิสระรายบุคคล 100% ไม่ดึงคีย์ส่วนตัวของแอดมินไปใช้ปนกัน
 */
export async function resolveUserSettingsByEmail(emailInput: string | null | undefined): Promise<EffectiveUserSettings> {
  const email = (emailInput || OWNER_EMAIL).trim().toLowerCase();
  const owner = isOwnerEmail(email);
  const stored = await readStoredUserSettings(email);
  const legacySchedule = owner ? await getLegacyAdminScheduleRow().catch(() => null) : null;

  const userApify = stored?.apify_api_token?.trim() || null;
  const envApify = owner ? process.env.APIFY_API_TOKEN?.trim() || null : null;
  const apifyApiToken = userApify || envApify;
  const apifyTokenSource = userApify ? "USER" : envApify ? "OWNER_ENV" : "NONE";

  const userGemini = stored?.gemini_api_key?.trim() || null;
  const envGemini = owner ? process.env.GEMINI_API_KEY?.trim() || null : null;
  const geminiApiKey = userGemini || envGemini;
  const geminiKeySource = userGemini ? "USER" : envGemini ? "OWNER_ENV" : "NONE";

  const userFbToken = stored?.fb_page_access_token?.trim() || null;
  const envFbToken = owner ? process.env.FB_PAGE_ACCESS_TOKEN?.trim() || null : null;
  const fbPageAccessToken = userFbToken || envFbToken;
  const fbTokenSource = userFbToken ? "USER" : envFbToken ? "OWNER_ENV" : "NONE";

  const fbPageId =
    stored?.fb_page_id?.trim() ||
    (owner ? process.env.FB_PAGE_ID?.trim() || legacySchedule?.page_id?.trim() || null : null);

  const rawSlots = stored?.active_slots?.length
    ? normalizeSlots(stored.active_slots)
    : legacySchedule?.active_slots?.length
      ? normalizeSlots(legacySchedule.active_slots)
      : DEFAULT_SLOTS;
  const activeSlots = rawSlots.length ? rawSlots : DEFAULT_SLOTS;

  const rawMax = stored?.max_per_day ?? legacySchedule?.max_per_day ?? MAX_SLOTS_PER_DAY;
  const maxPerDay = Math.max(1, Math.min(MAX_SLOTS_PER_DAY, activeSlots.length, Math.floor(rawMax)));

  const timezone =
    stored?.timezone?.trim() ||
    legacySchedule?.timezone?.trim() ||
    process.env.NEXT_PUBLIC_DEFAULT_TIMEZONE ||
    DEFAULT_TIMEZONE;

  const targetIgSources =
    stored?.target_ig_sources && stored.target_ig_sources.length > 0
      ? stored.target_ig_sources
      : legacySchedule?.target_ig_sources && legacySchedule.target_ig_sources.length > 0
        ? legacySchedule.target_ig_sources
        : DEFAULT_IG_SOURCES;

  const flowWorkerUrl = (
    stored?.flow_worker_url?.trim() ||
    (owner ? process.env.FLOW_WRAPPER_ENDPOINT?.trim() : null) ||
    "http://127.0.0.1:4100"
  ).replace(/\/$/, "");

  return {
    email,
    isOwnerAdmin: owner,
    apifyApiToken,
    apifyTokenSource,
    apifyActorId:
      stored?.apify_actor_id?.trim() ||
      (owner ? process.env.APIFY_ACTOR_ID?.trim() : null) ||
      "apify~instagram-reel-scraper",
    geminiApiKey,
    geminiKeySource,
    geminiModel:
      stored?.gemini_model?.trim() ||
      (owner ? process.env.GEMINI_MODEL?.trim() : null) ||
      "gemini-3.5-flash",
    fbPageId,
    fbPageAccessToken,
    fbTokenSource,
    timezone,
    activeSlots,
    maxPerDay,
    targetIgSources,
    personaName: stored?.persona_name?.trim() || "คุณชายส้ม",
    defaultCharacterDesc: stored?.default_character_desc?.trim() || BASE_CHARACTER_DESC,
    defaultHashtags: stored?.default_hashtags?.trim() || DEFAULT_HASHTAGS,
    flowWorkerUrl,
    tourCompleted: Boolean(stored?.tour_completed),
    updatedAt: stored?.updated_at ?? legacySchedule?.updated_at ?? null,
  };
}

/** ดึงค่าตั้งค่าตามผู้ใช้ที่ล็อกอินอยู่ใน Request ปัจจุบัน (ถ้าเป็น Cron ภายในจะใช้ค่าของ Owner Admin) */
export async function getCurrentEffectiveSettings(sessionOverride?: SessionUser | null): Promise<EffectiveUserSettings> {
  const session = sessionOverride !== undefined ? sessionOverride : await getActiveServerSession();
  return resolveUserSettingsByEmail(session?.email ?? OWNER_EMAIL);
}

export function toPublicUserSettings(eff: EffectiveUserSettings): PublicUserSettings {
  return {
    email: eff.email,
    is_owner_admin: eff.isOwnerAdmin,
    using_legacy_env_defaults:
      eff.isOwnerAdmin &&
      (eff.apifyTokenSource === "OWNER_ENV" ||
        eff.geminiKeySource === "OWNER_ENV" ||
        eff.fbTokenSource === "OWNER_ENV"),
    has_apify_token: Boolean(eff.apifyApiToken),
    apify_token_masked: maskSecret(eff.apifyApiToken),
    apify_token_source: eff.apifyTokenSource,
    apify_actor_id: eff.apifyActorId,
    has_gemini_key: Boolean(eff.geminiApiKey),
    gemini_key_masked: maskSecret(eff.geminiApiKey),
    gemini_key_source: eff.geminiKeySource,
    gemini_model: eff.geminiModel,
    fb_page_id: eff.fbPageId,
    has_fb_token: Boolean(eff.fbPageAccessToken),
    fb_token_masked: maskSecret(eff.fbPageAccessToken),
    fb_token_source: eff.fbTokenSource,
    timezone: eff.timezone,
    active_slots: eff.activeSlots,
    max_per_day: eff.maxPerDay,
    target_ig_sources: eff.targetIgSources,
    persona_name: eff.personaName,
    default_character_desc: eff.defaultCharacterDesc,
    default_hashtags: eff.defaultHashtags,
    flow_worker_url: eff.flowWorkerUrl,
    tour_completed: eff.tourCompleted,
    updated_at: eff.updatedAt,
  };
}

export interface UpdateUserSettingsPatch {
  apify_api_token?: string | null;
  clear_apify_token?: boolean;
  apify_actor_id?: string;
  gemini_api_key?: string | null;
  clear_gemini_key?: boolean;
  gemini_model?: string;
  fb_page_id?: string | null;
  fb_page_access_token?: string | null;
  clear_fb_token?: boolean;
  timezone?: string;
  active_slots?: string[];
  max_per_day?: number;
  target_ig_sources?: string[];
  persona_name?: string;
  default_character_desc?: string;
  default_hashtags?: string;
  flow_worker_url?: string;
  tour_completed?: boolean;
}

export async function updateUserSettingsForEmail(
  emailInput: string,
  patch: UpdateUserSettingsPatch,
): Promise<EffectiveUserSettings> {
  const email = emailInput.trim().toLowerCase();
  const owner = isOwnerEmail(email);
  const prev = (await readStoredUserSettings(email)) ?? {
    email,
    updated_at: new Date().toISOString(),
  };

  const next: StoredUserSettings = {
    ...prev,
    email,
    updated_at: new Date().toISOString(),
  };

  if (patch.clear_apify_token) {
    next.apify_api_token = null;
  } else if (typeof patch.apify_api_token === "string" && patch.apify_api_token.trim()) {
    next.apify_api_token = patch.apify_api_token.trim();
  }

  if (typeof patch.apify_actor_id === "string") {
    next.apify_actor_id = patch.apify_actor_id.trim() || null;
  }

  if (patch.clear_gemini_key) {
    next.gemini_api_key = null;
  } else if (typeof patch.gemini_api_key === "string" && patch.gemini_api_key.trim()) {
    next.gemini_api_key = patch.gemini_api_key.trim();
  }

  if (typeof patch.gemini_model === "string") {
    next.gemini_model = patch.gemini_model.trim() || null;
  }

  if (patch.fb_page_id !== undefined) {
    next.fb_page_id = typeof patch.fb_page_id === "string" && patch.fb_page_id.trim() ? patch.fb_page_id.trim() : null;
  }

  if (patch.clear_fb_token) {
    next.fb_page_access_token = null;
  } else if (typeof patch.fb_page_access_token === "string" && patch.fb_page_access_token.trim()) {
    next.fb_page_access_token = patch.fb_page_access_token.trim();
  }

  if (typeof patch.timezone === "string" && patch.timezone.trim()) {
    next.timezone = patch.timezone.trim();
  }

  if (Array.isArray(patch.active_slots)) {
    const slots = normalizeSlots(patch.active_slots);
    if (slots.length >= 1 && slots.length <= MAX_SLOTS_PER_DAY) {
      next.active_slots = slots;
    }
  }

  if (patch.max_per_day !== undefined) {
    const n = Number(patch.max_per_day);
    if (Number.isInteger(n) && n >= 1 && n <= MAX_SLOTS_PER_DAY) {
      const slotLen = next.active_slots?.length ?? MAX_SLOTS_PER_DAY;
      next.max_per_day = Math.min(n, slotLen);
    }
  }

  if (Array.isArray(patch.target_ig_sources)) {
    next.target_ig_sources = Array.from(
      new Set(patch.target_ig_sources.map((s) => String(s).trim()).filter(Boolean)),
    ).slice(0, 30);
  }

  if (typeof patch.persona_name === "string") {
    next.persona_name = patch.persona_name.trim() || "คุณชายส้ม";
  }

  if (typeof patch.default_character_desc === "string") {
    next.default_character_desc = patch.default_character_desc.trim() || BASE_CHARACTER_DESC;
  }

  if (typeof patch.default_hashtags === "string") {
    next.default_hashtags = patch.default_hashtags.trim() || DEFAULT_HASHTAGS;
  }

  if (typeof patch.flow_worker_url === "string") {
    next.flow_worker_url = patch.flow_worker_url.trim().replace(/\/$/, "") || "http://127.0.0.1:4100";
  }

  if (typeof patch.tour_completed === "boolean") {
    next.tour_completed = patch.tour_completed;
  }

  await writePrivateJson(userSettingsPath(email), next);

  // ซิงก์ตาราง schedule_config เดิมด้วยเมื่อบัญชี Owner Admin (btigert02@gmail.com) แก้ไขตารางเวลาหรือ IG ต้นทาง
  if (owner && (patch.active_slots || patch.max_per_day !== undefined || patch.target_ig_sources || patch.fb_page_id !== undefined || patch.timezone)) {
    try {
      const legacy = await getLegacyAdminScheduleRow();
      const dbUpdate: Record<string, unknown> = {};
      if (next.active_slots) dbUpdate.active_slots = next.active_slots;
      if (next.max_per_day !== undefined) dbUpdate.max_per_day = next.max_per_day;
      if (next.target_ig_sources) dbUpdate.target_ig_sources = next.target_ig_sources;
      if (patch.fb_page_id !== undefined) dbUpdate.page_id = next.fb_page_id;
      if (next.timezone) dbUpdate.timezone = next.timezone;
      if (Object.keys(dbUpdate).length > 0) {
        await getSupabaseAdmin().from("schedule_config").update(dbUpdate).eq("id", legacy.id);
      }
    } catch {
      // ไม่เป็นไร ค่าใน user-settings บันทึกสำเร็จแล้ว
    }
  }

  return resolveUserSettingsByEmail(email);
}

// ============================================================================
// ระบบผูกความเป็นเจ้าของข้อมูลรายบุคคล (Resource Ownership Map)
// ข้อมูลเดิมทั้งหมดที่สร้างไว้ก่อนหน้าจะผูกเป็นของ btigert02@gmail.com อัตโนมัติ
// ============================================================================

async function readResourceOwnerMap(): Promise<ResourceOwnerMap> {
  const empty: ResourceOwnerMap = {
    ingredients: {},
    candidates: {},
    productions: {},
    slots: {},
  };
  const data = await readPrivateJson<Partial<ResourceOwnerMap>>(RESOURCE_OWNERS_PATH, empty);
  return {
    ingredients: data.ingredients ?? {},
    candidates: data.candidates ?? {},
    productions: data.productions ?? {},
    slots: data.slots ?? {},
  };
}

export async function recordResourceOwner(kind: ResourceKind, ids: string | string[], email: string): Promise<void> {
  const list = (Array.isArray(ids) ? ids : [ids]).filter(Boolean);
  if (!list.length) return;
  const cleanEmail = email.trim().toLowerCase();
  const map = await readResourceOwnerMap();
  for (const id of list) {
    map[kind][id] = cleanEmail;
  }
  await writePrivateJson(RESOURCE_OWNERS_PATH, map);
}

export async function getResourceOwnerEmail(kind: ResourceKind, id: string): Promise<string> {
  const map = await readResourceOwnerMap();
  return map[kind][id] ?? OWNER_EMAIL;
}

export async function filterResourcesForEmail<T extends { id: string }>(
  kind: ResourceKind,
  items: T[],
  emailInput: string | null | undefined,
): Promise<T[]> {
  const email = (emailInput || OWNER_EMAIL).trim().toLowerCase();
  const owner = isOwnerEmail(email);
  const map = await readResourceOwnerMap();
  const kindMap = map[kind];
  return items.filter((item) => {
    const recordedOwner = kindMap[item.id];
    if (!recordedOwner) {
      // ข้อมูลเดิมที่สร้างไว้ก่อนหน้า เป็นของ Admin (btigert02@gmail.com) เท่านั้น
      return owner;
    }
    return recordedOwner === email;
  });
}
