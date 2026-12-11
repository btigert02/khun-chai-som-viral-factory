/**
 * Khun Chai Som Viral Factory — Persistent Local Chrome Worker Host (Port 4100)
 *
 * รันด้วย Native Node.js TypeScript (node --no-warnings --env-file=.env.local scripts/flow-worker.ts)
 * - ไม่มีปัญหา esbuild __name is not defined ใน page.evaluate()
 * - เก็บสาย WebSocket ของ Chrome ไว้ถาวรในโปรเซสนี้ และโหลด ./flow-runner.ts สดใหม่ทุกครั้งโดยไม่ต้องตัดการเชื่อมต่อ Chrome
 */

import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, type Browser, type BrowserContext } from "playwright-core";

const PORT = Number(process.env.FLOW_WORKER_PORT || 4100);
const HOST = "127.0.0.1";
const FLOW_ENTRY_URL = process.env.FLOW_TARGET_URL || "https://flow.google.com";
const WORK_DIR = path.join(os.tmpdir(), "khun-chai-som-flow-worker");
const RUNNER_PATH = path.resolve(import.meta.dirname, "flow-runner.ts");

export type FlowJobStep =
  | "QUEUED"
  | "CONNECTING_CHROME"
  | "OPENING_FLOW"
  | "USER_LOGIN_WAIT"
  | "CONFIGURING_SETTINGS"
  | "UPLOADING_INGREDIENT"
  | "ENTERING_PROMPT"
  | "RENDERING_VIDEO"
  | "UPSCALING_1080P"
  | "DOWNLOADING_MP4"
  | "COMPLETED"
  | "FAILED";

export interface FlowJob {
  job_id: string;
  production_id: string;
  status: "QUEUED" | "PROCESSING" | "USER_ACTION_REQUIRED" | "COMPLETED" | "FAILED";
  step: FlowJobStep;
  step_label: string;
  progress: number;
  prompt: string;
  ingredient_image_url: string | null;
  signed_upload_url?: string | null;
  public_video_url?: string | null;
  uploaded_to_cloud?: boolean;
  duration_sec: number;
  aspect_ratio: string;
  resolution: "1080p" | "720p";
  video_url?: string;
  local_file_path?: string;
  error?: string;
  logs: string[];
  created_at: string;
  updated_at: string;
}

const jobs = new Map<string, FlowJob>();
const queue: string[] = [];
let processing = false;

let cachedConn: { browser: Browser; context: BrowserContext; endpoint: string } | null = null;
let connectingPromise: Promise<{ browser: Browser; context: BrowserContext; endpoint: string }> | null = null;

async function loadRunner(): Promise<typeof import("./flow-runner.ts")> {
  const href = `${pathToFileURL(RUNNER_PATH).href}?t=${Date.now()}`;
  return (await import(href)) as typeof import("./flow-runner.ts");
}

function logJob(job: FlowJob, step: FlowJobStep, label: string, progress: number) {
  const stamp = new Date().toLocaleTimeString("th-TH", { hour12: false });
  job.step = step;
  job.step_label = label;
  job.progress = progress;
  job.updated_at = new Date().toISOString();
  job.logs.push(`[${stamp}] ${label}`);
  console.log(`[FlowWorker][${job.job_id.slice(0, 8)}] (${progress}%) ${label}`);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function getDevToolsPortFilePath(): string {
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
  return path.join(localAppData, "Google", "Chrome", "User Data", "DevToolsActivePort");
}

function readUserChromeWsEndpoint(): string | null {
  try {
    const portFile = getDevToolsPortFilePath();
    if (!fs.existsSync(portFile)) return null;
    const lines = fs
      .readFileSync(portFile, "utf8")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) return null;
    const port = Number(lines[0]);
    const wsPath = lines[1];
    if (!Number.isInteger(port) || port <= 0 || !wsPath.startsWith("/")) return null;
    return `ws://127.0.0.1:${port}${wsPath}`;
  } catch {
    return null;
  }
}

async function ensureChromeConnected(activeJob?: FlowJob): Promise<{
  browser: Browser;
  context: BrowserContext;
  endpoint: string;
}> {
  if (cachedConn && cachedConn.browser.isConnected()) {
    return cachedConn;
  }

  const wsEndpoint = readUserChromeWsEndpoint();
  if (!wsEndpoint) {
    throw new Error(
      'ไม่พบการเปิด Remote Debugging บน Chrome ของคุณ — กรุณาเปิดแท็บ chrome://inspect/#remote-debugging แล้วติ๊กถูก "Allow remote debugging for this browser instance"',
    );
  }

  if (activeJob) {
    activeJob.status = "USER_ACTION_REQUIRED";
    logJob(
      activeJob,
      "CONNECTING_CHROME",
      "🔔 กรุณากดปุ่ม Allow (อนุญาต) บนป๊อปอัปเล็กๆ ด้านบนของหน้าต่าง Chrome ที่คุณเปิดอยู่นี้ 1 ครั้ง!",
      12,
    );
  }

  if (!connectingPromise) {
    connectingPromise = (async () => {
      const browser = await chromium.connectOverCDP(wsEndpoint, { timeout: 90_000 });
      browser.on("disconnected", () => {
        if (cachedConn?.browser === browser) cachedConn = null;
      });
      const context = browser.contexts()[0];
      if (!context) throw new Error("ไม่พบโปรไฟล์ Chrome ที่กำลังเปิดใช้งานอยู่");
      cachedConn = { browser, context, endpoint: wsEndpoint };
      return cachedConn;
    })().finally(() => {
      connectingPromise = null;
    });
  }

  const conn = await connectingPromise;
  if (activeJob && activeJob.status === "USER_ACTION_REQUIRED") {
    activeJob.status = "PROCESSING";
  }
  return conn;
}

async function processQueue(): Promise<void> {
  if (processing) return;
  processing = true;
  try {
    while (queue.length > 0) {
      const nextId = queue.shift()!;
      const job = jobs.get(nextId);
      if (!job) continue;
      try {
        job.status = "PROCESSING";
        logJob(job, "CONNECTING_CHROME", "กำลังเชื่อมต่อกับ Google Chrome ที่คุณเปิดใช้งานอยู่...", 10);
        const { context } = await ensureChromeConnected(job);
        logJob(job, "CONNECTING_CHROME", "เชื่อมต่อ Google Chrome ที่ล็อกอินอยู่สำเร็จ!", 16);

        const runner = await loadRunner();
        await runner.executeFlowJob(job, context, HOST, PORT);

        // หากมี Signed Upload URL จากหน้าเว็บออนไลน์ ให้อัปโหลดไฟล์ 1080p MP4 ตรงขึ้น Supabase Storage ทันที
        // executeFlowJob mutates job.status externally, so read via string cast to bypass TS control-flow narrowing
        if (
          (job.status as string) === "COMPLETED" &&
          job.signed_upload_url &&
          job.local_file_path &&
          fs.existsSync(job.local_file_path)
        ) {
          job.status = "PROCESSING";
          logJob(job, "DOWNLOADING_MP4", "กำลังอัปโหลดคลิป 1080p ขึ้น Cloud Storage อัตโนมัติ...", 96);
          const fileBuffer = fs.readFileSync(job.local_file_path);
          const uploadRes = await fetch(job.signed_upload_url, {
            method: "PUT",
            headers: { "Content-Type": "video/mp4" },
            body: fileBuffer,
          });
          if (!uploadRes.ok) {
            const errTxt = await uploadRes.text().catch(() => "");
            throw new Error(`อัปโหลดคลิป 1080p ขึ้น Cloud Storage ไม่สำเร็จ (HTTP ${uploadRes.status}): ${errTxt.slice(0, 200)}`);
          }
          job.uploaded_to_cloud = true;
          job.status = "COMPLETED";
          logJob(job, "COMPLETED", "อัปโหลดคลิป 1080p ขึ้น Cloud Storage สำเร็จ!", 98);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        job.status = "FAILED";
        job.error = msg;
        logJob(job, "FAILED", `ล้มเหลว: ${msg}`, job.progress);
      }
      if (queue.length > 0) await sleep(3000);
    }
  } finally {
    processing = false;
  }
}

function sendJson(res: http.ServerResponse, status: number, payload: unknown) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  });
  res.end(JSON.stringify(payload));
}

async function readRequestBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

async function inspectFlowLoginState(context: BrowserContext): Promise<{
  googleLoggedIn: boolean;
  needsLogin: boolean;
  currentUrl: string | null;
}> {
  const flowPage = context
    .pages()
    .find((p) => p.url().includes("flow.google") || p.url().includes("labs.google/fx/tools/flow"));
  if (!flowPage) return { googleLoggedIn: true, needsLogin: false, currentUrl: null };
  const u = flowPage.url();
  if (u.includes("accounts.google.com")) {
    return { googleLoggedIn: false, needsLogin: true, currentUrl: u };
  }
  return { googleLoggedIn: true, needsLogin: false, currentUrl: u };
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === "OPTIONS") {
      sendJson(res, 204, {});
      return;
    }

    const url = new URL(req.url ?? "/", `http://${HOST}:${PORT}`);

    if (req.method === "GET" && url.pathname === "/health") {
      const chromeConnected = Boolean(cachedConn && cachedConn.browser.isConnected());
      const wsEndpoint = readUserChromeWsEndpoint();
      let googleLoggedIn = false;
      let needsLogin = false;
      let currentUrl: string | null = null;

      if (chromeConnected && cachedConn) {
        const loginState = await inspectFlowLoginState(cachedConn.context).catch(() => ({
          googleLoggedIn: true,
          needsLogin: false,
          currentUrl: null,
        }));
        googleLoggedIn = loginState.googleLoggedIn;
        needsLogin = loginState.needsLogin;
        currentUrl = loginState.currentUrl;
      }

      const activeJob = Array.from(jobs.values()).find(
        (j) => j.status === "PROCESSING" || j.status === "USER_ACTION_REQUIRED",
      );
      sendJson(res, 200, {
        ok: true,
        chromeConnected,
        googleLoggedIn,
        needsLogin,
        currentUrl,
        hasPortFile: Boolean(wsEndpoint),
        cdpEndpoint: cachedConn?.endpoint ?? wsEndpoint,
        chromeError: wsEndpoint
          ? null
          : 'กรุณาเปิดแท็บ chrome://inspect/#remote-debugging ใน Chrome แล้วติ๊กถูก "Allow remote debugging for this browser instance"',
        activeJobId: activeJob?.job_id ?? null,
        queueLength: queue.length,
      });
      return;
    }

    if (req.method === "POST" && url.pathname === "/connect") {
      const body = await readRequestBody(req).catch((): Record<string, unknown> => ({}));
      const conn = await ensureChromeConnected();
      if (body.openFlowTab) {
        let flowPage = conn.context
          .pages()
          .find((p) => p.url().includes("flow.google.com") || p.url().includes("labs.google/fx/tools/flow"));
        if (!flowPage) {
          flowPage = await conn.context.newPage();
          await flowPage.goto(FLOW_ENTRY_URL, { waitUntil: "domcontentloaded", timeout: 30_000 }).catch(() => undefined);
        }
        await flowPage.bringToFront().catch(() => undefined);
      }
      const loginState = await inspectFlowLoginState(conn.context);
      sendJson(res, 200, {
        ok: true,
        chromeConnected: conn.browser.isConnected(),
        googleLoggedIn: loginState.googleLoggedIn,
        needsLogin: loginState.needsLogin,
        currentUrl: loginState.currentUrl,
        cdpEndpoint: conn.endpoint,
      });
      return;
    }

    if (req.method === "GET" && url.pathname === "/debug-dom") {
      if (!cachedConn || !cachedConn.browser.isConnected()) {
        sendJson(res, 200, { connected: false });
        return;
      }
      const runner = await loadRunner();
      sendJson(res, 200, await runner.inspectLiveFlowDom(cachedConn.context));
      return;
    }

    if (req.method === "POST" && (url.pathname === "/" || url.pathname === "/generate")) {
      const body = await readRequestBody(req);
      const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
      if (!prompt) {
        sendJson(res, 400, { error: "ต้องระบุ prompt" });
        return;
      }
      const jobId = `flow-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const now = new Date().toISOString();
      const job: FlowJob = {
        job_id: jobId,
        production_id: typeof body.production_id === "string" ? body.production_id : "",
        status: "QUEUED",
        step: "QUEUED",
        step_label: queue.length > 0 ? `อยู่ในคิวลำดับที่ ${queue.length + 1}` : "เตรียมเริ่มงาน...",
        progress: 5,
        prompt,
        ingredient_image_url: typeof body.ingredient_image_url === "string" ? body.ingredient_image_url : null,
        signed_upload_url: typeof body.signed_upload_url === "string" ? body.signed_upload_url : null,
        public_video_url: typeof body.public_video_url === "string" ? body.public_video_url : null,
        duration_sec: typeof body.duration_sec === "number" ? body.duration_sec : 15,
        aspect_ratio: typeof body.aspect_ratio === "string" ? body.aspect_ratio : "9:16",
        resolution: body.resolution === "720p" ? "720p" : "1080p",
        logs: [`[${new Date().toLocaleTimeString("th-TH", { hour12: false })}] รับคำสั่งเข้าคิวสร้างคลิป 1080p`],
        created_at: now,
        updated_at: now,
      };
      jobs.set(jobId, job);
      queue.push(jobId);
      void processQueue();
      sendJson(res, 202, job);
      return;
    }

    if (req.method === "GET" && url.pathname.startsWith("/jobs/")) {
      const jobId = decodeURIComponent(url.pathname.slice("/jobs/".length));
      const job = jobs.get(jobId);
      if (!job) {
        sendJson(res, 404, { error: "ไม่พบงานนี้ใน Flow Worker" });
        return;
      }
      sendJson(res, 200, job);
      return;
    }

    if (req.method === "GET" && url.pathname.startsWith("/files/")) {
      const name = path.basename(decodeURIComponent(url.pathname.slice("/files/".length)));
      const filePath = path.join(WORK_DIR, name);
      if (!fs.existsSync(filePath)) {
        sendJson(res, 404, { error: "ไม่พบไฟล์วิดีโอ" });
        return;
      }
      const stat = fs.statSync(filePath);
      res.writeHead(200, {
        "Content-Type": "video/mp4",
        "Content-Length": stat.size,
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, OPTIONS",
      });
      fs.createReadStream(filePath).pipe(res);
      return;
    }

    sendJson(res, 404, { error: "Not found" });
  } catch (err) {
    sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
  }
});

server.listen(PORT, HOST, () => {
  const ws = readUserChromeWsEndpoint();
  console.log(`==================================================================`);
  console.log(`🐱 Khun Chai Som Local Flow Worker พร้อมทำงานที่ http://${HOST}:${PORT}`);
  console.log(
    ws
      ? `   พบ Chrome ของผู้ใช้พร้อมเชื่อมต่อทันที (${ws})`
      : `   รอเปิด Allow remote debugging ใน chrome://inspect/#remote-debugging`,
  );
  console.log(`==================================================================`);
});
