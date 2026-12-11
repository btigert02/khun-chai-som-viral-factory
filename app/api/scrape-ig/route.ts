import { fetchViralReels, mapReelToCandidate, type CandidateInsert } from "@/lib/apify";
import { getScheduleConfig } from "@/lib/config";
import { fail, ok, readJson } from "@/lib/http";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { getCurrentEffectiveSettings, recordResourceOwner } from "@/lib/user-settings";
import { errorMessage } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** POST /api/scrape-ig — กวาด Reels ไวรัลรอบ 7 วันจาก Instagram ผ่าน Apify */
export async function POST(req: Request) {
  try {
    const body = await readJson<{ sources?: unknown }>(req);
    const fromBody = Array.isArray(body.sources)
      ? body.sources.filter((s): s is string => typeof s === "string" && s.trim().length > 0)
      : [];
    const sources = fromBody.length ? fromBody : (await getScheduleConfig()).target_ig_sources;

    const items = await fetchViralReels(sources);
    const byShortcode = new Map<string, CandidateInsert>();
    for (const item of items) {
      const row = mapReelToCandidate(item);
      if (row) byShortcode.set(row.ig_shortcode, row);
    }
    const rows = Array.from(byShortcode.values());

    if (rows.length) {
      const eff = await getCurrentEffectiveSettings();
      // ไม่ส่งคอลัมน์ status -> แถวใหม่ได้ 'NEW' / แถวเดิมคงสถานะเดิม (ADAPTED/SKIPPED) แต่อัปเดตยอดวิวล่าสุด
      const { data: savedRows, error } = await getSupabaseAdmin()
        .from("viral_candidates")
        .upsert(rows, { onConflict: "ig_shortcode" })
        .select("id");
      if (error) throw new Error(error.message);
      if (savedRows?.length) {
        await recordResourceOwner(
          "candidates",
          savedRows.map((r) => String((r as { id: string }).id)),
          eff.email,
        );
      }
    }

    return ok({
      scanned: items.length,
      saved: rows.length,
      sources,
      top: rows.sort((a, b) => Number(b.viral_score) - Number(a.viral_score)).slice(0, 5),
    });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}
