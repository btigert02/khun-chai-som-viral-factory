import { fail, ok, readJson, UUID_RE } from "@/lib/http";
import { assignNextAvailableSlot } from "@/lib/scheduler";
import { errorMessage } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** POST /api/schedule/auto-assign — จัดคลิปลงสล็อตว่างถัดไป + อัปโหลดไปตั้งเวลารอไว้บนเพจ Facebook ทันที */
export async function POST(req: Request) {
  try {
    const { production_id } = await readJson<{ production_id?: string }>(req);
    if (!production_id || !UUID_RE.test(production_id)) return fail("ต้องระบุ production_id ให้ถูกต้อง");
    const slot = await assignNextAvailableSlot(production_id);
    return ok({ slot });
  } catch (e) {
    return fail(errorMessage(e), 400);
  }
}
