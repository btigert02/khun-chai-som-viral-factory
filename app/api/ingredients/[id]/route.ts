import { STORAGE_BUCKETS } from "@/lib/constants";
import { fail, ok, readJson, UUID_RE } from "@/lib/http";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import type { MasterIngredient } from "@/lib/types";
import { errorMessage } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** PATCH /api/ingredients/[id] — ตั้งเป็นลุคหลัก / แก้ชื่อ / แก้พรอมต์ */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!UUID_RE.test(id)) return fail("id ไม่ถูกต้อง");
    const body = await readJson<{ name?: string; base_character_desc?: string; source_prompt?: string; is_default?: boolean }>(req);
    const sb = getSupabaseAdmin();
    const update: Record<string, unknown> = {};

    if (typeof body.name === "string") {
      if (!body.name.trim()) return fail("ชื่อลุคห้ามว่าง");
      update.name = body.name.trim();
    }
    if (typeof body.base_character_desc === "string" && body.base_character_desc.trim()) {
      update.base_character_desc = body.base_character_desc.trim();
    }
    if (typeof body.source_prompt === "string") update.source_prompt = body.source_prompt.trim() || null;
    if (body.is_default === true) {
      await sb.from("master_ingredients").update({ is_default: false }).neq("id", id);
      update.is_default = true;
    }
    if (!Object.keys(update).length) return fail("ไม่มีข้อมูลที่ต้องอัปเดต");

    const { data, error } = await sb.from("master_ingredients").update(update).eq("id", id).select("*").single();
    if (error) throw new Error(error.message);
    return ok({ ingredient: data });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}

/** DELETE /api/ingredients/[id] — ลบลุค + ลบรูปใน Storage */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!UUID_RE.test(id)) return fail("id ไม่ถูกต้อง");
    const sb = getSupabaseAdmin();
    const { data, error } = await sb.from("master_ingredients").select("*").eq("id", id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return fail("ไม่พบลุคนี้", 404);
    const ingredient = data as MasterIngredient;

    const { error: deleteError } = await sb.from("master_ingredients").delete().eq("id", id);
    if (deleteError) throw new Error(deleteError.message);

    const marker = `/object/public/${STORAGE_BUCKETS.ingredients}/`;
    const idx = ingredient.image_url.indexOf(marker);
    if (idx >= 0) {
      const path = decodeURIComponent(ingredient.image_url.slice(idx + marker.length));
      await sb.storage.from(STORAGE_BUCKETS.ingredients).remove([path]);
    }

    // ถ้าลบลุคหลัก ให้ตั้งลุคล่าสุดเป็นลุคหลักแทน
    if (ingredient.is_default) {
      const { data: next } = await sb
        .from("master_ingredients")
        .select("id")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (next) await sb.from("master_ingredients").update({ is_default: true }).eq("id", next.id);
    }
    return ok({ deleted: true });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}
