import { fetchSingleReelFromApify } from "@/lib/apify";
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

async function isMediaUrlAlive(url: string | null | undefined): Promise<boolean> {
  if (!url) return false;
  try {
    const res = await fetch(url, {
      method: "HEAD",
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36",
      },
    });
    return res.ok || res.status === 405;
  } catch {
    return false;
  }
}

/** POST /api/adapt-script — Gemini ดูคลิปต้นฉบับ แล้วแปลงเป็นบทคุณชายส้ม 15 วินาที (ต่ออายุลิงก์ IG ที่หมดอายุอัตโนมัติ) */
export async function POST(req: Request) {
  try {
    const { candidate_id, ingredient_id } = await readJson<{ candidate_id?: string; ingredient_id?: string | null }>(req);
    if (!candidate_id || !UUID_RE.test(candidate_id)) return fail("ต้องระบุ candidate_id ให้ถูกต้อง");
    if (ingredient_id && !UUID_RE.test(ingredient_id)) return fail("ingredient_id ไม่ถูกต้อง");

    const sb = getSupabaseAdmin();
    const { data: candidateData, error: candidateError } = await sb
      .from("viral_candidates")
      .select("*")
      .eq("id", candidate_id)
      .maybeSingle();
    if (candidateError) throw new Error(candidateError.message);
    if (!candidateData) return fail("ไม่พบคลิปไวรัลนี้", 404);
    let candidate = candidateData as ViralCandidate;

    // หากลิงก์วิดีโอ CDN ของ Instagram หมดอายุแล้ว (HTTP 403) ให้ดึงลิงก์สดใหม่ผ่าน Apify อัตโนมัติเพื่อให้ Gemini ดูวิดีโอจริงได้เสมอ
    if (candidate.reel_url && !(await isMediaUrlAlive(candidate.video_url))) {
      try {
        const refreshed = await fetchSingleReelFromApify(candidate.reel_url);
        const { data: updatedCand } = await sb
          .from("viral_candidates")
          .update({
            video_url: refreshed.video_url,
            thumbnail_url: refreshed.thumbnail_url,
            views_count: refreshed.views_count,
            likes_count: refreshed.likes_count,
            comments_count: refreshed.comments_count,
            viral_score: refreshed.viral_score,
          })
          .eq("id", candidate.id)
          .select("*")
          .maybeSingle();
        if (updatedCand) {
          candidate = updatedCand as ViralCandidate;
        }
      } catch (refreshErr) {
        console.warn("[adapt-script] auto-refresh expired IG reel skipped:", refreshErr);
      }
    }

    const eff = await getCurrentEffectiveSettings();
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
      production: production as SomProduction,
      analysis_source: script.analysis_source,
      sanitized_terms: script.sanitized_terms,
    });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}
