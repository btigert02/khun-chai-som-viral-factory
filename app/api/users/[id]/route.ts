import { fail, ok, readJson } from "@/lib/http";
import type { UserRole, UserStatus } from "@/lib/types";
import { deleteAppUser, getActiveServerSession, updateAppUser } from "@/lib/users";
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

/** PATCH /api/users/[id] — เปลี่ยนสิทธิ์ (ADMIN/MEMBER) หรือระงับ/ปลดระงับบัญชีผู้ใช้ */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAdmin();
    if (auth.error || !auth.session) return auth.error!;
    const { id } = await params;

    const body = await readJson<{
      role?: UserRole;
      status?: UserStatus;
      full_name?: string | null;
    }>(req);

    const patch: { role?: UserRole; status?: UserStatus; full_name?: string | null } = {};
    if (body.role === "ADMIN" || body.role === "MEMBER") patch.role = body.role;
    if (body.status === "ACTIVE" || body.status === "SUSPENDED") patch.status = body.status;
    if (body.full_name !== undefined) patch.full_name = body.full_name;

    const user = await updateAppUser(id, patch, auth.session.id);
    return ok({ user });
  } catch (e) {
    return fail(errorMessage(e), 400);
  }
}

/** DELETE /api/users/[id] — ลบบัญชีผู้ใช้ออกจากระบบ */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAdmin();
    if (auth.error || !auth.session) return auth.error!;
    const { id } = await params;

    await deleteAppUser(id, auth.session.id);
    return ok({ deleted: true });
  } catch (e) {
    return fail(errorMessage(e), 400);
  }
}
