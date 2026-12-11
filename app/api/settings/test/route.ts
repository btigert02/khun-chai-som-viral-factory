import { GoogleGenAI } from "@google/genai";
import { verifyFacebookPageConnection } from "@/lib/facebook";
import { fail, ok, readJson } from "@/lib/http";
import { getCurrentEffectiveSettings } from "@/lib/user-settings";
import { getActiveServerSession } from "@/lib/users";
import { errorMessage } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const session = await getActiveServerSession();
    if (!session) return fail("กรุณาเข้าสู่ระบบด้วยบัญชี Google ก่อนใช้งาน", 401);

    const body = await readJson<{
      target?: "gemini" | "apify" | "facebook";
      gemini_api_key?: string;
      apify_api_token?: string;
      fb_page_id?: string;
      fb_page_access_token?: string;
    }>(req);

    const eff = await getCurrentEffectiveSettings(session);

    if (body.target === "gemini") {
      const key = body.gemini_api_key?.trim() || eff.geminiApiKey;
      if (!key) {
        return ok({ ok: false, message: "ยังไม่ได้กรอก Gemini API Key" });
      }
      const ai = new GoogleGenAI({ apiKey: key });
      const res = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: "ตอบคำว่า OK สั้นๆ 1 คำ",
        config: { abortSignal: AbortSignal.timeout(12_000) },
      }).catch(async () => {
        return ai.models.generateContent({
          model: "gemini-flash-latest",
          contents: "ตอบคำว่า OK สั้นๆ 1 คำ",
          config: { abortSignal: AbortSignal.timeout(12_000) },
        });
      });
      return ok({
        ok: Boolean(res.text),
        message: `เชื่อมต่อ Google Gemini สำเร็จ! พร้อมวิเคราะห์คลิปไวรัลและเขียนบท 15 วินาที`,
      });
    }

    if (body.target === "apify") {
      const token = body.apify_api_token?.trim() || eff.apifyApiToken;
      if (!token) {
        return ok({ ok: false, message: "ยังไม่ได้กรอก Apify API Token" });
      }
      const r = await fetch(`https://api.apify.com/v2/users/me?token=${encodeURIComponent(token)}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      });
      if (!r.ok) {
        return ok({ ok: false, message: `Apify ปฏิเสธโทเค็น (HTTP ${r.status}) กรุณาตรวจสอบคีย์อีกครั้ง` });
      }
      const info = (await r.json()) as { data?: { username?: string; plan?: { id?: string } } };
      return ok({
        ok: true,
        message: `เชื่อมต่อบัญชี Apify "${info.data?.username ?? "สำเร็จ"}" เรียบร้อย! พร้อมดึง Reels ไวรัล`,
      });
    }

    if (body.target === "facebook") {
      const pageId = body.fb_page_id?.trim() || eff.fbPageId;
      const token = body.fb_page_access_token?.trim() || eff.fbPageAccessToken;
      const fb = await verifyFacebookPageConnection(pageId, token);
      return ok({
        ok: fb.ok,
        message: fb.ok
          ? `เชื่อมต่อเพจ "${fb.pageName}" (${fb.pageId}) สำเร็จ! ${fb.isNeverExpiring ? "โทเค็นแบบถาวร (ไม่มีวันหมดอายุ)" : ""}`
          : fb.errorMessage || fb.warnings[0] || "เชื่อมต่อเพจ Facebook ไม่สำเร็จ",
        detail: fb,
      });
    }

    return fail("ต้องระบุ target เป็น gemini, apify หรือ facebook", 400);
  } catch (e) {
    return ok({ ok: false, message: `ทดสอบไม่สำเร็จ: ${errorMessage(e)}` });
  }
}
