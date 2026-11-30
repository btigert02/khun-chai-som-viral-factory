import { fail, ok, UUID_RE } from "@/lib/http";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import type { PublishSlot } from "@/lib/types";
import { errorMessage } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** DELETE /api/schedule/slots/[id] — ยกเลิกคิว (คลิปกลับไปสถานะ "พร้อมเข้าคิว") */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!UUID_RE.test(id)) return fail("id ไม่ถูกต้อง");
    const sb = getSupabaseAdmin();
    const { data, error } = await sb.from("publish_slots").select("*").eq("id", id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return fail("ไม่พบสล็อตนี้", 404);
    const slot = data as PublishSlot;
    if (slot.publish_status === "PUBLISHED") return fail("คลิปนี้โพสต์ไปแล้ว ยกเลิกคิวไม่ได้", 409);
    if (slot.publish_status === "UPLOADING") return fail("คลิปนี้กำลังอัปโหลดอยู่", 409);

    const { error: deleteError } = await sb.from("publish_slots").delete().eq("id", id);
    if (deleteError) throw new Error(deleteError.message);
    if (slot.production_id) {
      await sb
        .from("som_productions")
        .update({ status: "READY_TO_SCHEDULE", error_message: null })
        .eq("id", slot.production_id);
    }
    return ok({ cancelled: true, hadFbSchedule: Boolean(slot.fb_reel_id) });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}
