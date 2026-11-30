import { fail, ok, UUID_RE } from "@/lib/http";
import { publishSlot } from "@/lib/publisher";
import { errorMessage } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** POST /api/schedule/slots/[id]/publish — โพสต์ทันที (Test Publish) / Retry สล็อตที่ล้มเหลว */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!UUID_RE.test(id)) return fail("id ไม่ถูกต้อง");
    const outcome = await publishSlot(id, { force: true });
    if (outcome.status === "FAILED") return fail(outcome.message, 502);
    if (outcome.status === "SKIPPED") return fail(outcome.message, 409);
    return ok({ outcome });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}
