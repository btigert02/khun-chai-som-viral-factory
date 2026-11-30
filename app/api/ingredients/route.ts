import { BASE_CHARACTER_DESC } from "@/lib/constants";
import { fail, ok, readJson } from "@/lib/http";
import { listIngredients } from "@/lib/queries";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { errorMessage } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return ok({ ingredients: await listIngredients() });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}

/** POST /api/ingredients — บันทึก Master Ingredient หลังอัปโหลดรูปขึ้น Storage แล้ว */
export async function POST(req: Request) {
  try {
    const body = await readJson<{
      name?: string;
      image_url?: string;
      base_character_desc?: string;
      source_prompt?: string;
      is_default?: boolean;
    }>(req);
    const name = body.name?.trim();
    const imageUrl = body.image_url?.trim();
    if (!name) return fail("กรุณาตั้งชื่อลุค");
    if (!imageUrl || !/^https?:\/\//.test(imageUrl)) return fail("image_url ไม่ถูกต้อง");

    const sb = getSupabaseAdmin();
    const { count } = await sb.from("master_ingredients").select("id", { count: "exact", head: true });
    const makeDefault = Boolean(body.is_default) || !count;
    if (makeDefault) {
      await sb.from("master_ingredients").update({ is_default: false }).eq("is_default", true);
    }

    const { data, error } = await sb
      .from("master_ingredients")
      .insert({
        name,
        image_url: imageUrl,
        base_character_desc: body.base_character_desc?.trim() || BASE_CHARACTER_DESC,
        source_prompt: body.source_prompt?.trim() || null,
        is_default: makeDefault,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return ok({ ingredient: data }, 201);
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}
