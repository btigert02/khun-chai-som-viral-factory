import { fetchSingleReelFromApify, parseInstagramReelUrl } from "@/lib/apify";
import { getIngredient } from "@/lib/config";
import { adaptViralReel } from "@/lib/gemini";
import { fail, ok, readJson, UUID_RE } from "@/lib/http";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import type { GenerationMode, SomProduction, ViralCandidate } from "@/lib/types";
import { getCurrentEffectiveSettings, recordResourceOwner } from "@/lib/user-settings";
import { errorMessage } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * POST /api/quick-reel
 * ทางด่วน 1 คลิป: รับลิงก์ Instagram Reel -> ดึงข้อมูลผ่าน Apify -> ส่งต่อให้ Gemini 2.5 Flash
 * แปลงเป็นพรอมต์คุณชายส้ม 15 วินาทีทันทีโดยไม่ต้องสแกนทั้งเพจ
 */
export async function POST(req: Request) {
  try {
    const { reel_url, ingredient_id } = await readJson<{
      reel_url?: string;
      ingredient_id?: string | null;
    }>(req);

    const parsed = typeof reel_url === "string" ? parseInstagramReelUrl(reel_url) : null;
    if (!parsed) {
      return fail(
        "รูปแบบลิงก์ไม่ถูกต้อง กรุณาวางลิงก์ Instagram Reel เช่น https://www.instagram.com/reel/ABC123xyz/",
        400,
      );
    }
    if (ingredient_id && !UUID_RE.test(ingredient_id)) {
      return fail("ingredient_id ไม่ถูกต้อง", 400);
    }

    const eff = await getCurrentEffectiveSettings();
    const sb = getSupabaseAdmin();
    const scraped = await fetchSingleReelFromApify(parsed.canonicalUrl);

    const { data: candidateData, error: upsertError } = await sb
      .from("viral_candidates")
      .upsert(scraped, { onConflict: "ig_shortcode" })
      .select("*")
      .single();
    if (upsertError) throw new Error(upsertError.message);
    const candidate = candidateData as ViralCandidate;
    await recordResourceOwner("candidates", candidate.id, eff.email);

    const ingredient = await getIngredient(ingredient_id);
    const script = await adaptViralReel(candidate, ingredient);

    const generationMode: GenerationMode =
      process.env.FLOW_GENERATION_MODE === "ASSISTED" ? "ASSISTED" : "WRAPPER_API";

    const { data: production, error: insertError } = await sb
      .from("som_productions")
      .insert({
        candidate_id: candidate.id,
        ingredient_id: ingredient?.id ?? null,
        title_th: script.title_th,
        viral_formula_notes: script.viral_formula_notes,
        flow_ingredient_prompt: script.flow_ingredient_prompt,
        flow_video_prompt_15s: script.flow_video_prompt_15s,
        fb_caption_th: script.fb_caption_th,
        fb_hashtags: script.fb_hashtags,
        generation_mode: generationMode,
        status: "AWAITING_VIDEO",
      })
      .select("*")
      .single();
    if (insertError) throw new Error(insertError.message);
    await recordResourceOwner("productions", (production as SomProduction).id, eff.email);

    await sb.from("viral_candidates").update({ status: "ADAPTED" }).eq("id", candidate.id);

    return ok({
      candidate,
      production: production as SomProduction,
      analysis_source: script.analysis_source,
      sanitized_terms: script.sanitized_terms,
    });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}
