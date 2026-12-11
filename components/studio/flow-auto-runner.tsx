"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  BookOpen,
  Bot,
  CheckCircle2,
  Copy,
  Download,
  Link2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { apiFetch, copyToClipboard } from "@/lib/api-client";
import { formatThaiDateTime } from "@/lib/time";
import type { PublishSlot, SomProduction } from "@/lib/types";
import { cn, errorMessage } from "@/lib/utils";

interface WorkerStatus {
  workerOnline: boolean;
  chromeConnected: boolean;
  bridgeMode?: "DIRECT_BROWSER" | "SERVER";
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
  video_url?: string;
  uploaded_to_cloud?: boolean;
  error?: string;
  logs?: string[];
}

interface PreparedFlowPayload {
  production_id: string;
  prompt: string;
  ingredient_image_url: string | null;
  signed_upload_url: string;
  public_video_url: string;
  flow_worker_url: string;
}

type LnaPermissionState = "granted" | "prompt" | "denied";

const STAGES = [
  { label: "เชื่อม Chrome", minProgress: 10 },
  { label: "ตั้งค่า & รูปต้นแบบ", minProgress: 30 },
  { label: "เรนเดอร์ 15s", minProgress: 60 },
  { label: "Upscale 1080p", minProgress: 85 },
  { label: "ตั้งเวลาบน FB", minProgress: 100 },
] as const;

function isLoopbackHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === "127.0.0.1" || h === "localhost" || h === "[::1]" || h.endsWith(".localhost");
}

function getTargetAddressSpace(workerUrl: string): "loopback" | "local" | null {
  try {
    const u = new URL(workerUrl);
    if (isLoopbackHost(u.hostname)) return "loopback";
    if (
      u.hostname.endsWith(".local") ||
      /^10\./.test(u.hostname) ||
      /^192\.168\./.test(u.hostname) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(u.hostname)
    ) {
      return "local";
    }
    return null;
  } catch {
    return "loopback";
  }
}

/**
 * ตรวจสิทธิ์ Local Network Access แบบ Granular ตามมาตรฐาน Chrome 145+
 * ห้าม query 'local-network-access' แบบรวมเก่าเด็ดขาด
 */
async function queryGranularLnaPermission(
  permissionName: "loopback-network" | "local-network",
  onStateChange?: (next: LnaPermissionState) => void,
): Promise<LnaPermissionState> {
  if (typeof navigator === "undefined" || !navigator.permissions?.query) {
    return "prompt";
  }
  try {
    const status = await navigator.permissions.query({
      name: permissionName as PermissionName,
    });
    if (onStateChange) {
      status.addEventListener("change", () => {
        onStateChange(status.state as LnaPermissionState);
      });
    }
    return status.state as LnaPermissionState;
  } catch {
    return "prompt";
  }
}

async function fetchDirectWorker<T>(workerBase: string, subPath: string, init: RequestInit = {}): Promise<T> {
  const base = workerBase.replace(/\/$/, "");
  const space = getTargetAddressSpace(base);
  const reqInit: RequestInit & { targetAddressSpace?: "loopback" | "local" } = {
    ...init,
    mode: "cors",
    cache: "no-store",
    ...(space ? { targetAddressSpace: space } : {}),
  };
  const request = new Request(`${base}${subPath}`, reqInit);
  const res = await fetch(request);
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error || `Local Flow Worker ตอบกลับ HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

export function FlowAutoRunner({
  productionId,
  timezone,
  flowWorkerUrl = "http://127.0.0.1:4100",
  autoStart = false,
  alreadyScheduled = false,
  onBeforeStart,
  onCompleted,
}: {
  productionId: string;
  timezone: string;
  flowWorkerUrl?: string;
  autoStart?: boolean;
  alreadyScheduled?: boolean;
  onBeforeStart?: () => Promise<boolean>;
  onCompleted: (payload: { production: SomProduction; slot: PublishSlot | null }) => void;
}) {
  const labelId = useId();
  const [workerStatus, setWorkerStatus] = useState<WorkerStatus | null>(null);
  const [lnaState, setLnaState] = useState<LnaPermissionState>("granted");
  const [isPublicOrigin, setIsPublicOrigin] = useState(false);
  const [checkingWorker, setCheckingWorker] = useState(false);
  const [connectingChrome, setConnectingChrome] = useState(false);
  const [autoSchedule, setAutoSchedule] = useState(!alreadyScheduled);
  const [job, setJob] = useState<LiveJob | null>(null);
  const [preparedTarget, setPreparedTarget] = useState<PreparedFlowPayload | null>(null);
  const [starting, setStarting] = useState(false);
  const [doneBanner, setDoneBanner] = useState<string | null>(null);
  const autoStartedRef = useRef(false);
  const finalizingRef = useRef(false);

  const probeDirectWorker = useCallback(async (): Promise<WorkerStatus | null> => {
    try {
      const health = await fetchDirectWorker<{
        ok: boolean;
        chromeConnected: boolean;
        googleLoggedIn?: boolean;
        needsLogin?: boolean;
        currentUrl?: string | null;
        hasPortFile?: boolean;
        cdpEndpoint?: string | null;
        chromeError?: string | null;
        activeJobId?: string | null;
        queueLength?: number;
      }>(flowWorkerUrl, "/health", { method: "GET" });
      setLnaState("granted");
      return {
        workerOnline: Boolean(health.ok),
        chromeConnected: Boolean(health.chromeConnected),
        bridgeMode: "DIRECT_BROWSER",
        googleLoggedIn: health.googleLoggedIn,
        needsLogin: health.needsLogin,
        currentUrl: health.currentUrl,
        hasPortFile: health.hasPortFile,
        cdpEndpoint: health.cdpEndpoint,
        chromeError: health.chromeError,
        activeJobId: health.activeJobId,
        queueLength: health.queueLength,
      };
    } catch {
      return null;
    }
  }, [flowWorkerUrl]);

  const checkWorker = useCallback(
    async (triggeredByUserGesture = false) => {
      setCheckingWorker(true);
      try {
        const onPublicHost =
          typeof window !== "undefined" && !isLoopbackHost(window.location.hostname);
        setIsPublicOrigin(onPublicHost);

        // 1. ลองเช็กผ่าน Server ก่อน (จะเจอทันทีถ้ารันเว็บผ่าน localhost:3000)
        if (!onPublicHost) {
          const s = await apiFetch<WorkerStatus>("/api/flow-worker/status").catch(() => null);
          if (s?.workerOnline) {
            setWorkerStatus({ ...s, bridgeMode: "SERVER" });
            return;
          }
        }

        // 2. เมื่อเปิดผ่านเว็บออนไลน์ (https://*.vercel.app) ให้ตรวจสอบสิทธิ์ Loopback Network ก่อนยิงตามมาตรฐาน LNA
        const space = getTargetAddressSpace(flowWorkerUrl);
        const permName = space === "local" ? "local-network" : "loopback-network";
        const perm = onPublicHost
          ? await queryGranularLnaPermission(permName, (next) => setLnaState(next))
          : "granted";
        setLnaState(perm);

        if (perm === "denied") {
          setWorkerStatus({ workerOnline: false, chromeConnected: false });
          return;
        }

        // ห้ามยิง Loopback อัตโนมัติตอนโหลดหน้าเว็บหากสิทธิ์ยังเป็น 'prompt' (รอ User Gesture เท่านั้น)
        if (onPublicHost && perm === "prompt" && !triggeredByUserGesture) {
          setWorkerStatus(null);
          return;
        }

        const direct = await probeDirectWorker();
        if (direct) {
          setWorkerStatus(direct);
          return;
        }

        // อัปเดตสถานะสิทธิ์อีกครั้งเผื่อผู้ใช้เพิ่งกด Block บนป๊อปอัปเบราว์เซอร์
        if (onPublicHost) {
          const permAfter = await queryGranularLnaPermission(permName);
          setLnaState(permAfter);
          if (permAfter === "denied") {
            setWorkerStatus({ workerOnline: false, chromeConnected: false });
            return;
          }
        }

        // Fallback เช็กฝั่ง Server เฉพาะกรณีรันในเครื่อง หรือตั้งค่า URL สาธารณะไว้ (ไม่ใช่ loopback บนเว็บออนไลน์)
        const targetSpace = getTargetAddressSpace(flowWorkerUrl);
        if (!onPublicHost || !targetSpace) {
          const fallbackServer = await apiFetch<WorkerStatus>("/api/flow-worker/status").catch(() => null);
          setWorkerStatus(fallbackServer ?? { workerOnline: false, chromeConnected: false });
        } else {
          setWorkerStatus({ workerOnline: false, chromeConnected: false });
        }
      } finally {
        setCheckingWorker(false);
      }
    },
    [flowWorkerUrl, probeDirectWorker],
  );

  useEffect(() => {
    void checkWorker(false);
  }, [checkWorker]);

  async function requestLocalBridgeAccess() {
    await checkWorker(true);
  }

  async function connectCurrentChrome() {
    setConnectingChrome(true);
    const id = toast.loading(
      "กรุณากดปุ่ม Allow (อนุญาต) บนกล่องแจ้งเตือนเล็กๆ ที่เด้งขึ้นในหน้าต่าง Chrome นี้ 1 ครั้ง...",
    );
    try {
      await fetchDirectWorker(flowWorkerUrl, "/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ openFlowTab: false }),
      });
      toast.success("เชื่อมต่อกับ Chrome ที่คุณล็อกอินอยู่สำเร็จแล้ว! กดสร้างคลิป 1080p ได้เลย", { id });
      await checkWorker(true);
    } catch (e) {
      toast.error(errorMessage(e), { id });
      await checkWorker(true);
    } finally {
      setConnectingChrome(false);
    }
  }

  function downloadStarterBat() {
    const content = [
      "@echo off",
      "chcp 65001 >nul",
      "title Khun Chai Som - Local Flow Worker (Port 4100)",
      "echo ==================================================================",
      "echo กำลังเปิด Local Flow Worker พอร์ต 4100...",
      "echo ==================================================================",
      'cd /d "%USERPROFILE%\\Documents\\ViralFactory"',
      "npm.cmd run flow-worker",
      "pause",
    ].join("\r\n");
    const blob = new Blob([content], { type: "application/x-bat;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "start-flow-worker.bat";
    a.click();
    URL.revokeObjectURL(url);
    toast.success("ดาวน์โหลดไฟล์ start-flow-worker.bat แล้ว ดับเบิลคลิกเปิดใช้งานได้เลย");
  }

  const startPipeline = useCallback(async () => {
    if (starting) return;
    setDoneBanner(null);
    finalizingRef.current = false;
    if (onBeforeStart) {
      const ok = await onBeforeStart();
      if (!ok) return;
    }
    setStarting(true);
    try {
      // 1. ขอข้อมูลพรอมต์ + Signed Upload URL จาก Server (ปลอดภัย ไม่ต้องแชร์ Service Role Key ลงเครื่องลูก)
      const prepared = await apiFetch<PreparedFlowPayload>(`/api/productions/${productionId}/prepare-flow`, {
        method: "POST",
      });
      setPreparedTarget(prepared);

      const targetWorker = prepared.flow_worker_url || flowWorkerUrl;

      // 2. ส่งคำสั่งตรงจากเบราว์เซอร์ไปยัง Local Flow Worker ในเครื่องผู้ใช้ (User Gesture ปลดล็อก LNA อัตโนมัติ)
      let created: LiveJob;
      try {
        created = await fetchDirectWorker<LiveJob>(targetWorker, "/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            production_id: prepared.production_id,
            model: "omni-flash-1.2",
            mode: "ingredients",
            prompt: prepared.prompt,
            ingredient_image_url: prepared.ingredient_image_url,
            signed_upload_url: prepared.signed_upload_url,
            public_video_url: prepared.public_video_url,
            duration_sec: 15,
            aspect_ratio: "9:16",
            resolution: "1080p",
          }),
        });
      } catch {
        throw new Error(
          "ติดต่อ Local Flow Worker (พอร์ต 4100) ในเครื่องของคุณไม่ได้ — กรุณาเปิดโปรแกรมรันคำสั่ง npm run flow-worker (หรือเปิดไฟล์ run-worker.bat) และกดอนุญาต (Allow) สิทธิ์เครือข่ายในเครื่องบนเบราว์เซอร์",
        );
      }

      setLnaState("granted");
      void probeDirectWorker().then((st) => {
        if (st) setWorkerStatus(st);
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
  }, [flowWorkerUrl, onBeforeStart, probeDirectWorker, productionId, starting, workerStatus?.chromeConnected]);

  useEffect(() => {
    if (autoStart && !autoStartedRef.current && !alreadyScheduled) {
      // เรียกอัตโนมัติเฉพาะบน localhost หรือเมื่อเบราว์เซอร์ได้รับสิทธิ์ 'granted' แล้วเท่านั้น
      const canAutoRun =
        typeof window !== "undefined" &&
        (isLoopbackHost(window.location.hostname) || lnaState === "granted");
      if (canAutoRun) {
        autoStartedRef.current = true;
        if (window.location.search.includes("autorun=")) {
          window.history.replaceState(null, "", window.location.pathname);
        }
        void startPipeline();
      }
    }
  }, [alreadyScheduled, autoStart, lnaState, startPipeline]);

  useEffect(() => {
    if (!job || job.status === "FAILED" || job.step === "PIPELINE_DONE") return;

    let cancelled = false;
    const targetWorker = preparedTarget?.flow_worker_url || flowWorkerUrl;

    const timer = window.setInterval(async () => {
      try {
        const live = await fetchDirectWorker<LiveJob>(
          targetWorker,
          `/jobs/${encodeURIComponent(job.job_id)}`,
          { method: "GET" },
        );
        if (cancelled) return;

        if (live.progress >= 16 && !workerStatus?.chromeConnected) {
          void probeDirectWorker().then((st) => {
            if (st) setWorkerStatus(st);
          });
        }

        if (live.status === "FAILED") {
          setJob(live);
          setStarting(false);
          if (live.error) {
            void apiFetch(`/api/productions/${productionId}/finalize-flow`, {
              method: "POST",
              body: JSON.stringify({ failed_error: live.error }),
            }).catch(() => undefined);
          }
          toast.error(live.error || "การสร้างคลิปอัตโนมัติไม่สำเร็จ");
          return;
        }

        if (live.status === "COMPLETED") {
          if (finalizingRef.current) return;
          finalizingRef.current = true;

          setJob({
            ...live,
            progress: 98,
            step_label: autoSchedule
              ? "กำลังบันทึกคลิป 1080p และส่งตั้งเวลาโพสต์บนเพจ Facebook..."
              : "กำลังบันทึกคลิป 1080p เข้าสตูดิโอ...",
          });

          // กรณี Worker รุ่นเก่าไม่ได้อัปโหลดผ่าน signed_upload_url ให้เบราว์เซอร์ดึง Blob มาอัปโหลดขึ้น Signed URL เองได้ทันที
          if (!live.uploaded_to_cloud && live.video_url && preparedTarget?.signed_upload_url) {
            const space = getTargetAddressSpace(targetWorker);
            const blobReq = new Request(live.video_url, {
              method: "GET",
              mode: "cors",
              ...(space ? { targetAddressSpace: space } : {}),
            } as RequestInit);
            const videoBlobRes = await fetch(blobReq);
            if (!videoBlobRes.ok) {
              throw new Error(`ดึงไฟล์ 1080p จาก Local Worker ไม่สำเร็จ (HTTP ${videoBlobRes.status})`);
            }
            const videoBlob = await videoBlobRes.blob();
            const upRes = await fetch(preparedTarget.signed_upload_url, {
              method: "PUT",
              headers: { "Content-Type": "video/mp4" },
              body: videoBlob,
            });
            if (!upRes.ok) {
              throw new Error(`อัปโหลดไฟล์ 1080p ขึ้น Cloud Storage ไม่สำเร็จ (HTTP ${upRes.status})`);
            }
          }

          const finalized = await apiFetch<{
            mp4StorageUrl: string;
            production: SomProduction;
            slot: PublishSlot | null;
            scheduleWarning?: string | null;
          }>(`/api/productions/${productionId}/finalize-flow`, {
            method: "POST",
            body: JSON.stringify({
              mp4_storage_url: preparedTarget?.public_video_url,
              auto_schedule: autoSchedule,
            }),
          });

          if (cancelled) return;
          setStarting(false);
          const msg = finalized.slot?.fb_reel_id
            ? `สร้างคลิป 1080p และส่งไปตั้งเวลาบนเพจ Facebook รอบ ${formatThaiDateTime(finalized.slot.scheduled_at_utc, timezone)} สำเร็จ! (ปิดคอมได้เลย 100%)`
            : finalized.scheduleWarning
              ? `บันทึกคลิป 1080p เข้าสตูดิโอสำเร็จ! (ยังไม่ได้ตั้งเวลา FB อัตโนมัติ: ${finalized.scheduleWarning})`
              : "สร้างและอัปโหลดคลิป 1080p เข้าสตูดิโอสำเร็จ!";
          setJob({
            ...live,
            progress: 100,
            step: "PIPELINE_DONE",
            step_label: msg,
          });
          setDoneBanner(msg);
          if (finalized.scheduleWarning) {
            toast.warning(msg);
          } else {
            toast.success(msg);
          }
          onCompleted({ production: finalized.production, slot: finalized.slot });
          return;
        }

        setJob(live);
      } catch (err) {
        if (!cancelled) {
          setStarting(false);
          finalizingRef.current = false;
          setJob((prev) => (prev ? { ...prev, status: "FAILED", error: errorMessage(err) } : null));
          toast.error(errorMessage(err));
        }
      }
    }, 2500);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [
    autoSchedule,
    flowWorkerUrl,
    job,
    onCompleted,
    preparedTarget,
    probeDirectWorker,
    productionId,
    timezone,
    workerStatus?.chromeConnected,
  ]);

  const isRunning =
    starting || (job !== null && job.status !== "FAILED" && job.step !== "PIPELINE_DONE");

  const needsLnaPrompt = isPublicOrigin && lnaState === "prompt" && !workerStatus?.workerOnline;
  const isLnaDenied = isPublicOrigin && lnaState === "denied";

  return (
    <Card className="border-primary/50 shadow-md">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <CardTitle className="flex flex-wrap items-center gap-2">
            <Bot className="size-5 text-primary" aria-hidden="true" />
            ระบบผลิตอัตโนมัติ One-Click Full Auto (Google Flow 1080p)
          </CardTitle>
          <CardDescription>
            ใช้ Google Chrome ในเครื่องของคุณที่ล็อกอิน Google Flow อยู่แล้ว เปิดแท็บใหม่ไปใส่รูปต้นแบบ + วางพรอมต์ + กดโหลด Upscaled (1080p) + ส่งฝากตั้งเวลาบนเพจ Facebook อัตโนมัติ (รองรับทั้งเว็บออนไลน์และ localhost)
          </CardDescription>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {workerStatus?.workerOnline && workerStatus.chromeConnected ? (
            <Badge variant="success" data-permission-status="loopback-network">
              เชื่อมต่อ Chrome ของคุณแล้ว ✓
            </Badge>
          ) : workerStatus?.workerOnline && workerStatus.hasPortFile ? (
            <Badge variant="warning">พร้อมเชื่อม Chrome (กด Allow 1 ครั้ง)</Badge>
          ) : workerStatus?.workerOnline ? (
            <Badge variant="warning">รอเปิด Remote Debugging</Badge>
          ) : needsLnaPrompt ? (
            <Badge variant="secondary" data-permission-status="loopback-network">
              รออนุญาตเชื่อมเครื่องนี้ 1 ครั้ง
            </Badge>
          ) : isLnaDenied ? (
            <Badge variant="destructive" data-permission-status="loopback-network">
              ถูกบล็อกสิทธิ์เครือข่ายในเครื่อง
            </Badge>
          ) : (
            <Badge variant="destructive">ยังไม่เปิด Worker ในเครื่อง</Badge>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="เช็กสถานะ Worker และ Chrome ใหม่"
            onClick={() => void checkWorker(true)}
            disabled={checkingWorker}
          >
            <RefreshCw className={cn("size-4", checkingWorker && "animate-spin")} aria-hidden="true" />
          </Button>
        </div>
      </CardHeader>

      <CardContent className="grid gap-4">
        {/* กรณีเข้าผ่านเว็บออนไลน์ครั้งแรกและ Chrome รอให้กดปุ่มเพื่อขอสิทธิ์ Loopback Network */}
        {needsLnaPrompt ? (
          <div className="flex flex-col gap-3 rounded-lg border border-primary/40 bg-primary/10 p-3.5 text-xs leading-relaxed sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <p className="font-semibold text-foreground">
                🌐 กำลังใช้งานผ่านหน้าเว็บออนไลน์ — กดปุ่มทางขวาเพื่อเชื่อมเข้ากับ Local Flow Worker ในเครื่องของคุณ
              </p>
              <p className="text-muted-foreground">
                เมื่อกดแล้ว หาก Chrome แสดงป๊อปอัปถามสิทธิ์เข้าถึงอุปกรณ์/เครือข่ายในเครื่อง (Loopback network) ให้คลิก{" "}
                <strong className="text-foreground">Allow (อนุญาต)</strong> เพียงครั้งเดียว ระบบจะจำค่าไว้ตลอดไป
              </p>
            </div>
            <Button
              type="button"
              variant="velvet"
              size="sm"
              className="shrink-0"
              disabled={checkingWorker}
              onClick={() => void requestLocalBridgeAccess()}
            >
              {checkingWorker ? <Loader2 className="animate-spin" aria-hidden="true" /> : <ShieldCheck aria-hidden="true" />}
              อนุญาตเชื่อม Local Worker ในเครื่อง
            </Button>
          </div>
        ) : null}

        {/* กรณีผู้ใช้เผลอกด Block สิทธิ์ Loopback Network ใน Chrome */}
        <div
          data-remediation="loopback-network"
          hidden={!isLnaDenied}
          className="rounded-lg border border-destructive/40 bg-destructive/10 p-3.5 text-xs leading-relaxed"
        >
          <p className="font-semibold text-destructive">
            เบราว์เซอร์ของคุณปิดกั้นสิทธิ์เชื่อมต่อ Local Worker ในเครื่อง (Loopback network = Block)
          </p>
          <p className="mt-1 text-foreground">
            วิธีเปิดใหม่: คลิกไอคอนรูปปรับแต่ง (ข้างซ้ายสุดของช่อง URL ด้านบน) → เลือก <strong>Site settings (การตั้งค่าเว็บไซต์)</strong> → เปลี่ยนหัวข้อ{" "}
            <strong>Loopback network / Local network</strong> เป็น <strong>Allow (อนุญาต)</strong> แล้วกดปุ่มรีเฟรชด้านขวาบน
          </p>
        </div>

        {/* กรณี Worker ออฟไลน์ หรือยังไม่ได้กด Allow เชื่อม Chrome */}
        {workerStatus && (!workerStatus.workerOnline || !workerStatus.chromeConnected) && !isLnaDenied ? (
          <div className="flex flex-col gap-3 rounded-lg border border-warning/40 bg-warning/10 p-3.5 text-xs leading-relaxed sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1.5">
              {!workerStatus.workerOnline ? (
                <>
                  <p>
                    <strong>ไม่พบสัญญาณ Local Flow Worker ({flowWorkerUrl}) ในเครื่องของคุณ:</strong>{" "}
                    เนื่องจาก Google Flow ต้องสั่งงานผ่าน Chrome ในเครื่องคุณ กรุณาเปิดไฟล์{" "}
                    <code className="rounded bg-muted px-1.5 py-0.5">run-worker.bat</code> หรือรันคำสั่ง{" "}
                    <code className="rounded bg-muted px-1.5 py-0.5">npm run flow-worker</code> ทิ้งไว้ 1 หน้าต่าง แล้วกดเช็กสถานะใหม่
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs"
                      onClick={() => {
                        void copyToClipboard("npm run flow-worker").then(() =>
                          toast.success("คัดลอกคำสั่ง npm run flow-worker แล้ว"),
                        );
                      }}
                    >
                      <Copy className="size-3" aria-hidden="true" /> คัดลอกคำสั่ง
                    </Button>
                    <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={downloadStarterBat}>
                      <Download className="size-3" aria-hidden="true" /> ดาวน์โหลด start-flow-worker.bat
                    </Button>
                    <Button asChild variant="ghost" size="sm" className="h-7 text-xs">
                      <Link href="/guide#worker">
                        <BookOpen className="size-3" aria-hidden="true" /> ดูวิธีเชื่อมในคู่มือ
                      </Link>
                    </Button>
                  </div>
                </>
              ) : workerStatus.hasPortFile ? (
                <p>
                  <strong>พบ Local Worker แล้ว — เหลือเชื่อม Chrome ครั้งเดียว:</strong> กดปุ่มทางขวา แล้วคลิก{" "}
                  <strong>Allow</strong> บนป๊อปอัปเล็กๆ ที่เด้งขึ้นในหน้าต่าง Chrome นี้แค่ <strong>1 ครั้ง</strong> ระบบจะสร้างคลิปในแท็บใหม่ทันทีโดยไม่ต้องล็อกอินซ้ำ!
                </p>
              ) : (
                <p>
                  <strong>วิธีเปิดเชื่อมต่อ Chrome (ทำครั้งเดียว):</strong> {workerStatus.chromeError}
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
