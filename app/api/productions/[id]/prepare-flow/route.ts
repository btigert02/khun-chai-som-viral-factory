import { STORAGE_BUCKETS } from "@/lib/constants";
import { fail, ok, UUID_RE } from "@/lib/http";
import { getSupabaseAdmin, publicStorageUrl } from "@/lib/supabase/server";
import type { ProductionWithRelations } from "@/lib/types";
import { filterResourcesForEmail, getCurrentEffectiveSettings } from "@/lib/user-settings";
import { errorMessage } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/productions/[id]/prepare-flow
 * เตรียมข้อมูลพรอมต์ + รูปต้นแบบ + ออก Signed Upload URL สำหรับให้ Local Flow Worker
 * อัปโหลดไฟล์ 1080p MP4 ตรงขึ้น Supabase Storage (รองรับทั้งเว็บออนไลน์ Vercel และ localhost โดยไม่ติดเพดาน 4.5MB)
 */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!UUID_RE.test(id)) return fail("id ไม่ถูกต้อง");

    const eff = await getCurrentEffectiveSettings();
    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("som_productions")
      .select("*, candidate:viral_candidates(*), ingredient:master_ingredients(*)")
      .eq("id", id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return fail("ไม่พบโปรดักชันนี้", 404);

    const owned = await filterResourcesForEmail("productions", [data as ProductionWithRelations], eff.email);
    const production = owned[0];
    if (!production) return fail("ไม่มีสิทธิ์เข้าถึงโปรดักชันนี้", 403);

    const objectPath = `${production.id}/${Date.now()}.mp4`;
    const { data: signed, error: signErr } = await sb.storage
      .from(STORAGE_BUCKETS.reels)
      .createSignedUploadUrl(objectPath, { upsert: true });
    if (signErr || !signed?.signedUrl) {
      throw new Error(`สร้าง Signed Upload URL ไม่สำเร็จ: ${signErr?.message ?? "unknown"}`);
    }

    const publicVideoUrl = publicStorageUrl(STORAGE_BUCKETS.reels, objectPath);

    await sb
      .from("som_productions")
      .update({ generation_mode: "WRAPPER_API", error_message: null })
      .eq("id", production.id);

    return ok({
      production_id: production.id,
      prompt: production.flow_video_prompt_15s,
      ingredient_image_url: production.ingredient?.image_url ?? null,
      signed_upload_url: signed.signedUrl,
      public_video_url: publicVideoUrl,
      flow_worker_url: eff.flowWorkerUrl,
    });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}
