import { normalizeHashtags } from "@/lib/hashtags";
import { fail, ok, readJson, UUID_RE } from "@/lib/http";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { errorMessage } from "@/lib/utils";

export const dynamic = "force-dynamic";

const TEXT_FIELDS = [
  "title_th",
  "viral_formula_notes",
  "flow_ingredient_prompt",
  "flow_video_prompt_15s",
  "fb_caption_th",
  "fb_hashtags",
] as const;
const REQUIRED_FIELDS = new Set(["title_th", "flow_video_prompt_15s", "fb_caption_th", "fb_hashtags"]);

/** PATCH /api/productions/[id] — บันทึกการแก้ไขพรอมต์ / แคปชัน / ลุค Ingredient */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!UUID_RE.test(id)) return fail("id ไม่ถูกต้อง");
    const body = await readJson<Record<string, unknown>>(req);

    const update: Record<string, string | null> = {};
    for (const field of TEXT_FIELDS) {
      if (field in body) {
        const value = typeof body[field] === "string" ? (body[field] as string).trim() : "";
        if (REQUIRED_FIELDS.has(field) && !value) return fail(`ช่อง ${field} ห้ามว่าง`);
        update[field] = field === "fb_hashtags" ? normalizeHashtags(value) : value || null;
      }
    }
    if ("ingredient_id" in body) {
      const ingredientId = body.ingredient_id;
      if (ingredientId !== null && (typeof ingredientId !== "string" || !UUID_RE.test(ingredientId))) {
        return fail("ingredient_id ไม่ถูกต้อง");
      }
      update.ingredient_id = (ingredientId as string | null) ?? null;
    }
    if (!Object.keys(update).length) return fail("ไม่มีข้อมูลที่ต้องอัปเดต");

    const { data, error } = await getSupabaseAdmin()
      .from("som_productions")
      .update(update)
      .eq("id", id)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return ok({ production: data });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}

/** DELETE /api/productions/[id] — ลบโปรเจกต์ (คิวที่ผูกอยู่จะถูกลบตาม ON DELETE CASCADE) */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!UUID_RE.test(id)) return fail("id ไม่ถูกต้อง");
    const sb = getSupabaseAdmin();
    const { data: slot } = await sb.from("publish_slots").select("publish_status").eq("production_id", id).maybeSingle();
    if (slot?.publish_status === "UPLOADING") return fail("คลิปนี้กำลังอัปโหลดขึ้น Facebook อยู่ ลองใหม่ภายหลัง", 409);
    const { error } = await sb.from("som_productions").delete().eq("id", id);
    if (error) throw new Error(error.message);
    return ok({ deleted: true });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}
