import "server-only";
import { FB_MAX_SCHEDULE_DAYS } from "./constants";
import { publishReelToPage } from "./facebook";
import { getSupabaseAdmin } from "./supabase/server";
import type { PublishSlot, SomProduction } from "./types";
import { getResourceOwnerEmail, resolveUserSettingsByEmail } from "./user-settings";
import { errorMessage } from "./utils";

export interface PublishOutcome {
  slotId: string;
  status: "PUBLISHED" | "SCHEDULED_ON_FB" | "FAILED" | "SKIPPED";
  message: string;
  fbReelId?: string;
  permalink?: string | null;
}

/**
 * ซิงก์สถานะอัตโนมัติ: สล็อตที่ส่งไปตั้งเวลาไว้บนเพจ Facebook แล้ว (fb_reel_id != null)
 * เมื่อถึงเวลา scheduled_at_utc เซิร์ฟเวอร์ Facebook จะปล่อยโพสต์ให้เอง -> ปรับสถานะใน DB เป็น PUBLISHED
 */
export async function syncCompletedFacebookSchedules(): Promise<void> {
  const sb = getSupabaseAdmin();
  const { data: dueScheduled } = await sb
    .from("publish_slots")
    .select("id, production_id")
    .eq("publish_status", "PENDING")
    .not("fb_reel_id", "is", null)
    .lte("scheduled_at_utc", new Date().toISOString());

  if (!dueScheduled?.length) return;

  const slotIds = dueScheduled.map((s) => s.id as string);
  const prodIds = dueScheduled.map((s) => s.production_id as string | null).filter((x): x is string => Boolean(x));

  await sb
    .from("publish_slots")
    .update({
      publish_status: "PUBLISHED",
      log_detail: `Facebook ปล่อยคลิปตามเวลาอัตโนมัติแล้ว (${new Date().toISOString()})`,
    })
    .in("id", slotIds);

  if (prodIds.length) {
    await sb.from("som_productions").update({ status: "PUBLISHED", error_message: null }).in("id", prodIds);
  }
}

/**
 * อัปโหลดคลิปขึ้นไปตั้งเวลารอไว้บนเพจ Facebook โดยตรง (video_state=SCHEDULED)
 * หลังจากส่งสำเร็จ ผู้ใช้ปิดเว็บและปิดคอมพิวเตอร์ได้เลย 100% Facebook จะโพสต์ให้เองเมื่อถึงเวลา
 */
export async function scheduleSlotOnFacebook(slotId: string): Promise<PublishSlot> {
  const sb = getSupabaseAdmin();

  const { data: existing, error: readErr } = await sb
    .from("publish_slots")
    .select("*")
    .eq("id", slotId)
    .maybeSingle();
  if (readErr) throw new Error(readErr.message);
  if (!existing) throw new Error("ไม่พบสล็อตนี้");
  const current = existing as PublishSlot;
  if (current.fb_reel_id && current.publish_status === "PENDING") {
    return current;
  }

  const scheduledMs = new Date(current.scheduled_at_utc).getTime();
  const minMs = Date.now() + 10.5 * 60 * 1000;
  const maxMs = Date.now() + FB_MAX_SCHEDULE_DAYS * 24 * 60 * 60 * 1000;
  if (scheduledMs < minMs) {
    throw new Error(
      "เวลาโพสต์ของสล็อตนี้ใกล้เกิน 10 นาทีตามกฎของ Facebook (กรุณาย้ายไปสล็อตถัดไป หรือกดปุ่ม 'โพสต์ทันที' แทน)",
    );
  }
  if (scheduledMs > maxMs) {
    throw new Error(`Facebook อนุญาตให้ตั้งเวลาล่วงหน้าได้ไม่เกิน ${FB_MAX_SCHEDULE_DAYS} วัน`);
  }

  const { data: claimed, error: claimError } = await sb
    .from("publish_slots")
    .update({
      publish_status: "UPLOADING",
      log_detail: `กำลังอัปโหลดไปตั้งเวลาบนเพจ Facebook (${new Date().toISOString()})`,
    })
    .eq("id", slotId)
    .in("publish_status", ["PENDING", "FAILED"])
    .select("*")
    .maybeSingle();
  if (claimError) throw new Error(claimError.message);
  if (!claimed) throw new Error("สล็อตนี้กำลังอัปโหลดหรือโพสต์ไปแล้ว");
  const slot = claimed as PublishSlot;

  try {
    if (!slot.production_id) throw new Error("สล็อตนี้ไม่มีคลิปผูกอยู่");
    const { data: prodData, error: prodError } = await sb
      .from("som_productions")
      .select("*")
      .eq("id", slot.production_id)
      .maybeSingle();
    if (prodError) throw new Error(prodError.message);
    if (!prodData) throw new Error("ไม่พบโปรดักชันที่ผูกกับสล็อตนี้");
    const prod = prodData as SomProduction;
    if (!prod.mp4_storage_url) throw new Error("โปรดักชันนี้ยังไม่มีไฟล์ MP4");

    const ownerEmail = await getResourceOwnerEmail("productions", prod.id);
    const eff = await resolveUserSettingsByEmail(ownerEmail);
    const pageId = eff.fbPageId;
    const accessToken = eff.fbPageAccessToken;
    if (!pageId || !accessToken) {
      throw new Error(
        "ยังไม่ได้ตั้งค่า Facebook Page ID / Page Access Token สำหรับบัญชีของคุณ — กรุณาไปที่เมนู 'ตั้งค่าส่วนตัว' (/settings)",
      );
    }

    const description = [prod.fb_caption_th.trim(), prod.fb_hashtags.trim()].filter(Boolean).join("\n\n");
    const result = await publishReelToPage({
      pageId,
      accessToken,
      videoUrl: prod.mp4_storage_url,
      description,
      scheduledPublishTimeUnix: Math.floor(scheduledMs / 1000),
    });

    const { data: updatedSlot, error: updErr } = await sb
      .from("publish_slots")
      .update({
        publish_status: "PENDING",
        fb_reel_id: result.videoId,
        fb_permalink: result.permalink,
        log_detail: "ส่งไปตั้งเวลารอไว้บนเพจ Facebook แล้ว (ปิดคอมได้เลย)",
      })
      .eq("id", slot.id)
      .select("*")
      .single();
    if (updErr) throw new Error(updErr.message);

    await sb.from("som_productions").update({ status: "SCHEDULED", error_message: null }).eq("id", prod.id);
    return updatedSlot as PublishSlot;
  } catch (e) {
    const msg = errorMessage(e).slice(0, 2000);
    await sb.from("publish_slots").update({ publish_status: "FAILED", log_detail: msg }).eq("id", slot.id);
    if (slot.production_id) {
      await sb.from("som_productions").update({ status: "FAILED", error_message: msg }).eq("id", slot.production_id);
    }
    throw new Error(msg);
  }
}

/**
 * โพสต์สล็อตเดียวขึ้น Facebook Reels ทันที (video_state=PUBLISHED)
 * - ใช้กับปุ่ม "โพสต์ทันที (Test Publish)" หรือสล็อตที่ไม่ได้ตั้งเวลาผ่าน FB ล่วงหน้า
 */
export async function publishSlot(slotId: string, opts: { force?: boolean } = {}): Promise<PublishOutcome> {
  const sb = getSupabaseAdmin();
  const { data: preCheck } = await sb.from("publish_slots").select("*").eq("id", slotId).maybeSingle();
  const pre = preCheck as PublishSlot | null;
  if (pre?.fb_reel_id && pre.publish_status === "PENDING") {
    if (new Date(pre.scheduled_at_utc).getTime() <= Date.now()) {
      await syncCompletedFacebookSchedules();
      return { slotId, status: "PUBLISHED", message: "คลิปนี้ถูกปล่อยบนเพจ Facebook ตามเวลาแล้ว", fbReelId: pre.fb_reel_id };
    }
    return {
      slotId,
      status: "SKIPPED",
      message: "คลิปนี้ถูกส่งไปตั้งเวลารอไว้บนเพจ Facebook แล้ว ระบบจะไม่โพสต์ซ้ำเพื่อป้องกันคลิปเบิ้ล",
    };
  }

  const allowed = opts.force ? ["PENDING", "FAILED"] : ["PENDING"];
  const { data: claimed, error: claimError } = await sb
    .from("publish_slots")
    .update({ publish_status: "UPLOADING", log_detail: `เริ่มอัปโหลดทันที ${new Date().toISOString()}` })
    .eq("id", slotId)
    .in("publish_status", allowed)
    .is("fb_reel_id", null)
    .select("*")
    .maybeSingle();
  if (claimError) throw new Error(claimError.message);
  if (!claimed) {
    return { slotId, status: "SKIPPED", message: "สล็อตนี้ไม่อยู่ในสถานะที่โพสต์ได้ (อาจกำลังอัปโหลดหรือโพสต์ไปแล้ว)" };
  }
  const slot = claimed as PublishSlot;

  try {
    if (!slot.production_id) throw new Error("สล็อตนี้ไม่มีคลิปผูกอยู่");
    const { data: prodData, error: prodError } = await sb
      .from("som_productions")
      .select("*")
      .eq("id", slot.production_id)
      .maybeSingle();
    if (prodError) throw new Error(prodError.message);
    if (!prodData) throw new Error("ไม่พบโปรดักชันที่ผูกกับสล็อตนี้");
    const prod = prodData as SomProduction;
    if (!prod.mp4_storage_url) throw new Error("โปรดักชันนี้ยังไม่มีไฟล์ MP4");

    const ownerEmail = await getResourceOwnerEmail("productions", prod.id);
    const eff = await resolveUserSettingsByEmail(ownerEmail);
    const pageId = eff.fbPageId;
    const accessToken = eff.fbPageAccessToken;
    if (!pageId || !accessToken) {
      throw new Error(
        "ยังไม่ได้ตั้งค่า Facebook Page ID / Page Access Token สำหรับบัญชีของคุณ — กรุณาไปที่เมนู 'ตั้งค่าส่วนตัว' (/settings)",
      );
    }

    const description = [prod.fb_caption_th.trim(), prod.fb_hashtags.trim()].filter(Boolean).join("\n\n");
    const result = await publishReelToPage({
      pageId,
      accessToken,
      videoUrl: prod.mp4_storage_url,
      description,
    });

    await sb
      .from("publish_slots")
      .update({
        publish_status: "PUBLISHED",
        fb_reel_id: result.videoId,
        fb_permalink: result.permalink,
        log_detail: `โพสต์ทันทีสำเร็จ ${new Date().toISOString()}`,
      })
      .eq("id", slot.id);
    await sb.from("som_productions").update({ status: "PUBLISHED", error_message: null }).eq("id", prod.id);

    return {
      slotId,
      status: "PUBLISHED",
      message: "โพสต์ขึ้น Facebook Reels สำเร็จ",
      fbReelId: result.videoId,
      permalink: result.permalink,
    };
  } catch (e) {
    const msg = errorMessage(e).slice(0, 2000);
    await sb.from("publish_slots").update({ publish_status: "FAILED", log_detail: msg }).eq("id", slot.id);
    if (slot.production_id) {
      await sb.from("som_productions").update({ status: "FAILED", error_message: msg }).eq("id", slot.production_id);
    }
    return { slotId, status: "FAILED", message: msg };
  }
}

/** ใช้โดย Cron (ทางเลือกเสริม): ซิงก์สล็อตที่ถึงเวลาแล้ว และปล่อยสล็อตที่ยังไม่เคยส่งขึ้น FB */
export async function runDuePublishes(limit = 3): Promise<PublishOutcome[]> {
  await syncCompletedFacebookSchedules();
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("publish_slots")
    .select("id")
    .eq("publish_status", "PENDING")
    .is("fb_reel_id", null)
    .lte("scheduled_at_utc", new Date().toISOString())
    .order("scheduled_at_utc", { ascending: true })
    .limit(limit);
  if (error) throw new Error(error.message);

  const outcomes: PublishOutcome[] = [];
  for (const row of (data ?? []) as { id: string }[]) {
    outcomes.push(await publishSlot(row.id));
  }
  return outcomes;
}
