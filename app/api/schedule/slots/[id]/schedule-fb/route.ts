import { fail, ok, UUID_RE } from "@/lib/http";
import { scheduleSlotOnFacebook } from "@/lib/publisher";
import { errorMessage } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** POST /api/schedule/slots/[id]/schedule-fb — ส่งคลิปในสล็อตขึ้นไปตั้งเวลารอไว้บนเพจ Facebook โดยตรง */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!UUID_RE.test(id)) return fail("id ไม่ถูกต้อง");
    const slot = await scheduleSlotOnFacebook(id);
    return ok({ slot });
  } catch (e) {
    return fail(errorMessage(e), 502);
  }
}
