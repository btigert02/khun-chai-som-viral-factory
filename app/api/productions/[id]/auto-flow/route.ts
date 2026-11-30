import { fail, ok, readJson, UUID_RE } from "@/lib/http";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import type { ProductionWithRelations } from "@/lib/types";
import { errorMessage } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function workerBaseUrl(): string {
  return (process.env.FLOW_WRAPPER_ENDPOINT || "http://127.0.0.1:4100").replace(/\/$/, "");
}

/**
 * POST /api/productions/[id]/auto-flow
 * ส่งงานให้ Local Chrome Flow Worker เริ่มสร้างคลิป 1080p ทันทีแบบ Non-blocking แล้วคืน job_id ให้หน้าเว็บเกาะติดสถานะสด
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!UUID_RE.test(id)) return fail("id ไม่ถูกต้อง");

    const body = await readJson<{ resolution?: "1080p" | "720p" }>(req);
    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("som_productions")
      .select("*, candidate:viral_candidates(*), ingredient:master_ingredients(*)")
      .eq("id", id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return fail("ไม่พบโปรดักชันนี้", 404);
    const production = data as ProductionWithRelations;

    const base = workerBaseUrl();
    let res: Response;
    try {
      res = await fetch(`${base}/generate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(process.env.FLOW_WRAPPER_API_KEY
            ? { Authorization: `Bearer ${process.env.FLOW_WRAPPER_API_KEY}` }
            : {}),
        },
        cache: "no-store",
        body: JSON.stringify({
          production_id: production.id,
          model: "omni-flash-1.2",
          mode: "ingredients",
          prompt: production.flow_video_prompt_15s,
          ingredient_image_url: production.ingredient?.image_url ?? null,
          duration_sec: 15,
          aspect_ratio: "9:16",
          resolution: body.resolution === "720p" ? "720p" : "1080p",
        }),
      });
    } catch {
      return fail(
        "ติดต่อ Local Flow Worker (พอร์ต 4100) ไม่ได้ กรุณาตรวจว่ารันคำสั่ง npm run flow-worker (หรือเปิด run-dev.bat) อยู่",
        503,
      );
    }

    const job = (await res.json().catch(() => ({}))) as { job_id?: string; error?: string };
    if (!res.ok || !job.job_id) {
      return fail(job.error || `Flow Worker ตอบกลับ HTTP ${res.status}`, 502);
    }

    await sb
      .from("som_productions")
      .update({ generation_mode: "WRAPPER_API", error_message: null })
      .eq("id", production.id);

    return ok({ job });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}
