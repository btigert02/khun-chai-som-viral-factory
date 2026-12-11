import { fail, ok, readJson } from "@/lib/http";
import { TIME_RE } from "@/lib/time";
import {
  getCurrentEffectiveSettings,
  toPublicUserSettings,
  updateUserSettingsForEmail,
  type UpdateUserSettingsPatch,
} from "@/lib/user-settings";
import { getActiveServerSession } from "@/lib/users";
import { errorMessage } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await getActiveServerSession();
    if (!session) return fail("กรุณาเข้าสู่ระบบด้วยบัญชี Google ก่อนใช้งาน", 401);
    const eff = await getCurrentEffectiveSettings(session);
    return ok({ settings: toPublicUserSettings(eff) });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}

export async function PUT(req: Request) {
  try {
    const session = await getActiveServerSession();
    if (!session) return fail("กรุณาเข้าสู่ระบบด้วยบัญชี Google ก่อนใช้งาน", 401);

    const body = await readJson<UpdateUserSettingsPatch>(req);

    if (Array.isArray(body.active_slots)) {
      if (body.active_slots.some((s) => typeof s !== "string" || !TIME_RE.test(s.trim()))) {
        return fail("เวลาโพสต์ต้องอยู่ในรูปแบบ HH:mm เช่น 07:00, 11:00, 18:00", 400);
      }
      if (body.active_slots.length < 1 || body.active_slots.length > 3) {
        return fail("ตั้งเวลาโพสต์ได้ 1 ถึง 3 เวลาต่อวัน", 400);
      }
    }

    if (body.flow_worker_url && !/^https?:\/\//i.test(body.flow_worker_url.trim())) {
      return fail("URL ของ Local Flow Worker ต้องขึ้นต้นด้วย http:// หรือ https://", 400);
    }

    const updated = await updateUserSettingsForEmail(session.email, body);
    return ok({ settings: toPublicUserSettings(updated) });
  } catch (e) {
    return fail(errorMessage(e), 500);
  }
}
