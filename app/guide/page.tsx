import { redirect } from "next/navigation";
import { UserGuide } from "@/components/guide/user-guide";
import { PageHeader } from "@/components/page-parts";
import { getActiveServerSession } from "@/lib/users";

export const dynamic = "force-dynamic";

export default async function GuidePage() {
  const session = await getActiveServerSession();
  if (!session) {
    redirect("/login?revoked=1&next=/guide");
  }

  return (
    <>
      <PageHeader
        title="คู่มือการใช้งาน & การตั้งค่าระบบ"
        description="คำแนะนำทีละขั้นตั้งแต่การผูกคีย์ส่วนตัว เชื่อมต่อ Local Flow Worker 1080p ไปจนถึงการตั้งเวลาโพสต์อัตโนมัติ"
      />
      <UserGuide />
    </>
  );
}
