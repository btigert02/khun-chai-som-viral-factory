"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Ban,
  CheckCircle2,
  Copy,
  Crown,
  Database,
  KeyRound,
  Loader2,
  LogOut,
  Shield,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CoverImage } from "@/components/ui/cover-image";
import { Input, Label, NativeSelect } from "@/components/ui/input";
import { apiFetch, copyToClipboard } from "@/lib/api-client";
import { formatThaiDateTime } from "@/lib/time";
import type { AppUser, SessionUser, UserRole } from "@/lib/types";
import { errorMessage } from "@/lib/utils";

interface Props {
  currentUser: SessionUser;
  initialUsers: AppUser[];
  storageMode: "DATABASE" | "PRIVATE_STORAGE";
  initialClientId: string | null;
  ownerEmail: string;
  timezone: string;
}

export function UserManager({
  currentUser,
  initialUsers,
  storageMode,
  initialClientId,
  ownerEmail,
  timezone,
}: Props) {
  const router = useRouter();
  const isAdmin = currentUser.role === "ADMIN";

  const [users, setUsers] = useState<AppUser[]>(initialUsers);
  const [newEmail, setNewEmail] = useState("");
  const [newName, setNewName] = useState("");
  const [newRole, setNewRole] = useState<UserRole>("MEMBER");
  const [adding, setAdding] = useState(false);

  const [clientId, setClientId] = useState(initialClientId ?? "");
  const [savingClientId, setSavingClientId] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  async function signOut() {
    setSigningOut(true);
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
      toast.success("ออกจากระบบเรียบร้อยแล้ว");
      router.replace("/login");
      router.refresh();
    } catch (e) {
      toast.error(errorMessage(e));
      setSigningOut(false);
    }
  }

  async function addUser(e: FormEvent) {
    e.preventDefault();
    if (!newEmail.trim()) return;
    setAdding(true);
    try {
      const { user } = await apiFetch<{ user: AppUser }>("/api/users", {
        method: "POST",
        body: JSON.stringify({
          email: newEmail.trim(),
          full_name: newName.trim() || null,
          role: newRole,
        }),
      });
      setUsers((prev) => [user, ...prev]);
      setNewEmail("");
      setNewName("");
      setNewRole("MEMBER");
      toast.success(`เพิ่มบัญชี ${user.email} เรียบร้อยแล้ว`);
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setAdding(false);
    }
  }

  async function changeRole(u: AppUser, role: UserRole) {
    setBusyId(u.id);
    try {
      const { user } = await apiFetch<{ user: AppUser }>(`/api/users/${u.id}`, {
        method: "PATCH",
        body: JSON.stringify({ role }),
      });
      setUsers((prev) => prev.map((x) => (x.id === u.id ? user : x)));
      toast.success(`เปลี่ยนบทบาทของ ${u.email} เป็น ${role === "ADMIN" ? "ผู้ดูแลระบบ" : "สมาชิก"} แล้ว`);
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  async function toggleSuspend(u: AppUser) {
    const nextStatus = u.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
    if (
      nextStatus === "SUSPENDED" &&
      !window.confirm(`ต้องการระงับสิทธิ์การเข้าใช้งานของ "${u.email}" ใช่หรือไม่?`)
    ) {
      return;
    }
    setBusyId(u.id);
    try {
      const { user } = await apiFetch<{ user: AppUser }>(`/api/users/${u.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      setUsers((prev) => prev.map((x) => (x.id === u.id ? user : x)));
      toast.success(
        nextStatus === "SUSPENDED"
          ? `ระงับสิทธิ์บัญชี ${u.email} แล้ว`
          : `ปลดระงับบัญชี ${u.email} ให้กลับมาใช้งานได้แล้ว`,
      );
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  async function removeUser(u: AppUser) {
    if (!window.confirm(`ลบบัญชีผู้ใช้ "${u.email}" ออกจากระบบใช่หรือไม่?`)) return;
    setBusyId(u.id);
    try {
      await apiFetch(`/api/users/${u.id}`, { method: "DELETE" });
      setUsers((prev) => prev.filter((x) => x.id !== u.id));
      toast.success(`ลบบัญชี ${u.email} แล้ว`);
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  async function saveClientIdConfig(e: FormEvent) {
    e.preventDefault();
    setSavingClientId(true);
    try {
      await apiFetch("/api/users", {
        method: "POST",
        body: JSON.stringify({
          action: "set_google_client_id",
          google_client_id: clientId.trim(),
        }),
      });
      toast.success("บันทึก Google Client ID ใหม่เรียบร้อยแล้ว");
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSavingClientId(false);
    }
  }

  async function copyUsersSql() {
    try {
      const { sql } = await apiFetch<{ sql: string }>("/api/users/sql");
      await copyToClipboard(sql);
      toast.success("คัดลอก SQL สร้างตาราง app_users แล้ว");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  const totalAdmins = users.filter((u) => u.role === "ADMIN").length;
  const totalActive = users.filter((u) => u.status === "ACTIVE").length;
  const totalSuspended = users.filter((u) => u.status === "SUSPENDED").length;

  return (
    <div className="grid gap-6">
      {/* ---------- การ์ดข้อมูลบัญชีของคุณเอง ---------- */}
      <Card className="border-primary/40">
        <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="size-14 shrink-0 overflow-hidden rounded-full border-2 border-primary/50 bg-muted">
              <CoverImage src={currentUser.avatar_url} placeholder="🐱" alt={currentUser.full_name || currentUser.email} />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="truncate text-lg font-bold">{currentUser.full_name || currentUser.email}</p>
                <Badge variant={isAdmin ? "velvet" : "secondary"}>
                  {isAdmin ? <Crown className="size-3" aria-hidden="true" /> : <Shield className="size-3" aria-hidden="true" />}
                  {isAdmin ? "ผู้ดูแลระบบ (Admin)" : "สมาชิก (Member)"}
                </Badge>
                <Badge variant="success">
                  <CheckCircle2 className="size-3" aria-hidden="true" /> เชื่อมบัญชี Google แล้ว
                </Badge>
              </div>
              <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground">{currentUser.email}</p>
            </div>
          </div>

          <Button variant="outline" onClick={signOut} disabled={signingOut} className="shrink-0">
            {signingOut ? <Loader2 className="animate-spin" aria-hidden="true" /> : <LogOut aria-hidden="true" />}
            ออกจากระบบ
          </Button>
        </CardContent>
      </Card>

      {!isAdmin ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">สิทธิ์การจัดการบัญชีผู้ใช้</CardTitle>
            <CardDescription>
              บัญชีของคุณอยู่ในระดับสมาชิก (Member) สามารถใช้งานระบบผลิตคลิปไวรัลและตั้งเวลาโพสต์ได้ครบทุกเมนู ส่วนการเพิ่ม/ระงับสิทธิ์ผู้ใช้สงวนไว้สำหรับผู้ดูแลระบบ (Admin) เท่านั้น
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <>
          {/* ---------- สถิติภาพรวมผู้ใช้ ---------- */}
          <section aria-label="สรุปจำนวนบัญชีผู้ใช้" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card className="flex items-center gap-3.5 p-4">
              <div className="velvet-gradient grid size-10 shrink-0 place-items-center rounded-xl text-white">
                <Users className="size-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">บัญชีทั้งหมด</p>
                <p className="text-xl font-bold">{users.length} บัญชี</p>
              </div>
            </Card>

            <Card className="flex items-center gap-3.5 p-4">
              <div className="velvet-gradient grid size-10 shrink-0 place-items-center rounded-xl text-white">
                <Crown className="size-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">ผู้ดูแลระบบ (Admin)</p>
                <p className="text-xl font-bold">{totalAdmins} บัญชี</p>
              </div>
            </Card>

            <Card className="flex items-center gap-3.5 p-4">
              <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-success/15 text-success">
                <UserCheck className="size-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">ใช้งานปกติ</p>
                <p className="text-xl font-bold">{totalActive} บัญชี</p>
              </div>
            </Card>

            <Card className="flex items-center gap-3.5 p-4">
              <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-destructive/15 text-destructive">
                <Ban className="size-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">ระงับสิทธิ์ชั่วคราว</p>
                <p className="text-xl font-bold">{totalSuspended} บัญชี</p>
              </div>
            </Card>
          </section>

          {/* ---------- ฟอร์มเพิ่มอีเมล Google ล่วงหน้า ---------- */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <UserPlus className="size-5 text-primary" aria-hidden="true" />
                เพิ่มบัญชีอีเมล Google ล่วงหน้า
              </CardTitle>
              <CardDescription>
                ทุกคนที่ล็อกอินด้วย Google จะเข้าใช้งานได้อัตโนมัติในฐานะสมาชิก (Member) หรือคุณสามารถเพิ่มอีเมลและตั้งให้เป็น Admin ล่วงหน้าได้ที่นี่
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={addUser} className="grid gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_11rem_auto] md:items-end">
                <div className="grid gap-1.5">
                  <Label htmlFor="new-user-email">อีเมลบัญชี Google</Label>
                  <Input
                    id="new-user-email"
                    type="email"
                    required
                    placeholder="teammate@gmail.com"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    autoComplete="off"
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="new-user-name">ชื่อแสดงผล (ไม่บังคับ)</Label>
                  <Input
                    id="new-user-name"
                    placeholder="เช่น ทีมงานตัดต่อ 1"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="new-user-role">กำหนดบทบาท</Label>
                  <NativeSelect
                    id="new-user-role"
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as UserRole)}
                  >
                    <option value="MEMBER">สมาชิก (Member)</option>
                    <option value="ADMIN">แอดมิน (Admin)</option>
                  </NativeSelect>
                </div>
                <Button type="submit" variant="velvet" disabled={adding || !newEmail.trim()}>
                  {adding ? <Loader2 className="animate-spin" aria-hidden="true" /> : <UserPlus aria-hidden="true" />}
                  เพิ่มบัญชี
                </Button>
              </form>
            </CardContent>
          </Card>

          {/* ---------- ตารางรายชื่อบัญชีผู้ใช้ทั้งหมด (Responsive Table) ---------- */}
          <Card>
            <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">รายชื่อบัญชีผู้ใช้งานทั้งหมด ({users.length})</CardTitle>
                <CardDescription>
                  ปรับเปลี่ยนสิทธิ์ Admin / Member สั่งระงับการเข้าใช้งานชั่วคราว หรือลบบัญชีได้ทันที
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant="outline">
                  <Database className="size-3" aria-hidden="true" />
                  {storageMode === "DATABASE" ? "PostgreSQL (app_users)" : "Supabase Private Vault"}
                </Badge>
                {storageMode === "PRIVATE_STORAGE" ? (
                  <Button type="button" size="sm" variant="ghost" onClick={copyUsersSql}>
                    <Copy className="size-3.5" aria-hidden="true" /> คัดลอก SQL ตาราง
                  </Button>
                ) : null}
              </div>
            </CardHeader>
            <CardContent>
              <div
                tabIndex={0}
                role="region"
                aria-labelledby="users-table-caption"
                className="kcs-table-wrapper rounded-xl border"
              >
                <table className="kcs-users-table text-sm">
                  <caption id="users-table-caption" className="sr-only">
                    ตารางจัดการบัญชีผู้ใช้งานทั้งหมดในระบบ Khun Chai Som Viral Factory
                  </caption>
                  <thead>
                    <tr className="text-left text-xs font-semibold text-muted-foreground">
                      <th scope="col" className="border-b px-4 py-3">
                        บัญชีผู้ใช้ Google
                      </th>
                      <th scope="col" className="border-b px-4 py-3">
                        บทบาท (Role)
                      </th>
                      <th scope="col" className="border-b px-4 py-3">
                        สถานะ
                      </th>
                      <th scope="col" className="border-b px-4 py-3">
                        เข้าใช้ล่าสุด
                      </th>
                      <th scope="col" className="border-b px-4 py-3 text-right">
                        จัดการ
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((u) => {
                      const isSelf = u.id === currentUser.id;
                      const isOwner = u.email.toLowerCase() === ownerEmail.toLowerCase();
                      const rowBusy = busyId === u.id;
                      return (
                        <tr key={u.id} className="hover:bg-muted/30">
                          <th scope="row" className="border-b px-4 py-3 text-left font-normal">
                            <div className="flex items-center gap-3">
                              <div className="size-9 shrink-0 overflow-hidden rounded-full border bg-muted">
                                <CoverImage src={u.avatar_url} placeholder="👤" alt={u.full_name || u.email} />
                              </div>
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="truncate font-semibold text-foreground">
                                    {u.full_name || u.email.split("@")[0]}
                                  </span>
                                  {isOwner ? <Badge variant="velvet">เจ้าของหลัก</Badge> : null}
                                  {isSelf ? <Badge variant="outline">คุณ</Badge> : null}
                                </div>
                                <p className="truncate font-mono text-xs text-muted-foreground">{u.email}</p>
                              </div>
                            </div>
                          </th>

                          <td className="border-b px-4 py-3 whitespace-nowrap">
                            <NativeSelect
                              aria-label={`เปลี่ยนบทบาทของ ${u.email}`}
                              value={u.role}
                              disabled={rowBusy || isOwner}
                              onChange={(e) => void changeRole(u, e.target.value as UserRole)}
                              className="h-8 w-36 text-xs"
                            >
                              <option value="ADMIN">ผู้ดูแลระบบ (Admin)</option>
                              <option value="MEMBER">สมาชิก (Member)</option>
                            </NativeSelect>
                          </td>

                          <td className="border-b px-4 py-3 whitespace-nowrap">
                            {u.status === "ACTIVE" ? (
                              <Badge variant="success">
                                <ShieldCheck className="size-3" aria-hidden="true" /> ใช้งานได้ปกติ
                              </Badge>
                            ) : (
                              <Badge variant="destructive">
                                <Ban className="size-3" aria-hidden="true" /> ระงับสิทธิ์อยู่
                              </Badge>
                            )}
                          </td>

                          <td className="border-b px-4 py-3 whitespace-nowrap text-xs text-muted-foreground">
                            {u.last_login_at ? (
                              <span>
                                {formatThaiDateTime(u.last_login_at, timezone)} ({u.login_count} ครั้ง)
                              </span>
                            ) : (
                              <span>ยังไม่เคยล็อกอิน</span>
                            )}
                          </td>

                          <td className="border-b px-4 py-3 whitespace-nowrap text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                variant={u.status === "ACTIVE" ? "outline" : "velvet"}
                                disabled={rowBusy || isSelf || isOwner}
                                onClick={() => void toggleSuspend(u)}
                              >
                                {rowBusy ? (
                                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                                ) : u.status === "ACTIVE" ? (
                                  <Ban className="size-3.5" aria-hidden="true" />
                                ) : (
                                  <UserCheck className="size-3.5" aria-hidden="true" />
                                )}
                                {u.status === "ACTIVE" ? "ระงับสิทธิ์" : "ปลดระงับ"}
                              </Button>

                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                className="size-8"
                                aria-label={`ลบ ${u.email}`}
                                disabled={rowBusy || isSelf || isOwner}
                                onClick={() => void removeUser(u)}
                              >
                                <Trash2 className="size-4 text-destructive" aria-hidden="true" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          {/* ---------- ตั้งค่า Google OAuth Client ID ---------- */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <KeyRound className="size-4 text-primary" aria-hidden="true" />
                ตั้งค่าการเชื่อมต่อ Google Sign-In (OAuth Client ID)
              </CardTitle>
              <CardDescription>
                รหัส Client ID ที่ใช้สำหรับปุ่มเข้าสู่ระบบด้วยบัญชี Google ทั้งบนเว็บออนไลน์และในเครื่อง
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={saveClientIdConfig} className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="grid flex-1 gap-1.5">
                  <Label htmlFor="cfg-google-cid">Google OAuth Client ID</Label>
                  <Input
                    id="cfg-google-cid"
                    value={clientId}
                    onChange={(e) => setClientId(e.target.value)}
                    placeholder="1234567890-abcdefg.apps.googleusercontent.com"
                    className="font-mono text-xs"
                  />
                </div>
                <Button type="submit" variant="outline" disabled={savingClientId || !clientId.trim()}>
                  {savingClientId ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
                  บันทึก Client ID
                </Button>
              </form>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
