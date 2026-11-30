import "server-only";
import { DEFAULT_SLOTS, DEFAULT_TIMEZONE, MAX_SLOTS_PER_DAY } from "./constants";
import { getSupabaseAdmin } from "./supabase/server";
import { normalizeSlots } from "./time";
import type { MasterIngredient, ScheduleConfig } from "./types";

function envDefaultSlots(): string[] {
  const fromEnv = normalizeSlots((process.env.NEXT_PUBLIC_DEFAULT_SLOTS ?? "").split(","));
  return fromEnv.length ? fromEnv : DEFAULT_SLOTS;
}

function envMaxPerDay(): number {
  const n = Number(process.env.NEXT_PUBLIC_MAX_DAILY_POSTS ?? MAX_SLOTS_PER_DAY);
  return Math.min(MAX_SLOTS_PER_DAY, Math.max(1, Number.isFinite(n) ? Math.floor(n) : MAX_SLOTS_PER_DAY));
}

/** ดึง schedule_config แถวแรก (ถ้ายังไม่มีจะสร้างค่าเริ่มต้นให้อัตโนมัติ) */
export async function getScheduleConfig(): Promise<ScheduleConfig> {
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("schedule_config")
    .select("*")
    .order("updated_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`อ่าน schedule_config ไม่สำเร็จ: ${error.message}`);
  if (data) return data as ScheduleConfig;

  const { data: created, error: insertError } = await sb
    .from("schedule_config")
    .insert({
      page_id: process.env.FB_PAGE_ID ?? null,
      active_slots: envDefaultSlots(),
      max_per_day: envMaxPerDay(),
      timezone: process.env.NEXT_PUBLIC_DEFAULT_TIMEZONE || DEFAULT_TIMEZONE,
    })
    .select("*")
    .single();
  if (insertError) throw new Error(`สร้าง schedule_config ไม่สำเร็จ: ${insertError.message}`);
  return created as ScheduleConfig;
}

/** จำนวนโพสต์สูงสุดต่อวันที่ใช้งานจริง (ไม่เกิน 3 และไม่เกินจำนวนสล็อตที่เปิดใช้) */
export function effectiveMaxPerDay(config: ScheduleConfig): number {
  const slots = normalizeSlots(config.active_slots);
  return Math.max(1, Math.min(MAX_SLOTS_PER_DAY, config.max_per_day, slots.length || 1));
}

export async function getIngredient(id?: string | null): Promise<MasterIngredient | null> {
  const sb = getSupabaseAdmin();
  if (id) {
    const { data, error } = await sb.from("master_ingredients").select("*").eq("id", id).maybeSingle();
    if (error) throw new Error(error.message);
    if (data) return data as MasterIngredient;
  }
  const { data, error } = await sb
    .from("master_ingredients")
    .select("*")
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as MasterIngredient | null) ?? null;
}
