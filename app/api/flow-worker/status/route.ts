import { ok } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function workerBaseUrl(): string {
  return (process.env.FLOW_WRAPPER_ENDPOINT || "http://127.0.0.1:4100").replace(/\/$/, "");
}

/** GET /api/flow-worker/status — เช็กว่า Local Flow Worker (พอร์ต 4100) และ Chrome CDP พร้อมทำงานหรือไม่ */
export async function GET() {
  const base = workerBaseUrl();
  try {
    const res = await fetch(`${base}/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      return ok({ workerOnline: false, chromeConnected: false, workerUrl: base, error: `HTTP ${res.status}` });
    }
    const data = (await res.json()) as {
      chromeConnected?: boolean;
      googleLoggedIn?: boolean;
      needsLogin?: boolean;
      currentUrl?: string | null;
      hasPortFile?: boolean;
      cdpEndpoint?: string | null;
      chromeError?: string | null;
      activeJobId?: string | null;
      queueLength?: number;
    };
    return ok({
      workerOnline: true,
      chromeConnected: Boolean(data.chromeConnected),
      googleLoggedIn: Boolean(data.googleLoggedIn),
      needsLogin: Boolean(data.needsLogin),
      currentUrl: data.currentUrl ?? null,
      hasPortFile: Boolean(data.hasPortFile),
      cdpEndpoint: data.cdpEndpoint ?? null,
      chromeError: data.chromeError ?? null,
      activeJobId: data.activeJobId ?? null,
      queueLength: data.queueLength ?? 0,
      workerUrl: base,
    });
  } catch {
    return ok({
      workerOnline: false,
      chromeConnected: false,
      workerUrl: base,
      error: "ยังไม่ได้เปิดรัน Local Flow Worker (npm run flow-worker)",
    });
  }
}
