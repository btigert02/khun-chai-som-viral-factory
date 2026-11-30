import { readFile } from "fs/promises";
import { join } from "path";
import { fail, ok } from "@/lib/http";
import { errorMessage } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const sql = await readFile(join(process.cwd(), "supabase", "migrations", "001_init_khun_chai_som.sql"), "utf8");
    return ok({ sql });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}
