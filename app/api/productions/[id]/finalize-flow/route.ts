import { STORAGE_BUCKETS } from "@/lib/constants";
import { fail, ok, readJson, UUID_RE } from "@/lib/http";
import { assignNextAvailableSlot } from "@/lib/scheduler";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import type { PublishSlot, SomProduction } from "@/lib/types";
import { filterResourcesForEmail, getCurrentEffectiveSettings } from "@/lib/user-settings";
import { errorMessage } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * POST /api/productions/[id]/finalize-flow
 * บันทึก URL คลิป 1080p ที่ Local Flow Worker อัปโหลดขึ้น Supabase Storage เสร็จแล้ว
 * และส่งตั้งเวลาโพสต์ขึ้นเพจ Facebook ของผู้ใช้คนนั้นอัตโนมัติ
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!UUID_RE.test(id)) return fail("id ไม่ถูกต้อง");

    const body = await readJson<{
      mp4_storage_url?: string;
      auto_schedule?: boolean;
      failed_error?: string;
    }>(req);

    const eff = await getCurrentEffectiveSettings();
    const sb = getSupabaseAdmin();
    const { data: existing, error: readErr } = await sb
      .from("som_productions")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (readErr) throw new Error(readErr.message);
    if (!existing) return fail("ไม่พบโปรดักชันนี้", 404);

    const owned = await filterResourcesForEmail("productions", [existing as SomProduction], eff.email);
    if (!owned.length) return fail("ไม่มีสิทธิ์เข้าถึงโปรดักชันนี้", 403);

    if (body.failed_error) {
      await sb
        .from("som_productions")
        .update({ error_message: String(body.failed_error).slice(0, 1500) })
        .eq("id", id);
      return ok({ savedError: true });
    }

    const mp4StorageUrl = body.mp4_storage_url?.trim() || "";
    if (!mp4StorageUrl || !mp4StorageUrl.includes(`/${STORAGE_BUCKETS.reels}/`)) {
      return fail("mp4_storage_url ไม่ถูกต้อง", 400);
    }

    const { data: updatedProd, error: prodErr } = await sb
      .from("som_productions")
      .update({
        mp4_storage_url: mp4StorageUrl,
        generation_mode: "WRAPPER_API",
        status: "READY_TO_SCHEDULE",
        error_message: null,
      })
      .eq("id", id)
      .select("*")
      .single();
    if (prodErr) throw new Error(prodErr.message);

    let slot: PublishSlot | null = null;
    let scheduleWarning: string | null = null;
    if (body.auto_schedule !== false) {
      try {
        slot = await assignNextAvailableSlot(id);
      } catch (schedErr) {
        scheduleWarning = errorMessage(schedErr);
      }
    }

    const { data: latestProd } = await sb.from("som_productions").select("*").eq("id", id).maybeSingle();

    return ok({
      mp4StorageUrl,
      production: (latestProd as SomProduction | null) ?? (updatedProd as SomProduction),
      slot,
      scheduleWarning,
    });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}
