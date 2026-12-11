import { verifyFacebookPageConnection } from "@/lib/facebook";
import { fail, ok, readJson } from "@/lib/http";
import { getCurrentEffectiveSettings } from "@/lib/user-settings";
import { errorMessage } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handleVerify(req?: Request) {
  try {
    const eff = await getCurrentEffectiveSettings();
    let customPageId: string | null = null;
    let customToken: string | null = null;
    if (req && req.method === "POST") {
      const body = await readJson<{ fb_page_id?: string; fb_page_access_token?: string }>(req).catch(() => ({
        fb_page_id: undefined,
        fb_page_access_token: undefined,
      }));
      if (typeof body.fb_page_id === "string" && body.fb_page_id.trim()) {
        customPageId = body.fb_page_id.trim();
      }
      if (typeof body.fb_page_access_token === "string" && body.fb_page_access_token.trim()) {
        customToken = body.fb_page_access_token.trim();
      }
    }

    const pageId = customPageId || eff.fbPageId;
    const accessToken = customToken || eff.fbPageAccessToken;
    const result = await verifyFacebookPageConnection(pageId, accessToken);
    if (!result.ok && (!pageId || !accessToken)) {
      result.errorMessage =
        "ยังไม่ได้ผูก Facebook Page ID หรือ Page Access Token สำหรับบัญชีของคุณ — ตั้งค่าได้ที่เมนู 'ตั้งค่าส่วนตัว' (/settings)";
    }
    return ok(result);
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}

/** GET / POST /api/facebook/verify — ทดสอบการเชื่อมต่อ Facebook Page รายบุคคล + ตรวจสอบวันหมดอายุและสิทธิ์ */
export async function GET() {
  return handleVerify();
}

export async function POST(req: Request) {
  return handleVerify(req);
}
