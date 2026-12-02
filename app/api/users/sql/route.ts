import fs from "node:fs/promises";
import path from "node:path";
import { fail, ok } from "@/lib/http";
import { getActiveServerSession } from "@/lib/users";
import { errorMessage } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/users/sql — คืนสคริปต์ SQL สร้างตาราง public.app_users */
export async function GET() {
  try {
    const session = await getActiveServerSession();
    if (!session || session.role !== "ADMIN") return fail("เฉพาะผู้ดูแลระบบเท่านั้น", 403);
    const sqlPath = path.join(process.cwd(), "supabase", "migrations", "002_add_app_users.sql");
    const sql = await fs.readFile(sqlPath, "utf8");
    return ok({ sql });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}
