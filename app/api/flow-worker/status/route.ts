import { ok } from "@/lib/http";
import { getCurrentEffectiveSettings } from "@/lib/user-settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isLoopbackUrl(url: string): boolean {
  try {
    const u = new URL(url);
    const h = u.hostname.toLowerCase();
    return h === "127.0.0.1" || h === "localhost" || h === "[::1]" || h.endsWith(".localhost");
  } catch {
    return true;
  }
}

/** GET /api/flow-worker/status — เช็กว่า Local Flow Worker (พอร์ต 4100) และ Chrome CDP พร้อมทำงานหรือไม่ */
export async function GET() {
  const eff = await getCurrentEffectiveSettings().catch(() => null);
  const base = (
    eff?.flowWorkerUrl ||
    process.env.FLOW_WRAPPER_ENDPOINT ||
    "http://127.0.0.1:4100"
  ).replace(/\/$/, "");

  // บน Vercel Serverless ไม่สามารถยิงเข้า 127.0.0.1 ในเครื่องผู้ใช้ได้ ต้องให้เบราว์เซอร์เชื่อมตรงแทน
  if (process.env.VERCEL && isLoopbackUrl(base)) {
    return ok({
      workerOnline: false,
      chromeConnected: false,
      workerUrl: base,
      requiresBrowserDirect: true,
    });
  }

  try {
    const res = await fetch(`${base}/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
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
