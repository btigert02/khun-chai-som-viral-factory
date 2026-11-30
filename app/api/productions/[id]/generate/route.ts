import { fail, ok, UUID_RE } from "@/lib/http";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import type { ProductionWithRelations } from "@/lib/types";
import { errorMessage } from "@/lib/utils";
import { getVideoGenerator } from "@/lib/video-generator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** POST /api/productions/[id]/generate — เจนวิดีโอผ่าน Provider (Wrapper API = อัตโนมัติ / Assisted = คืนขั้นตอน) */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!UUID_RE.test(id)) return fail("id ไม่ถูกต้อง");
    const url = new URL(req.url);
    const modeParam = url.searchParams.get("mode");

    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("som_productions")
      .select("*, candidate:viral_candidates(*), ingredient:master_ingredients(*)")
      .eq("id", id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return fail("ไม่พบโปรดักชันนี้", 404);
    const production = data as ProductionWithRelations;

    const provider = getVideoGenerator(
      modeParam === "ASSISTED" || modeParam === "WRAPPER_API" ? modeParam : production.generation_mode,
    );
    if (!provider.isConfigured()) return fail(`${provider.label} ยังไม่ได้ตั้งค่า`);

    const result = await provider.generate({
      productionId: production.id,
      prompt: production.flow_video_prompt_15s,
      ingredientImageUrl: production.ingredient?.image_url ?? null,
      durationSec: 15,
      aspectRatio: "9:16",
    });

    if (result.kind === "COMPLETED") {
      const { data: updated, error: updateError } = await sb
        .from("som_productions")
        .update({ mp4_storage_url: result.mp4StorageUrl, status: "READY_TO_SCHEDULE", error_message: null })
        .eq("id", id)
        .select("*")
        .single();
      if (updateError) throw new Error(updateError.message);
      return ok({ result, production: updated });
    }
    return ok({ result });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}
