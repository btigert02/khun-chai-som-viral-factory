"use client";

import { useRef, useState, type DragEvent } from "react";
import { toast } from "sonner";
import { AlertTriangle, FileVideo, Loader2, UploadCloud } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { MAX_MP4_BYTES } from "@/lib/constants";
import { uploadWithSignedToken } from "@/lib/supabase/browser";
import type { SomProduction } from "@/lib/types";
import { cn, errorMessage } from "@/lib/utils";

export const REELS_MIN_DURATION_SEC = 3;
export const REELS_MAX_DURATION_SEC = 90;

export interface VideoClientMeta {
  durationSec: number;
  width: number;
  height: number;
}

/** อ่านความละเอียดและความยาวจริงของไฟล์ MP4 บนเบราว์เซอร์ก่อนอัปโหลด */
function inspectVideoMetadata(file: File): Promise<VideoClientMeta> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;

    let settled = false;
    const cleanup = () => {
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(objectUrl);
    };

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error("อ่านข้อมูล Metadata ของไฟล์วิดีโอไม่สำเร็จ (ไฟล์อาจเสียหาย)"));
    }, 10_000);

    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      fn();
      cleanup();
    };

    video.onerror = () => {
      finish(() => reject(new Error("ไม่สามารถเปิดอ่านไฟล์วิดีโอนี้ได้ กรุณาตรวจสอบว่าเป็นไฟล์ .mp4 ที่สมบูรณ์")));
    };

    video.onloadedmetadata = () => {
      const finalize = () => {
        const width = video.videoWidth;
        const height = video.videoHeight;
        const durationSec = video.duration;
        finish(() => {
          if (!width || !height || !Number.isFinite(durationSec) || durationSec <= 0) {
            reject(new Error("ไม่พบข้อมูลขนาดหรือความยาวของวิดีโอในไฟล์นี้"));
            return;
          }
          resolve({ durationSec, width, height });
        });
      };

      if (video.duration === Infinity) {
        video.ondurationchange = () => {
          if (Number.isFinite(video.duration) && video.duration > 0) {
            finalize();
          }
        };
        video.currentTime = 1e101;
      } else {
        finalize();
      }
    };

    video.src = objectUrl;
  });
}

export function formatExactSeconds(sec: number): string {
  const rounded = Math.round(sec * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded} วินาที` : `${rounded.toFixed(1)} วินาที`;
}

export function Mp4Uploader({
  productionId,
  onUploaded,
}: {
  productionId: string;
  onUploaded: (production: SomProduction, meta: VideoClientMeta) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [inspecting, setInspecting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const busy = inspecting || uploading;

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setValidationError(null);

    if (file.type !== "video/mp4" && !file.name.toLowerCase().endsWith(".mp4")) {
      const msg = "รองรับเฉพาะไฟล์ .mp4 ที่เจนจาก Google Flow";
      setValidationError(msg);
      toast.error(msg);
      if (inputRef.current) inputRef.current.value = "";
      return;
    }
    if (file.size > MAX_MP4_BYTES) {
      const msg = "ไฟล์ใหญ่เกิน 50MB";
      setValidationError(msg);
      toast.error(msg);
      if (inputRef.current) inputRef.current.value = "";
      return;
    }

    const video = file.type === "video/mp4" ? file : new File([file], file.name, { type: "video/mp4" });

    // 1) ตรวจ Metadata ฝั่ง Client ก่อนอัปโหลด (แนวตั้ง + ความยาว 3-90 วินาที)
    setInspecting(true);
    let meta: VideoClientMeta;
    try {
      meta = await inspectVideoMetadata(video);
    } catch (e) {
      const msg = errorMessage(e);
      setValidationError(msg);
      toast.error(msg);
      setInspecting(false);
      if (inputRef.current) inputRef.current.value = "";
      return;
    }
    setInspecting(false);

    if (meta.height <= meta.width) {
      const msg = `ต้องเป็นคลิปแนวตั้ง (ความสูงมากกว่าความกว้าง) แต่ไฟล์นี้มีขนาด ${meta.width}×${meta.height} px`;
      setValidationError(msg);
      toast.error(msg);
      if (inputRef.current) inputRef.current.value = "";
      return;
    }

    if (meta.durationSec < REELS_MIN_DURATION_SEC || meta.durationSec > REELS_MAX_DURATION_SEC) {
      const msg = `ความยาวคลิปต้องอยู่ระหว่าง ${REELS_MIN_DURATION_SEC}–${REELS_MAX_DURATION_SEC} วินาทีตามข้อกำหนด Facebook Reels API (คลิปนี้ยาว ${formatExactSeconds(meta.durationSec)})`;
      setValidationError(msg);
      toast.error(msg);
      if (inputRef.current) inputRef.current.value = "";
      return;
    }

    // 2) ผ่านเกณฑ์ทั้งหมด -> อัปโหลดขึ้น Supabase Storage
    setUploading(true);
    const id = toast.loading(
      `ผ่านเกณฑ์ Reels (${meta.width}×${meta.height}, ${formatExactSeconds(meta.durationSec)}) กำลังอัปโหลดขึ้น Storage...`,
    );
    try {
      const signed = await apiFetch<{ bucket: string; path: string; token: string }>(
        `/api/productions/${productionId}/upload-mp4`,
        {
          method: "POST",
          body: JSON.stringify({ action: "sign", fileName: video.name, contentType: video.type, size: video.size }),
        },
      );
      await uploadWithSignedToken(signed.bucket, signed.path, signed.token, video);
      const { production } = await apiFetch<{ production: SomProduction }>(`/api/productions/${productionId}/upload-mp4`, {
        method: "POST",
        body: JSON.stringify({ action: "confirm", path: signed.path }),
      });
      toast.success(`อัปโหลดคลิปสำเร็จ (${formatExactSeconds(meta.durationSec)})! พร้อมส่งเข้าคิวโพสต์`, { id });
      onUploaded(production, meta);
    } catch (e) {
      toast.error(errorMessage(e), { id });
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  function onDrop(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setDragging(false);
    void handleFile(e.dataTransfer.files?.[0]);
  }

  return (
    <div className="grid gap-2">
      <label
        htmlFor={`mp4-${productionId}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-8 text-center transition-colors",
          dragging
            ? "border-primary bg-primary/10"
            : validationError
              ? "border-destructive/60 bg-destructive/5 hover:border-destructive"
              : "border-input hover:border-primary/60 hover:bg-muted/60",
          busy && "pointer-events-none opacity-70",
        )}
      >
        <div className="velvet-gradient grid size-12 place-items-center rounded-full text-white shadow-md">
          {busy ? (
            <Loader2 className="size-5 animate-spin" aria-hidden="true" />
          ) : dragging ? (
            <FileVideo className="size-5" aria-hidden="true" />
          ) : (
            <UploadCloud className="size-5" aria-hidden="true" />
          )}
        </div>
        <div>
          <p className="font-medium">
            {inspecting
              ? "กำลังตรวจสอบขนาดและความยาวของวิดีโอ..."
              : uploading
                ? "กำลังอัปโหลดคลิปขึ้น Supabase Storage..."
                : "ลากไฟล์ .mp4 จาก Google Flow มาวางที่นี่"}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            หรือคลิกเพื่อเลือกไฟล์ · แนวตั้ง (สูง &gt; กว้าง) · ความยาว {REELS_MIN_DURATION_SEC}–{REELS_MAX_DURATION_SEC} วินาที · สูงสุด 50MB
          </p>
        </div>
        <input
          ref={inputRef}
          id={`mp4-${productionId}`}
          type="file"
          accept="video/mp4,.mp4"
          className="sr-only"
          aria-invalid={validationError ? "true" : "false"}
          aria-describedby={validationError ? `mp4-error-${productionId}` : undefined}
          onChange={(e) => void handleFile(e.target.files?.[0])}
          disabled={busy}
        />
      </label>

      {validationError ? (
        <div
          id={`mp4-error-${productionId}`}
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs font-medium text-destructive"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{validationError}</span>
        </div>
      ) : null}
    </div>
  );
}
