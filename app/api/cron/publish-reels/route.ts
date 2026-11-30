import { fail, ok } from "@/lib/http";
import { runDuePublishes } from "@/lib/publisher";
import { errorMessage } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * GET /api/cron/publish-reels — เรียกโดย Vercel Cron ทุก 5 นาที
 * Vercel ส่ง Header `Authorization: Bearer ${CRON_SECRET}` ให้อัตโนมัติเมื่อมีตัวแปร CRON_SECRET
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return fail("Unauthorized", 401);
  }
  try {
    const results = await runDuePublishes();
    return ok({
      processed: results.length,
      published: results.filter((r) => r.status === "PUBLISHED").length,
      failed: results.filter((r) => r.status === "FAILED").length,
      results,
    });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}
