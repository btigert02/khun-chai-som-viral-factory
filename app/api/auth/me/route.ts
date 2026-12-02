import { ok } from "@/lib/http";
import { getActiveServerSession, getConfiguredGoogleClientId, OWNER_EMAIL } from "@/lib/users";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/auth/me — อ่านข้อมูลบัญชีผู้ใช้ที่ล็อกอินอยู่และสถานะ Google Client ID */
export async function GET() {
  const [user, googleClientId] = await Promise.all([
    getActiveServerSession().catch(() => null),
    getConfiguredGoogleClientId().catch(() => null),
  ]);
  return ok({
    user,
    googleClientId,
    ownerEmail: OWNER_EMAIL,
  });
}
