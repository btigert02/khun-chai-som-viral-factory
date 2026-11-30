import { getScheduleConfig } from "@/lib/config";
import { MAX_SLOTS_PER_DAY } from "@/lib/constants";
import { fail, ok, readJson } from "@/lib/http";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { normalizeSlots, TIME_RE } from "@/lib/time";
import { errorMessage } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return ok({ config: await getScheduleConfig() });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}

/** PUT /api/schedule/config — แก้เวลาโพสต์ (1-3 สล็อต), โควตา/วัน, รายชื่อเพจ IG ต้นทาง */
export async function PUT(req: Request) {
  try {
    const body = await readJson<{
      active_slots?: unknown;
      max_per_day?: unknown;
      target_ig_sources?: unknown;
      page_id?: unknown;
    }>(req);
    const current = await getScheduleConfig();
    const update: Record<string, unknown> = {};

    let slots = normalizeSlots(current.active_slots);
    if (body.active_slots !== undefined) {
      if (!Array.isArray(body.active_slots)) return fail("active_slots ต้องเป็น array");
      const raw = body.active_slots.filter((s): s is string => typeof s === "string");
      if (raw.some((s) => !TIME_RE.test(s.trim()))) return fail("รูปแบบเวลาต้องเป็น HH:mm");
      if (raw.length > MAX_SLOTS_PER_DAY) return fail("ตั้งเวลาโพสต์ได้สูงสุด 3 เวลาต่อวันเท่านั้น");
      slots = normalizeSlots(raw);
      if (slots.length < 1) return fail("ต้องมีเวลาโพสต์อย่างน้อย 1 เวลา");
      if (slots.length !== raw.length) return fail("ห้ามตั้งเวลาซ้ำกัน");
      update.active_slots = slots;
    }

    if (body.max_per_day !== undefined || update.active_slots) {
      const requested = body.max_per_day !== undefined ? Number(body.max_per_day) : current.max_per_day;
      if (!Number.isInteger(requested) || requested < 1 || requested > MAX_SLOTS_PER_DAY) {
        return fail("จำนวนโพสต์ต่อวันต้องอยู่ระหว่าง 1-3");
      }
      update.max_per_day = Math.min(requested, slots.length);
    }

    if (body.target_ig_sources !== undefined) {
      if (!Array.isArray(body.target_ig_sources)) return fail("target_ig_sources ต้องเป็น array");
      update.target_ig_sources = Array.from(
        new Set(
          body.target_ig_sources
            .filter((s): s is string => typeof s === "string")
            .map((s) => s.trim())
            .filter(Boolean),
        ),
      ).slice(0, 30);
    }

    if (body.page_id !== undefined) {
      update.page_id = typeof body.page_id === "string" && body.page_id.trim() ? body.page_id.trim() : null;
    }

    if (!Object.keys(update).length) return ok({ config: current });

    const { data, error } = await getSupabaseAdmin()
      .from("schedule_config")
      .update(update)
      .eq("id", current.id)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return ok({ config: data });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}
