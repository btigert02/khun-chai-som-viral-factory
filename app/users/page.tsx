import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-parts";
import { UserManager } from "@/components/users/user-manager";
import { getScheduleConfig } from "@/lib/config";
import { getActiveServerSession, getConfiguredGoogleClientId, listAppUsers, OWNER_EMAIL } from "@/lib/users";

export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const session = await getActiveServerSession();
  if (!session) {
    redirect("/login?revoked=1&next=/users");
  }

  const [config, usersData, googleClientId] = await Promise.all([
    getScheduleConfig().catch(() => ({ timezone: "Asia/Bangkok" })),
    session.role === "ADMIN"
      ? listAppUsers()
      : Promise.resolve({ users: [], storageMode: "PRIVATE_STORAGE" as const }),
    session.role === "ADMIN" ? getConfiguredGoogleClientId() : Promise.resolve(null),
  ]);

  return (
    <>
      <PageHeader
        title="จัดการบัญชีผู้ใช้ & การเชื่อมต่อ Google"
        description="ดูข้อมูลบัญชีที่เชื่อมกับ Google กำหนดสิทธิ์ผู้ดูแลระบบ (Admin) / สมาชิก (Member) และควบคุมการเข้าใช้งาน"
      />
      <UserManager
        currentUser={session}
        initialUsers={usersData.users}
        storageMode={usersData.storageMode}
        initialClientId={googleClientId}
        ownerEmail={OWNER_EMAIL}
        timezone={config.timezone}
      />
    </>
  );
}
