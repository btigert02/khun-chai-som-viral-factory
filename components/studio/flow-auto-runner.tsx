"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Link2,
  Loader2,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { apiFetch } from "@/lib/api-client";
import { formatThaiDateTime } from "@/lib/time";
import type { PublishSlot, SomProduction } from "@/lib/types";
import { cn, errorMessage } from "@/lib/utils";

interface WorkerStatus {
  workerOnline: boolean;
  chromeConnected: boolean;
  googleLoggedIn?: boolean;
  needsLogin?: boolean;
  currentUrl?: string | null;
  hasPortFile?: boolean;
  cdpEndpoint?: string | null;
  chromeError?: string | null;
  activeJobId?: string | null;
  queueLength?: number;
  error?: string;
}

interface LiveJob {
  job_id: string;
  status: "QUEUED" | "PROCESSING" | "USER_ACTION_REQUIRED" | "COMPLETED" | "FAILED";
  step: string;
  step_label: string;
  progress: number;
  error?: string;
  logs?: string[];
}

const STAGES = [
  { label: "เชื่อม Chrome", minProgress: 10 },
  { label: "ตั้งค่า & รูปต้นแบบ", minProgress: 30 },
  { label: "เรนเดอร์ 15s", minProgress: 60 },
  { label: "Upscale 1080p", minProgress: 85 },
  { label: "ตั้งเวลาบน FB", minProgress: 100 },
] as const;

export function FlowAutoRunner({
  productionId,
  timezone,
  autoStart = false,
  alreadyScheduled = false,
  onBeforeStart,
  onCompleted,
}: {
  productionId: string;
  timezone: string;
  autoStart?: boolean;
  alreadyScheduled?: boolean;
  onBeforeStart?: () => Promise<boolean>;
  onCompleted: (payload: { production: SomProduction; slot: PublishSlot | null }) => void;
}) {
  const labelId = useId();
  const [workerStatus, setWorkerStatus] = useState<WorkerStatus | null>(null);
  const [checkingWorker, setCheckingWorker] = useState(false);
  const [connectingChrome, setConnectingChrome] = useState(false);
  const [autoSchedule, setAutoSchedule] = useState(!alreadyScheduled);
  const [job, setJob] = useState<LiveJob | null>(null);
  const [starting, setStarting] = useState(false);
  const [doneBanner, setDoneBanner] = useState<string | null>(null);
  const autoStartedRef = useRef(false);

  const checkWorker = useCallback(async () => {
    setCheckingWorker(true);
    try {
      const s = await apiFetch<WorkerStatus>("/api/flow-worker/status");
      setWorkerStatus(s);
    } catch {
      setWorkerStatus({ workerOnline: false, chromeConnected: false });
    } finally {
      setCheckingWorker(false);
    }
  }, []);

  useEffect(() => {
    void checkWorker();
  }, [checkWorker]);

  async function connectCurrentChrome() {
    setConnectingChrome(true);
    const id = toast.loading(
      "กรุณากดปุ่ม Allow (อนุญาต) บนกล่องแจ้งเตือนเล็กๆ ที่เด้งขึ้นในหน้าต่าง Chrome นี้ 1 ครั้ง...",
    );
    try {
      await apiFetch("/api/flow-worker/connect", {
        method: "POST",
        body: JSON.stringify({ openFlowTab: false }),
      });
      toast.success("เชื่อมต่อกับ Chrome ที่คุณล็อกอินอยู่สำเร็จแล้ว! กดสร้างคลิป 1080p ได้เลย", { id });
      await checkWorker();
    } catch (e) {
      toast.error(errorMessage(e), { id });
      await checkWorker();
    } finally {
      setConnectingChrome(false);
    }
  }

  const startPipeline = useCallback(async () => {
    if (starting) return;
    setDoneBanner(null);
    if (onBeforeStart) {
      const ok = await onBeforeStart();
      if (!ok) return;
    }
    setStarting(true);
    try {
      const { job: created } = await apiFetch<{ job: LiveJob }>(`/api/productions/${productionId}/auto-flow`, {
        method: "POST",
        body: JSON.stringify({ resolution: "1080p" }),
      });
      setJob(created);
      toast.info(
        workerStatus?.chromeConnected
          ? "เริ่มเปิดแท็บ Google Flow สร้างคลิป 1080p อัตโนมัติแล้ว!"
          : "เริ่มสายพานแล้ว! กรุณากดปุ่ม Allow บนกล่องเล็กๆ ที่เด้งขึ้นในหน้าต่าง Chrome นี้ 1 ครั้ง",
      );
    } catch (e) {
      toast.error(errorMessage(e));
      setStarting(false);
    }
  }, [onBeforeStart, productionId, starting, workerStatus?.chromeConnected]);

  useEffect(() => {
    if (autoStart && !autoStartedRef.current && !alreadyScheduled) {
      autoStartedRef.current = true;
      if (typeof window !== "undefined" && window.location.search.includes("autorun=")) {
        window.history.replaceState(null, "", window.location.pathname);
      }
      void startPipeline();
    }
  }, [alreadyScheduled, autoStart, startPipeline]);

  useEffect(() => {
    if (!job || job.status === "FAILED" || job.step === "PIPELINE_DONE") return;

    let cancelled = false;
    const timer = window.setInterval(async () => {
      try {
        const res = await apiFetch<{
          job: LiveJob;
          finalized: { mp4StorageUrl: string; production: SomProduction; slot: PublishSlot | null } | null;
        }>(
          `/api/flow-worker/jobs/${encodeURIComponent(job.job_id)}?production_id=${encodeURIComponent(productionId)}&auto_schedule=${autoSchedule ? "1" : "0"}`,
        );
        if (cancelled) return;
        setJob(res.job);

        if (res.job.progress >= 16 && !workerStatus?.chromeConnected) {
          void checkWorker();
        }

        if (res.job.status === "FAILED") {
          setStarting(false);
          toast.error(res.job.error || "การสร้างคลิปอัตโนมัติไม่สำเร็จ");
        } else if (res.finalized) {
          setStarting(false);
          const msg = res.finalized.slot?.fb_reel_id
            ? `สร้างคลิป 1080p และส่งไปตั้งเวลาบนเพจ Facebook รอบ ${formatThaiDateTime(res.finalized.slot.scheduled_at_utc, timezone)} สำเร็จ! (ปิดคอมได้เลย 100%)`
            : "สร้างและอัปโหลดคลิป 1080p เข้าสตูดิโอสำเร็จ!";
          setDoneBanner(msg);
          toast.success(msg);
          onCompleted({ production: res.finalized.production, slot: res.finalized.slot });
        }
      } catch (err) {
        if (!cancelled) {
          setStarting(false);
          setJob((prev) => (prev ? { ...prev, status: "FAILED", error: errorMessage(err) } : null));
          toast.error(errorMessage(err));
        }
      }
    }, 2500);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [autoSchedule, checkWorker, job, onCompleted, productionId, timezone, workerStatus?.chromeConnected]);

  const isRunning =
    starting || (job !== null && job.status !== "FAILED" && job.step !== "PIPELINE_DONE");

  return (
    <Card className="border-primary/50 shadow-md">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <CardTitle className="flex flex-wrap items-center gap-2">
            <Bot className="size-5 text-primary" aria-hidden="true" />
            ระบบผลิตอัตโนมัติ One-Click Full Auto (Google Flow 1080p)
          </CardTitle>
          <CardDescription>
            ใช้ Google Chrome ที่คุณเปิดและล็อกอิน Google Flow อยู่แล้วตอนนี้ เปิดแท็บใหม่ไปใส่รูปต้นแบบคุณชายส้ม + วางพรอมต์ + กดโหลด Upscaled (1080p) + ส่งฝากตั้งเวลาบนเพจ Facebook อัตโนมัติ
          </CardDescription>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {workerStatus?.workerOnline && workerStatus.chromeConnected ? (
            <Badge variant="success">เชื่อมต่อ Chrome ของคุณแล้ว ✓</Badge>
          ) : workerStatus?.workerOnline && workerStatus.hasPortFile ? (
            <Badge variant="warning">พร้อมเชื่อม Chrome (กด Allow 1 ครั้ง)</Badge>
          ) : workerStatus?.workerOnline ? (
            <Badge variant="warning">รอเปิด Remote Debugging</Badge>
          ) : (
            <Badge variant="destructive">Worker ออฟไลน์</Badge>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="เช็กสถานะ Worker และ Chrome ใหม่"
            onClick={checkWorker}
            disabled={checkingWorker}
          >
            <RefreshCw className={cn("size-4", checkingWorker && "animate-spin")} aria-hidden="true" />
          </Button>
        </div>
      </CardHeader>

      <CardContent className="grid gap-4">
        {workerStatus && (!workerStatus.workerOnline || !workerStatus.chromeConnected) ? (
          <div className="flex flex-col gap-3 rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs leading-relaxed sm:flex-row sm:items-center sm:justify-between">
            <div>
              {!workerStatus.workerOnline ? (
                <p>
                  <strong>ยังไม่ได้เปิด Local Flow Worker:</strong> รันคำสั่ง{" "}
                  <code className="rounded bg-muted px-1.5 py-0.5">npm run flow-worker</code> ใน Terminal (หรือเปิดไฟล์{" "}
                  <code>run-dev.bat</code>)
                </p>
              ) : workerStatus.hasPortFile ? (
                <p>
                  <strong>เชื่อมต่อกับ Chrome ที่คุณล็อกอินไว้แล้ว:</strong> กดปุ่มทางขวา (หรือกดปุ่ม One-Click ด้านล่างได้เลย) แล้วคลิกปุ่ม{" "}
                  <strong>Allow</strong> บนป๊อปอัปเล็กๆ ที่เด้งขึ้นในหน้าต่าง Chrome นี้แค่ <strong>1 ครั้ง</strong> ระบบจะใช้บัญชี Google ที่คุณล็อกอินอยู่สร้างคลิปในแท็บใหม่ทันทีโดยไม่ต้องล็อกอินซ้ำ!
                </p>
              ) : (
                <p>
                  <strong>วิธีเปิดเชื่อมต่อ Chrome:</strong> {workerStatus.chromeError}
                </p>
              )}
            </div>
            {workerStatus.workerOnline && workerStatus.hasPortFile ? (
              <Button
                type="button"
                variant="velvet"
                size="sm"
                className="shrink-0"
                disabled={connectingChrome || isRunning}
                onClick={connectCurrentChrome}
              >
                {connectingChrome ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Link2 aria-hidden="true" />}
                {connectingChrome ? "รอกด Allow บนป๊อปอัป Chrome..." : "เชื่อมต่อ Chrome ที่เปิดอยู่ตอนนี้"}
              </Button>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={autoSchedule}
              onChange={(e) => setAutoSchedule(e.target.checked)}
              disabled={isRunning || alreadyScheduled}
              className="size-4 accent-[var(--primary)]"
            />
            ส่งไปตั้งเวลาโพสต์บนเพจ Facebook อัตโนมัติทันทีที่โหลดคลิป 1080p เสร็จ
          </label>

          <Button
            type="button"
            variant="velvet"
            size="lg"
            disabled={isRunning || connectingChrome}
            onClick={startPipeline}
          >
            {isRunning ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Sparkles aria-hidden="true" />}
            {isRunning
              ? "กำลังเดินสายพานอัตโนมัติ..."
              : "One-Click: สร้างคลิป 1080p & ส่งตั้งเวลาบน FB"}
          </Button>
        </div>

        {/* ---------- แผงแสดงสถานะสด (Live Progress Monitor) ---------- */}
        {job ? (
          <div className="grid gap-3 rounded-xl border bg-background/70 p-4">
            <div className="flex items-center justify-between gap-2 text-sm">
              <span id={labelId} className="font-semibold">
                {job.step_label}
              </span>
              <span className="font-mono text-xs font-bold text-primary">{job.progress}%</span>
            </div>

            <progress
              className="kcs-progress h-3 w-full"
              max={100}
              value={job.progress}
              aria-labelledby={labelId}
            />

            <ol className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
              {STAGES.map((stage, idx) => {
                const done = job.progress >= stage.minProgress;
                const prevMin = idx === 0 ? 0 : STAGES[idx - 1].minProgress;
                const active = !done && job.progress >= prevMin && job.status !== "FAILED";
                return (
                  <li
                    key={stage.label}
                    className={cn(
                      "rounded-md border px-2.5 py-1.5 text-center font-medium transition-colors",
                      done
                        ? "border-success/40 bg-success/15 text-success"
                        : active
                          ? "border-primary bg-primary/10 text-primary"
                          : "text-muted-foreground",
                    )}
                  >
                    {idx + 1}. {stage.label}
                  </li>
                );
              })}
            </ol>

            {job.status === "USER_ACTION_REQUIRED" ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-primary bg-primary/15 p-3 text-sm font-semibold"
              >
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                <span>{job.step_label}</span>
              </div>
            ) : null}

            {job.status === "FAILED" && job.error ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs font-medium text-destructive"
              >
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{job.error} — คุณสามารถกดปุ่มเริ่มใหม่ หรือลากไฟล์ MP4 มาวางด้านล่างแทนได้ตลอดเวลา</span>
              </div>
            ) : null}

            {job.logs?.length ? (
              <pre className="max-h-36 overflow-y-auto rounded-lg bg-muted p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap">
                {job.logs.join("\n")}
              </pre>
            ) : null}
          </div>
        ) : null}

        {doneBanner ? (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 rounded-xl border border-success/40 bg-success/10 px-4 py-3 text-sm font-medium text-success"
          >
            <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
            <span>{doneBanner}</span>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
