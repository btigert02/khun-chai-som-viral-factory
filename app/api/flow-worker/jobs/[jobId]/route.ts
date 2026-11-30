import { fail, ok, UUID_RE } from "@/lib/http";
import { assignNextAvailableSlot } from "@/lib/scheduler";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import type { PublishSlot, SomProduction } from "@/lib/types";
import { errorMessage } from "@/lib/utils";
import { storeRenderedReel } from "@/lib/video-generator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

interface WorkerJobPayload {
  job_id: string;
  production_id: string;
  status: "QUEUED" | "PROCESSING" | "USER_ACTION_REQUIRED" | "COMPLETED" | "FAILED";
  step: string;
  step_label: string;
  progress: number;
  video_url?: string;
  error?: string;
  logs?: string[];
}

interface FinalizedCache {
  mp4StorageUrl: string;
  production: SomProduction;
  slot: PublishSlot | null;
}

// ป้องกันการอัปโหลดซ้ำเมื่อหน้าเว็บ Poll ซ้อนกัน
const finalizedJobs = new Map<string, Promise<FinalizedCache>>();

function workerBaseUrl(): string {
  return (process.env.FLOW_WRAPPER_ENDPOINT || "http://127.0.0.1:4100").replace(/\/$/, "");
}

async function finalizeCompletedJob(
  job: WorkerJobPayload,
  productionId: string,
  autoSchedule: boolean,
): Promise<FinalizedCache> {
  const sb = getSupabaseAdmin();
  if (!job.video_url) throw new Error("Flow Worker ไม่ได้ส่ง video_url กลับมา");

  const videoRes = await fetch(job.video_url, { cache: "no-store" });
  if (!videoRes.ok) {
    throw new Error(`ดึงไฟล์ MP4 1080p จาก Flow Worker ไม่สำเร็จ (HTTP ${videoRes.status})`);
  }
  const mp4StorageUrl = await storeRenderedReel(productionId, await videoRes.arrayBuffer());

  const { data: updatedProd, error: prodErr } = await sb
    .from("som_productions")
    .update({
      mp4_storage_url: mp4StorageUrl,
      status: "READY_TO_SCHEDULE",
      error_message: null,
    })
    .eq("id", productionId)
    .select("*")
    .single();
  if (prodErr) throw new Error(prodErr.message);

  let slot: PublishSlot | null = null;
  if (autoSchedule) {
    slot = await assignNextAvailableSlot(productionId);
  }

  const { data: latestProd } = await sb
    .from("som_productions")
    .select("*")
    .eq("id", productionId)
    .maybeSingle();

  return {
    mp4StorageUrl,
    production: (latestProd as SomProduction | null) ?? (updatedProd as SomProduction),
    slot,
  };
}

/**
 * GET /api/flow-worker/jobs/[jobId]?production_id=...&auto_schedule=1
 * อ่านความคืบหน้าสดจาก Local Flow Worker และเมื่อเจน 1080p เสร็จจะอัปโหลดเข้า Supabase + ส่งตั้งเวลาบนเพจ Facebook อัตโนมัติ
 */
export async function GET(req: Request, { params }: { params: Promise<{ jobId: string }> }) {
  try {
    const { jobId } = await params;
    const url = new URL(req.url);
    const productionId = url.searchParams.get("production_id") ?? "";
    const autoSchedule = url.searchParams.get("auto_schedule") !== "0";

    if (!productionId || !UUID_RE.test(productionId)) {
      return fail("ต้องระบุ production_id ให้ถูกต้อง");
    }

    const base = workerBaseUrl();
    const res = await fetch(`${base}/jobs/${encodeURIComponent(jobId)}`, { cache: "no-store" });
    if (!res.ok) {
      return fail(`ไม่พบสถานะงาน ${jobId} บน Flow Worker (HTTP ${res.status})`, res.status);
    }
    const job = (await res.json()) as WorkerJobPayload;

    if (job.status === "FAILED") {
      if (job.error) {
        await getSupabaseAdmin()
          .from("som_productions")
          .update({ error_message: job.error })
          .eq("id", productionId);
      }
      return ok({ job, finalized: null });
    }

    if (job.status === "COMPLETED") {
      let pending = finalizedJobs.get(jobId);
      if (!pending) {
        pending = finalizeCompletedJob(job, productionId, autoSchedule).catch((err) => {
          finalizedJobs.delete(jobId);
          throw err;
        });
        finalizedJobs.set(jobId, pending);
      }
      const finalized = await pending;
      return ok({
        job: {
          ...job,
          progress: 100,
          step: "PIPELINE_DONE",
          step_label: finalized.slot?.fb_reel_id
            ? "สำเร็จครบวงจร! อัปโหลด 1080p และส่งไปตั้งเวลารอไว้บนเพจ Facebook เรียบร้อย (ปิดคอมได้เลย)"
            : "อัปโหลดคลิป 1080p เข้าสตูดิโอสำเร็จ!",
        },
        finalized,
      });
    }

    return ok({ job, finalized: null });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}
