import { fail, ok, readJson, UUID_RE } from "@/lib/http";
import { resolveTargetSlot } from "@/lib/scheduler";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { DATE_RE } from "@/lib/time";
import type { PublishSlot } from "@/lib/types";
import { errorMessage } from "@/lib/utils";

export const dynamic = "force-dynamic";

/**
 * POST /api/schedule/swap
 * - { slot_a, slot_b }                       -> สลับคลิประหว่าง 2 สล็อต (ต้องเป็น "รอโพสต์" ทั้งคู่)
 * - { slot_a, target_date, target_index }    -> ย้ายคลิปไปสล็อตว่าง (เคารพโควตาสูงสุดต่อวัน)
 */
export async function POST(req: Request) {
  try {
    const body = await readJson<{ slot_a?: string; slot_b?: string; target_date?: string; target_index?: number }>(req);
    if (!body.slot_a || !UUID_RE.test(body.slot_a)) return fail("slot_a ไม่ถูกต้อง");
    const sb = getSupabaseAdmin();

    const { data: aData, error: aError } = await sb.from("publish_slots").select("*").eq("id", body.slot_a).maybeSingle();
    if (aError) throw new Error(aError.message);
    if (!aData) return fail("ไม่พบสล็อตต้นทาง", 404);
    const a = aData as PublishSlot;
    if (a.publish_status !== "PENDING") return fail("สลับ/ย้ายได้เฉพาะคิวที่ยังรอโพสต์");
    if (a.fb_reel_id) {
      return fail(
        "คลิปนี้ถูกส่งไปตั้งเวลารอไว้ในหลังบ้านเพจ Facebook แล้ว (Facebook ล็อกเวลาที่ส่งไปแล้ว แก้ไขได้ใน Meta Business Suite)",
        409,
      );
    }

    // ---------- ย้ายไปสล็อตว่าง ----------
    if (!body.slot_b) {
      const date = body.target_date ?? "";
      const index = Number(body.target_index);
      if (!DATE_RE.test(date) || !Number.isInteger(index) || index < 1 || index > 3) {
        return fail("ต้องระบุ target_date และ target_index (1-3)");
      }
      const { slotTime, scheduledAt, maxPerDay } = await resolveTargetSlot(date, index);
      const { count, error: countError } = await sb
        .from("publish_slots")
        .select("id", { count: "exact", head: true })
        .eq("scheduled_date", date)
        .neq("id", a.id);
      if (countError) throw new Error(countError.message);
      if ((count ?? 0) >= maxPerDay) return fail(`วันนั้นมีคิวครบ ${maxPerDay} คลิปแล้ว`);

      const { data, error } = await sb
        .from("publish_slots")
        .update({
          scheduled_date: date,
          slot_index: index,
          slot_time: slotTime,
          scheduled_at_utc: scheduledAt.toISOString(),
        })
        .eq("id", a.id)
        .select("*")
        .single();
      if (error) {
        if (error.code === "23505") return fail("สล็อตปลายทางถูกจองไปแล้ว", 409);
        throw new Error(error.message);
      }
      return ok({ moved: data });
    }

    // ---------- สลับ 2 สล็อต ----------
    if (!UUID_RE.test(body.slot_b) || body.slot_b === body.slot_a) return fail("slot_b ไม่ถูกต้อง");
    const { data: bData, error: bError } = await sb.from("publish_slots").select("*").eq("id", body.slot_b).maybeSingle();
    if (bError) throw new Error(bError.message);
    if (!bData) return fail("ไม่พบสล็อตปลายทาง", 404);
    const b = bData as PublishSlot;
    if (b.publish_status !== "PENDING") return fail("สลับได้เฉพาะคิวที่ยังรอโพสต์");
    if (b.fb_reel_id) {
      return fail("คิวปลายทางถูกส่งไปตั้งเวลาไว้บนเพจ Facebook แล้ว สลับไม่ได้", 409);
    }

    // production_id เป็น UNIQUE -> ปลดจาก A ก่อน แล้วค่อยสลับ
    const steps = [
      sb.from("publish_slots").update({ production_id: null }).eq("id", a.id),
      sb.from("publish_slots").update({ production_id: a.production_id }).eq("id", b.id),
      sb.from("publish_slots").update({ production_id: b.production_id }).eq("id", a.id),
    ];
    for (const step of steps) {
      const { error } = await step;
      if (error) throw new Error(error.message);
    }
    return ok({ swapped: [a.id, b.id] });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}
