import { MAX_MP4_BYTES, STORAGE_BUCKETS } from "@/lib/constants";
import { fail, ok, readJson, UUID_RE } from "@/lib/http";
import { getSupabaseAdmin, publicStorageUrl } from "@/lib/supabase/server";
import type { SomProduction } from "@/lib/types";
import { errorMessage } from "@/lib/utils";
import { storeRenderedReel } from "@/lib/video-generator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function markVideoReady(id: string, mp4Url: string) {
  const sb = getSupabaseAdmin();
  const { data: current, error: readError } = await sb.from("som_productions").select("status").eq("id", id).maybeSingle();
  if (readError) throw new Error(readError.message);
  if (!current) throw new Error("ไม่พบโปรดักชันนี้");
  // ถ้าอยู่ในคิวแล้ว ให้คงสถานะ SCHEDULED (แค่เปลี่ยนไฟล์)
  const keepStatus = current.status === "SCHEDULED" || current.status === "PUBLISHED";
  const { data, error } = await sb
    .from("som_productions")
    .update({
      mp4_storage_url: mp4Url,
      error_message: null,
      ...(keepStatus ? {} : { status: "READY_TO_SCHEDULE" }),
    })
    .eq("id", id)
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return data as SomProduction;
}

/**
 * POST /api/productions/[id]/upload-mp4
 * - JSON { action: "sign", fileName, contentType, size } -> ออก Signed Upload URL (เบราว์เซอร์อัปโหลดตรงเข้า Supabase)
 * - JSON { action: "confirm", path }                     -> ผูกไฟล์กับโปรดักชัน + เปลี่ยนสถานะเป็น READY_TO_SCHEDULE
 * - multipart/form-data { file }                        -> อัปโหลดผ่าน Server (สำหรับไฟล์เล็ก / สคริปต์)
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!UUID_RE.test(id)) return fail("id ไม่ถูกต้อง");

    const contentType = req.headers.get("content-type") ?? "";
    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file");
      if (!(file instanceof File)) return fail("ไม่พบไฟล์");
      if (file.type !== "video/mp4") return fail("รองรับเฉพาะไฟล์ .mp4");
      if (file.size > MAX_MP4_BYTES) return fail("ไฟล์ใหญ่เกิน 50MB");
      const url = await storeRenderedReel(id, file, file.type);
      return ok({ production: await markVideoReady(id, url) });
    }

    const body = await readJson<{ action?: string; fileName?: string; contentType?: string; size?: number; path?: string }>(req);

    if (body.action === "sign") {
      if (body.contentType && body.contentType !== "video/mp4") return fail("รองรับเฉพาะไฟล์ .mp4");
      if (typeof body.size === "number" && body.size > MAX_MP4_BYTES) return fail("ไฟล์ใหญ่เกิน 50MB");
      const path = `${id}/${Date.now()}.mp4`;
      const { data, error } = await getSupabaseAdmin().storage.from(STORAGE_BUCKETS.reels).createSignedUploadUrl(path);
      if (error) throw new Error(error.message);
      return ok({ bucket: STORAGE_BUCKETS.reels, path: data.path, token: data.token });
    }

    if (body.action === "confirm") {
      if (!body.path || !body.path.startsWith(`${id}/`)) return fail("path ไม่ถูกต้อง");
      const url = publicStorageUrl(STORAGE_BUCKETS.reels, body.path);
      return ok({ production: await markVideoReady(id, url) });
    }

    return fail("action ต้องเป็น sign หรือ confirm");
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}
