import { fail, ok } from "@/lib/http";
import { errorMessage } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

function workerBaseUrl(): string {
  return (process.env.FLOW_WRAPPER_ENDPOINT || "http://127.0.0.1:4100").replace(/\/$/, "");
}

/** POST /api/flow-worker/connect — สั่งเปิด/ดึงหน้าต่าง Chrome ของโรงงานขึ้นมาด้านหน้า (และพาไปหน้าล็อกอิน Google Flow ถ้าระบุ openLogin) */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const res = await fetch(`${workerBaseUrl()}/connect`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(95_000),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      chromeConnected?: boolean;
      cdpEndpoint?: string;
      error?: string;
    };
    if (!res.ok || !data.chromeConnected) {
      return fail(data.error || "เชื่อมต่อ Chrome ไม่สำเร็จ", 502);
    }
    return ok(data);
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}
