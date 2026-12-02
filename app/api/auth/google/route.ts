import { NextResponse } from "next/server";
import { fail, readJson } from "@/lib/http";
import { setSessionCookie, signSessionToken } from "@/lib/session";
import {
  getConfiguredGoogleClientId,
  OWNER_EMAIL,
  saveGoogleClientId,
  upsertGoogleLoginUser,
  verifyGoogleIdToken,
} from "@/lib/users";
import { errorMessage } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/auth/google — ตรวจ Google ID Token, บันทึกบัญชีผู้ใช้ และออกคุกกี้เซสชัน */
export async function POST(req: Request) {
  try {
    const body = await readJson<{ credential?: string; setupClientId?: string }>(req);
    const credential = body.credential?.trim();
    if (!credential) {
      return fail("ไม่พบข้อมูลยืนยันตัวตนจาก Google (credential)", 400);
    }

    const configuredClientId = await getConfiguredGoogleClientId();
    const candidateClientId = configuredClientId || body.setupClientId?.trim() || "";
    if (!candidateClientId) {
      return fail("ยังไม่ได้ตั้งค่า Google Client ID", 400);
    }

    const profile = await verifyGoogleIdToken(credential, candidateClientId);

    // หากเป็นการตั้งค่า Google Client ID ครั้งแรกบนหน้าเว็บ บังคับว่าต้องล็อกอินด้วยอีเมลเจ้าของระบบหลักเท่านั้นจึงจะบันทึกถาวร
    if (!configuredClientId) {
      if (profile.email.toLowerCase() !== OWNER_EMAIL) {
        return fail(
          `สำหรับการผูก Google Client ID ครั้งแรก กรุณาเข้าสู่ระบบด้วยบัญชีผู้ดูแลหลัก (${OWNER_EMAIL}) ก่อน`,
          403,
        );
      }
      await saveGoogleClientId(candidateClientId, profile.email);
    }

    let appUser;
    try {
      appUser = await upsertGoogleLoginUser(profile);
    } catch (e) {
      return fail(errorMessage(e), 403);
    }

    const sessionToken = await signSessionToken({
      id: appUser.id,
      email: appUser.email,
      full_name: appUser.full_name,
      avatar_url: appUser.avatar_url,
      role: appUser.role,
      status: appUser.status,
    });

    const isHttps =
      req.url.startsWith("https://") ||
      req.headers.get("x-forwarded-proto") === "https";

    const res = NextResponse.json({
      user: {
        id: appUser.id,
        email: appUser.email,
        full_name: appUser.full_name,
        avatar_url: appUser.avatar_url,
        role: appUser.role,
        status: appUser.status,
      },
    });
    setSessionCookie(res, sessionToken, isHttps);
    return res;
  } catch (e) {
    return fail(errorMessage(e), 401);
  }
}
