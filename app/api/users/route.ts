import { fail, ok, readJson } from "@/lib/http";
import type { UserRole } from "@/lib/types";
import {
  createPreApprovedUser,
  getActiveServerSession,
  getConfiguredGoogleClientId,
  listAppUsers,
  OWNER_EMAIL,
  saveGoogleClientId,
} from "@/lib/users";
import { errorMessage } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function requireAdmin() {
  const session = await getActiveServerSession();
  if (!session) return { error: fail("กรุณาเข้าสู่ระบบก่อนใช้งาน", 401), session: null };
  if (session.role !== "ADMIN") {
    return { error: fail("เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่จัดการบัญชีผู้ใช้ได้", 403), session: null };
  }
  return { error: null, session };
}

/** GET /api/users — รายชื่อบัญชีผู้ใช้ทั้งหมด (เฉพาะ Admin) */
export async function GET() {
  try {
    const auth = await requireAdmin();
    if (auth.error) return auth.error;

    const [{ users, storageMode }, googleClientId] = await Promise.all([
      listAppUsers(),
      getConfiguredGoogleClientId(),
    ]);
    return ok({
      users,
      storageMode,
      googleClientId,
      ownerEmail: OWNER_EMAIL,
    });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}

/** POST /api/users — เพิ่มบัญชีอีเมล Google ล่วงหน้า หรืออัปเดต Google Client ID */
export async function POST(req: Request) {
  try {
    const auth = await requireAdmin();
    if (auth.error || !auth.session) return auth.error!;

    const body = await readJson<{
      action?: string;
      email?: string;
      full_name?: string;
      role?: UserRole;
      google_client_id?: string;
    }>(req);

    if (body.action === "set_google_client_id") {
      if (!body.google_client_id?.trim()) return fail("กรุณาระบุ Google Client ID");
      await saveGoogleClientId(body.google_client_id, auth.session.email);
      return ok({ googleClientId: body.google_client_id.trim() });
    }

    if (!body.email?.trim()) return fail("กรุณาระบุอีเมลบัญชี Google");
    const created = await createPreApprovedUser({
      email: body.email,
      full_name: body.full_name,
      role: body.role === "ADMIN" ? "ADMIN" : "MEMBER",
    });
    return ok({ user: created }, 201);
  } catch (e) {
    return fail(errorMessage(e), 400);
  }
}
