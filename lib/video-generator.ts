import "server-only";
import { FLOW_WEB_URL, STORAGE_BUCKETS } from "./constants";
import { getSupabaseAdmin, publicStorageUrl } from "./supabase/server";
import type { GenerationMode } from "./types";

export interface VideoGenerationInput {
  productionId: string;
  prompt: string;
  ingredientImageUrl: string | null;
  durationSec: 15;
  aspectRatio: "9:16";
}

export type VideoGenerationResult =
  | {
      kind: "MANUAL_REQUIRED";
      flowUrl: string;
      prompt: string;
      ingredientImageUrl: string | null;
      steps: string[];
    }
  | { kind: "COMPLETED"; mp4StorageUrl: string };

export interface VideoGeneratorProvider {
  readonly mode: GenerationMode;
  readonly label: string;
  /** true = เจนเบื้องหลังได้เองโดยไม่ต้องมีคนกด */
  readonly isAutomatic: boolean;
  isConfigured(): boolean;
  generate(input: VideoGenerationInput): Promise<VideoGenerationResult>;
}

/** อัปโหลดไฟล์ MP4 ที่เจนเสร็จขึ้นถัง rendered-reels แล้วคืน public URL */
export async function storeRenderedReel(
  productionId: string,
  data: ArrayBuffer | Blob,
  contentType = "video/mp4",
): Promise<string> {
  const path = `${productionId}/${Date.now()}.mp4`;
  const { error } = await getSupabaseAdmin()
    .storage.from(STORAGE_BUCKETS.reels)
    .upload(path, data, { contentType, upsert: true });
  if (error) throw new Error(`อัปโหลด MP4 ขึ้น Storage ไม่สำเร็จ: ${error.message}`);
  return publicStorageUrl(STORAGE_BUCKETS.reels, path);
}

/**
 * โหมดเริ่มต้น: Assisted Queue
 * ผู้ใช้คัดลอกพรอมต์ + โหลดรูป Ingredient ไปเจนใน Google Flow เอง แล้วลาก MP4 กลับมาอัปโหลด
 */
export class AssistedFlowProvider implements VideoGeneratorProvider {
  readonly mode = "ASSISTED" as const;
  readonly label = "Assisted Queue (คัดลอกพรอมต์ไปเจนใน Google Flow)";
  readonly isAutomatic = false;

  isConfigured(): boolean {
    return true;
  }

  async generate(input: VideoGenerationInput): Promise<VideoGenerationResult> {
    return {
      kind: "MANUAL_REQUIRED",
      flowUrl: FLOW_WEB_URL,
      prompt: input.prompt,
      ingredientImageUrl: input.ingredientImageUrl,
      steps: [
        "ดาวน์โหลดรูป Master Ingredient คุณชายส้ม",
        "เปิด Google Flow เลือกโมเดล Omni Flash 1.2 โหมด Ingredients แนวตั้ง 9:16 ความยาว 15 วินาที",
        "อัปโหลดรูป Ingredient แล้ววาง Video Prompt (15s) ที่คัดลอกไว้ กดเจน",
        "ดาวน์โหลดไฟล์ .mp4 แล้วลากกลับมาวางในโซนอัปโหลดของ Studio",
      ],
    };
  }
}

interface WrapperResponse {
  video_url?: string;
  job_id?: string;
  status?: string;
  error?: string;
}

/**
 * โหมดทางเลือก: เชื่อม Flow API Wrapper ภายนอก (REST)
 * สัญญา API ที่คาดหวัง:
 *   POST {FLOW_WRAPPER_ENDPOINT}         -> { video_url } หรือ { job_id }
 *   GET  {FLOW_WRAPPER_ENDPOINT}/jobs/:id -> { status: "PROCESSING" | "COMPLETED" | "FAILED", video_url?, error? }
 */
export class WrapperApiFlowProvider implements VideoGeneratorProvider {
  readonly mode = "WRAPPER_API" as const;
  readonly label = "Flow API Wrapper (เจนเบื้องหลังอัตโนมัติ)";
  readonly isAutomatic = true;

  constructor(
    private readonly endpoint = process.env.FLOW_WRAPPER_ENDPOINT ?? "",
    private readonly apiKey = process.env.FLOW_WRAPPER_API_KEY ?? "",
    private readonly timeoutMs = 240_000,
  ) {}

  isConfigured(): boolean {
    return Boolean(this.endpoint);
  }

  private headers(): HeadersInit {
    return {
      "Content-Type": "application/json",
      ...(this.apiKey ? { Authorization: `Bearer ${this.apiKey}` } : {}),
    };
  }

  async generate(input: VideoGenerationInput): Promise<VideoGenerationResult> {
    if (!this.isConfigured()) throw new Error("ยังไม่ได้ตั้งค่า FLOW_WRAPPER_ENDPOINT");
    const base = this.endpoint.replace(/\/$/, "");

    const res = await fetch(base, {
      method: "POST",
      headers: this.headers(),
      cache: "no-store",
      body: JSON.stringify({
        model: "omni-flash-1.2",
        mode: "ingredients",
        prompt: input.prompt,
        ingredient_image_url: input.ingredientImageUrl,
        duration_sec: input.durationSec,
        aspect_ratio: input.aspectRatio,
      }),
    });
    let body = (await res.json().catch(() => ({}))) as WrapperResponse;
    if (!res.ok) throw new Error(`Flow Wrapper ตอบกลับ ${res.status}: ${body.error ?? "unknown error"}`);

    const startedAt = Date.now();
    while (!body.video_url) {
      if (!body.job_id) throw new Error("Flow Wrapper ไม่ได้ส่ง video_url หรือ job_id กลับมา");
      if (body.status === "FAILED") throw new Error(`Flow Wrapper เจนไม่สำเร็จ: ${body.error ?? "-"}`);
      if (Date.now() - startedAt > this.timeoutMs) throw new Error("Flow Wrapper ใช้เวลานานเกินกำหนด");
      await new Promise((r) => setTimeout(r, 5000));
      const poll = await fetch(`${base}/jobs/${encodeURIComponent(body.job_id)}`, {
        headers: this.headers(),
        cache: "no-store",
      });
      body = { job_id: body.job_id, ...((await poll.json().catch(() => ({}))) as WrapperResponse) };
    }

    const videoRes = await fetch(body.video_url, { cache: "no-store" });
    if (!videoRes.ok) throw new Error(`ดาวน์โหลดวิดีโอจาก Wrapper ไม่สำเร็จ (HTTP ${videoRes.status})`);
    const mp4StorageUrl = await storeRenderedReel(input.productionId, await videoRes.arrayBuffer());
    return { kind: "COMPLETED", mp4StorageUrl };
  }
}

export function getVideoGenerator(mode?: GenerationMode): VideoGeneratorProvider {
  const selected = mode ?? (process.env.FLOW_GENERATION_MODE === "WRAPPER_API" ? "WRAPPER_API" : "ASSISTED");
  return selected === "WRAPPER_API" ? new WrapperApiFlowProvider() : new AssistedFlowProvider();
}

export function isWrapperEnabled(): boolean {
  return process.env.FLOW_GENERATION_MODE === "WRAPPER_API" && Boolean(process.env.FLOW_WRAPPER_ENDPOINT);
}
