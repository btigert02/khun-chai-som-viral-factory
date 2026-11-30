import { fail, ok, readJson, UUID_RE } from "@/lib/http";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import type { CandidateStatus } from "@/lib/types";
import { errorMessage } from "@/lib/utils";

export const dynamic = "force-dynamic";

const ALLOWED: CandidateStatus[] = ["NEW", "SKIPPED", "ADAPTED"];

/** PATCH /api/candidates/[id] — ข้าม/กู้คืนคลิปไวรัล */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!UUID_RE.test(id)) return fail("id ไม่ถูกต้อง");
    const { status } = await readJson<{ status?: CandidateStatus }>(req);
    if (!status || !ALLOWED.includes(status)) return fail("status ไม่ถูกต้อง");

    const { data, error } = await getSupabaseAdmin()
      .from("viral_candidates")
      .update({ status })
      .eq("id", id)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return ok({ candidate: data });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}
