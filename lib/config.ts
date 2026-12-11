import "server-only";
import { MAX_SLOTS_PER_DAY } from "./constants";
import { getSupabaseAdmin } from "./supabase/server";
import { normalizeSlots } from "./time";
import type { MasterIngredient, ScheduleConfig } from "./types";
import {
  filterResourcesForEmail,
  getCurrentEffectiveSettings,
  resolveUserSettingsByEmail,
} from "./user-settings";

/** ดึงค่าตารางเวลาและ IG ต้นทางตามผู้ใช้ที่ล็อกอินอยู่ (Admin btigert02@gmail.com ดึงค่าเดิมอัตโนมัติ) */
export async function getScheduleConfig(emailOverride?: string): Promise<ScheduleConfig> {
  const eff = emailOverride
    ? await resolveUserSettingsByEmail(emailOverride)
    : await getCurrentEffectiveSettings();

  return {
    id: eff.email,
    page_id: eff.fbPageId,
    active_slots: eff.activeSlots,
    max_per_day: eff.maxPerDay,
    timezone: eff.timezone,
    target_ig_sources: eff.targetIgSources,
    updated_at: eff.updatedAt,
  };
}

/** จำนวนโพสต์สูงสุดต่อวันที่ใช้งานจริง (ไม่เกิน 3 และไม่เกินจำนวนสล็อตที่เปิดใช้) */
export function effectiveMaxPerDay(config: ScheduleConfig): number {
  const slots = normalizeSlots(config.active_slots);
  return Math.max(1, Math.min(MAX_SLOTS_PER_DAY, config.max_per_day, slots.length || 1));
}

export async function getIngredient(id?: string | null): Promise<MasterIngredient | null> {
  const eff = await getCurrentEffectiveSettings();
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("master_ingredients")
    .select("*")
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  const owned = await filterResourcesForEmail("ingredients", (data ?? []) as MasterIngredient[], eff.email);
  if (id) {
    const match = owned.find((item) => item.id === id);
    if (match) return match;
  }
  return owned[0] ?? null;
}
