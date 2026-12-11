import "server-only";
import { effectiveMaxPerDay, getScheduleConfig } from "./config";
import { FB_MAX_SCHEDULE_DAYS, MAX_SLOTS_PER_DAY, SLOT_BUFFER_MINUTES } from "./constants";
import { scheduleSlotOnFacebook } from "./publisher";
import { getSupabaseAdmin } from "./supabase/server";
import { addDays, normalizeSlots, todayInTz, zonedTimeToUtc } from "./time";
import type { PublishSlot, SomProduction } from "./types";
import { getResourceOwnerEmail, recordResourceOwner } from "./user-settings";

const HORIZON_DAYS = 60;

/**
 * จองสล็อตโพสต์ว่างถัดไปให้ production
 * - ไล่ตั้งแต่วันนี้ (ตามโซนเวลาใน config) ไปข้างหน้า
 * - ข้ามสล็อตที่เวลาผ่านไปแล้ว หรือเหลือน้อยกว่า 10 นาที
 * - วันไหนมีโพสต์ครบ max_per_day (ไม่เกิน 3) แล้ว ข้ามไปวันถัดไปอัตโนมัติ
 * - Database มี UNIQUE(scheduled_date, slot_index) กันชนอีกชั้น
 */
export async function assignNextAvailableSlot(productionId: string): Promise<PublishSlot> {
  const sb = getSupabaseAdmin();

  const { data: production, error: prodError } = await sb
    .from("som_productions")
    .select("*")
    .eq("id", productionId)
    .maybeSingle();
  if (prodError) throw new Error(prodError.message);
  if (!production) throw new Error("ไม่พบโปรดักชันนี้");
  const prod = production as SomProduction;
  if (!prod.mp4_storage_url) throw new Error("ยังไม่มีไฟล์ MP4 — อัปโหลดคลิปจาก Google Flow ก่อนส่งเข้าคิว");
  if (prod.status === "PUBLISHED") throw new Error("คลิปนี้โพสต์ไปแล้ว");

  const { data: existing, error: existingError } = await sb
    .from("publish_slots")
    .select("*")
    .eq("production_id", productionId)
    .maybeSingle();
  if (existingError) throw new Error(existingError.message);
  if (existing) {
    const existingSlot = existing as PublishSlot;
    const withinFbWindow =
      new Date(existingSlot.scheduled_at_utc).getTime() <= Date.now() + FB_MAX_SCHEDULE_DAYS * 24 * 60 * 60 * 1000;
    if (!existingSlot.fb_reel_id && existingSlot.publish_status !== "PUBLISHED" && withinFbWindow) {
      return await scheduleSlotOnFacebook(existingSlot.id);
    }
    return existingSlot;
  }

  const ownerEmail = await getResourceOwnerEmail("productions", productionId);
  const config = await getScheduleConfig(ownerEmail);
  const slots = normalizeSlots(config.active_slots);
  if (!slots.length) throw new Error("ยังไม่ได้ตั้งค่าเวลาโพสต์ในหน้า ตั้งค่าส่วนตัว หรือ ปฏิทินคิวโพสต์");
  const maxPerDay = Math.min(MAX_SLOTS_PER_DAY, effectiveMaxPerDay(config));
  const tz = config.timezone;

  const today = todayInTz(tz);
  const lastDay = addDays(today, HORIZON_DAYS);
  const { data: taken, error: takenError } = await sb
    .from("publish_slots")
    .select("scheduled_date, slot_index")
    .gte("scheduled_date", today)
    .lte("scheduled_date", lastDay);
  if (takenError) throw new Error(takenError.message);

  const usage = new Map<string, Set<number>>();
  for (const row of (taken ?? []) as Pick<PublishSlot, "scheduled_date" | "slot_index">[]) {
    if (!usage.has(row.scheduled_date)) usage.set(row.scheduled_date, new Set());
    usage.get(row.scheduled_date)!.add(row.slot_index);
  }

  const earliest = Date.now() + SLOT_BUFFER_MINUTES * 60 * 1000;

  for (let offset = 0; offset <= HORIZON_DAYS; offset++) {
    const date = addDays(today, offset);
    const used = usage.get(date) ?? new Set<number>();

    for (let i = 0; i < slots.length; i++) {
      if (used.size >= maxPerDay) break; // วันนี้เต็มโควตาแล้ว -> วันถัดไป
      const slotIndex = i + 1;
      if (used.has(slotIndex)) continue;

      const slotTime = slots[i];
      const scheduledAt = zonedTimeToUtc(date, slotTime, tz);
      if (scheduledAt.getTime() < earliest) continue;

      const { data: inserted, error: insertError } = await sb
        .from("publish_slots")
        .insert({
          scheduled_date: date,
          slot_index: slotIndex,
          slot_time: slotTime,
          scheduled_at_utc: scheduledAt.toISOString(),
          production_id: productionId,
          publish_status: "PENDING",
        })
        .select("*")
        .single();

      if (insertError) {
        // 23505 = unique_violation (มีคนจองตัดหน้า) -> ลองสล็อตถัดไป
        if (insertError.code === "23505") {
          used.add(slotIndex);
          usage.set(date, used);
          continue;
        }
        throw new Error(insertError.message);
      }

      const createdSlot = inserted as PublishSlot;
      await recordResourceOwner("slots", createdSlot.id, ownerEmail);

      const { error: statusError } = await sb
        .from("som_productions")
        .update({ status: "SCHEDULED", error_message: null })
        .eq("id", productionId);
      if (statusError) throw new Error(statusError.message);

      // หากเวลาโพสต์อยู่ในช่วงไม่เกิน 29 วัน ให้ส่งคลิปขึ้นไปตั้งเวลารอไว้บนเพจ Facebook ทันที (ปิดคอมได้เลย)
      if (scheduledAt.getTime() <= Date.now() + FB_MAX_SCHEDULE_DAYS * 24 * 60 * 60 * 1000) {
        return await scheduleSlotOnFacebook(createdSlot.id);
      }
      return createdSlot;
    }
  }

  throw new Error(`คิวเต็มทุกสล็อตใน ${HORIZON_DAYS} วันข้างหน้า`);
}

/** ตรวจว่าย้ายสล็อตไปวัน/ลำดับเป้าหมายได้หรือไม่ แล้วคืนค่าเวลา */
export async function resolveTargetSlot(date: string, slotIndex: number) {
  const config = await getScheduleConfig();
  const slots = normalizeSlots(config.active_slots);
  const slotTime = slots[slotIndex - 1];
  if (!slotTime) throw new Error("สล็อตนี้ไม่ได้เปิดใช้งาน");
  const scheduledAt = zonedTimeToUtc(date, slotTime, config.timezone);
  if (scheduledAt.getTime() < Date.now() + SLOT_BUFFER_MINUTES * 60 * 1000) {
    throw new Error("เวลาของสล็อตนี้ผ่านไปแล้ว (หรือเหลือไม่ถึง 10 นาที)");
  }
  return { slotTime, scheduledAt, maxPerDay: effectiveMaxPerDay(config) };
}
