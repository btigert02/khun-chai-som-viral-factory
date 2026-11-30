import { getScheduleConfig } from "@/lib/config";
import { verifyFacebookPageConnection } from "@/lib/facebook";
import { fail, ok } from "@/lib/http";
import { errorMessage } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handleVerify() {
  try {
    let configPageId: string | null = null;
    try {
      const cfg = await getScheduleConfig();
      configPageId = cfg.page_id;
    } catch {
      // หากยังไม่ได้รัน SQL migration ให้ยังทดสอบจาก .env.local ได้ตามปกติ
    }
    const pageId = process.env.FB_PAGE_ID?.trim() || configPageId;
    const accessToken = process.env.FB_PAGE_ACCESS_TOKEN?.trim() || null;
    const result = await verifyFacebookPageConnection(pageId, accessToken);
    return ok(result);
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}

/** GET / POST /api/facebook/verify — ทดสอบการเชื่อมต่อ Facebook Page + ตรวจสอบวันหมดอายุและสิทธิ์ */
export async function GET() {
  return handleVerify();
}

export async function POST() {
  return handleVerify();
}
