import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-parts";
import { UserSettingsForm } from "@/components/settings/user-settings-form";
import { getCurrentEffectiveSettings, toPublicUserSettings } from "@/lib/user-settings";
import { getActiveServerSession } from "@/lib/users";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const session = await getActiveServerSession();
  if (!session) {
    redirect("/login?revoked=1&next=/settings");
  }

  const eff = await getCurrentEffectiveSettings(session);
  const publicSettings = toPublicUserSettings(eff);

  return (
    <>
      <PageHeader
        title="ตั้งค่าส่วนตัว & การเชื่อมต่อ API"
        description="จัดการคีย์ Gemini, Apify, เพจ Facebook, ตารางเวลาปล่อยคลิป และ Local Flow Worker แยกตามบัญชีผู้ใช้แต่ละคน"
      />
      <UserSettingsForm initialSettings={publicSettings} />
    </>
  );
}
