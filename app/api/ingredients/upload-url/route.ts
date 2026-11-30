import { MAX_IMAGE_BYTES, STORAGE_BUCKETS } from "@/lib/constants";
import { fail, ok, readJson } from "@/lib/http";
import { getSupabaseAdmin, publicStorageUrl } from "@/lib/supabase/server";
import { errorMessage } from "@/lib/utils";

export const dynamic = "force-dynamic";

const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

/** POST /api/ingredients/upload-url — ออก Signed Upload URL สำหรับรูปต้นแบบคุณชายส้ม */
export async function POST(req: Request) {
  try {
    const { contentType, size } = await readJson<{ contentType?: string; size?: number }>(req);
    const ext = contentType ? EXT[contentType] : undefined;
    if (!ext) return fail("รองรับเฉพาะไฟล์ PNG, JPG หรือ WEBP");
    if (typeof size === "number" && size > MAX_IMAGE_BYTES) return fail("รูปใหญ่เกิน 10MB");

    const path = `looks/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { data, error } = await getSupabaseAdmin().storage.from(STORAGE_BUCKETS.ingredients).createSignedUploadUrl(path);
    if (error) throw new Error(error.message);
    return ok({
      bucket: STORAGE_BUCKETS.ingredients,
      path: data.path,
      token: data.token,
      publicUrl: publicStorageUrl(STORAGE_BUCKETS.ingredients, data.path),
    });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}
