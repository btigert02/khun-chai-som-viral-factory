import "server-only";
import crypto from "node:crypto";
import { cookies } from "next/headers";
import { extractTokenFromCookieStore, verifySessionToken } from "./session";
import { getSupabaseAdmin } from "./supabase/server";
import type { AppUser, SessionUser, UserRole, UserStatus } from "./types";

export const OWNER_EMAIL = (process.env.ADMIN_OWNER_EMAIL || "btigert02@gmail.com").trim().toLowerCase();
const PRIVATE_AUTH_BUCKET = "system-auth";
const USERS_JSON_PATH = "users.json";
const AUTH_CONFIG_PATH = "auth-config.json";

interface PrivateAuthConfig {
  google_client_id: string | null;
  locked_by_email: string | null;
  updated_at: string;
}

interface GoogleTokenInfo {
  iss?: string;
  aud?: string;
  sub?: string;
  email?: string;
  email_verified?: string | boolean;
  name?: string;
  picture?: string;
  exp?: string | number;
  error_description?: string;
}

let ensuredBucketPromise: Promise<void> | null = null;

async function ensurePrivateAuthBucket(): Promise<void> {
  if (!ensuredBucketPromise) {
    ensuredBucketPromise = (async () => {
      const sb = getSupabaseAdmin();
      const { data: buckets } = await sb.storage.listBuckets();
      const exists = buckets?.some((b) => b.name === PRIVATE_AUTH_BUCKET);
      if (!exists) {
        await sb.storage.createBucket(PRIVATE_AUTH_BUCKET, {
          public: false,
          fileSizeLimit: 5 * 1024 * 1024,
        });
      }
    })().catch((e) => {
      ensuredBucketPromise = null;
      throw e;
    });
  }
  return ensuredBucketPromise;
}

async function readPrivateJson<T>(filePath: string, fallback: T): Promise<T> {
  await ensurePrivateAuthBucket();
  const { data, error } = await getSupabaseAdmin().storage.from(PRIVATE_AUTH_BUCKET).download(filePath);
  if (error || !data) return fallback;
  try {
    return JSON.parse(await data.text()) as T;
  } catch {
    return fallback;
  }
}

async function writePrivateJson(filePath: string, value: unknown): Promise<void> {
  await ensurePrivateAuthBucket();
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: "application/json" });
  const { error } = await getSupabaseAdmin()
    .storage.from(PRIVATE_AUTH_BUCKET)
    .upload(filePath, blob, { contentType: "application/json", upsert: true });
  if (error) throw new Error(`บันทึกข้อมูลระบบยืนยันตัวตนไม่สำเร็จ: ${error.message}`);
}

/** อ่าน Google Client ID จาก Env หรือค่าที่แอดมินตั้งไว้ในระบบ */
export async function getConfiguredGoogleClientId(): Promise<string | null> {
  const fromEnv = (process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID || "").trim();
  if (fromEnv) return fromEnv;
  const cfg = await readPrivateJson<PrivateAuthConfig | null>(AUTH_CONFIG_PATH, null);
  return cfg?.google_client_id?.trim() || null;
}

export async function saveGoogleClientId(clientId: string, actorEmail: string): Promise<void> {
  const clean = clientId.trim();
  if (!clean.endsWith(".apps.googleusercontent.com")) {
    throw new Error("รูปแบบ Google Client ID ไม่ถูกต้อง (ต้องลงท้ายด้วย .apps.googleusercontent.com)");
  }
  await writePrivateJson(AUTH_CONFIG_PATH, {
    google_client_id: clean,
    locked_by_email: actorEmail.toLowerCase(),
    updated_at: new Date().toISOString(),
  } satisfies PrivateAuthConfig);
}

/** ตรวจสอบความถูกต้องและลายเซ็นของ Google ID Token กับเซิร์ฟเวอร์ Google โดยตรง */
export async function verifyGoogleIdToken(
  idToken: string,
  expectedClientId: string,
): Promise<{ sub: string; email: string; name: string | null; picture: string | null }> {
  const res = await fetch(
    `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`,
    { cache: "no-store", signal: AbortSignal.timeout(10_000) },
  );
  const info = (await res.json().catch(() => ({}))) as GoogleTokenInfo;
  if (!res.ok) {
    throw new Error(`โทเค็น Google ไม่ถูกต้องหรือหมดอายุ (${info.error_description || `HTTP ${res.status}`})`);
  }

  if (info.iss !== "https://accounts.google.com" && info.iss !== "accounts.google.com") {
    throw new Error("Issuer ของโทเค็นไม่ใช่ Google Accounts");
  }
  if (info.aud !== expectedClientId) {
    throw new Error("Google Client ID ของโทเค็นไม่ตรงกับที่ตั้งค่าไว้ในระบบ");
  }
  const exp = Number(info.exp || 0);
  if (!exp || exp * 1000 <= Date.now()) {
    throw new Error("โทเค็นการเข้าสู่ระบบหมดอายุแล้ว กรุณากดเข้าสู่ระบบใหม่อีกครั้ง");
  }
  const verified = info.email_verified === true || info.email_verified === "true";
  if (!verified || !info.email || !info.sub) {
    throw new Error("บัญชี Google นี้ยังไม่ได้ยืนยันอีเมล");
  }

  return {
    sub: info.sub,
    email: info.email.trim().toLowerCase(),
    name: info.name?.trim() || null,
    picture: info.picture?.trim() || null,
  };
}

function isMissingTableError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return err.code === "PGRST205" || err.code === "42P01" || /app_users/i.test(err.message || "");
}

function sortUsers(list: AppUser[]): AppUser[] {
  return [...list].sort((a, b) => {
    if (a.role !== b.role) return a.role === "ADMIN" ? -1 : 1;
    const ta = a.last_login_at || a.created_at || "";
    const tb = b.last_login_at || b.created_at || "";
    return tb.localeCompare(ta);
  });
}

export async function listAppUsers(): Promise<{
  users: AppUser[];
  storageMode: "DATABASE" | "PRIVATE_STORAGE";
}> {
  const sb = getSupabaseAdmin();
  const { data, error } = await sb.from("app_users").select("*");
  if (!error && data) {
    return { users: sortUsers(data as AppUser[]), storageMode: "DATABASE" };
  }
  if (!isMissingTableError(error)) {
    throw new Error(error?.message || "อ่านรายชื่อผู้ใช้ไม่สำเร็จ");
  }
  const fallbackUsers = await readPrivateJson<AppUser[]>(USERS_JSON_PATH, []);
  return { users: sortUsers(fallbackUsers), storageMode: "PRIVATE_STORAGE" };
}

export async function findAppUserById(id: string): Promise<AppUser | null> {
  const { users } = await listAppUsers();
  return users.find((u) => u.id === id) ?? null;
}

/** บันทึกหรืออัปเดตผู้ใช้เมื่อล็อกอินผ่านบัญชี Google สำเร็จ */
export async function upsertGoogleLoginUser(profile: {
  sub: string;
  email: string;
  name: string | null;
  picture: string | null;
}): Promise<AppUser> {
  const email = profile.email.trim().toLowerCase();
  const nowIso = new Date().toISOString();
  const { users, storageMode } = await listAppUsers();

  const existing = users.find((u) => u.email.toLowerCase() === email);
  const isOwner = email === OWNER_EMAIL;

  if (existing) {
    if (existing.status === "SUSPENDED" && !isOwner) {
      throw new Error("บัญชีผู้ใช้นี้ถูกระงับสิทธิ์การเข้าใช้งาน กรุณาติดต่อผู้ดูแลระบบ (Admin)");
    }

    const nextRole: UserRole = isOwner ? "ADMIN" : existing.role;
    const nextStatus: UserStatus = isOwner ? "ACTIVE" : existing.status;
    const updated: AppUser = {
      ...existing,
      full_name: profile.name || existing.full_name,
      avatar_url: profile.picture || existing.avatar_url,
      google_sub: profile.sub,
      role: nextRole,
      status: nextStatus,
      login_count: (existing.login_count || 0) + 1,
      last_login_at: nowIso,
    };

    if (storageMode === "DATABASE") {
      const { data, error } = await getSupabaseAdmin()
        .from("app_users")
        .update({
          full_name: updated.full_name,
          avatar_url: updated.avatar_url,
          google_sub: updated.google_sub,
          role: updated.role,
          status: updated.status,
          login_count: updated.login_count,
          last_login_at: updated.last_login_at,
        })
        .eq("id", existing.id)
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      return data as AppUser;
    }

    const nextList = users.map((u) => (u.id === existing.id ? updated : u));
    await writePrivateJson(USERS_JSON_PATH, nextList);
    return updated;
  }

  // ผู้ใช้ใหม่ล็อกอินด้วย Google ครั้งแรก -> อนุญาตเข้าใช้งานทันที (คนแรกสุดหรือเจ้าของระบบเป็น ADMIN อัตโนมัติ)
  const hasAnyAdmin = users.some((u) => u.role === "ADMIN" && u.status === "ACTIVE");
  const initialRole: UserRole = isOwner || !hasAnyAdmin ? "ADMIN" : "MEMBER";

  const created: AppUser = {
    id: crypto.randomUUID(),
    email,
    full_name: profile.name,
    avatar_url: profile.picture,
    google_sub: profile.sub,
    role: initialRole,
    status: "ACTIVE",
    login_count: 1,
    last_login_at: nowIso,
    created_at: nowIso,
  };

  if (storageMode === "DATABASE") {
    const { data, error } = await getSupabaseAdmin()
      .from("app_users")
      .insert({
        email: created.email,
        full_name: created.full_name,
        avatar_url: created.avatar_url,
        google_sub: created.google_sub,
        role: created.role,
        status: created.status,
        login_count: 1,
        last_login_at: nowIso,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return data as AppUser;
  }

  await writePrivateJson(USERS_JSON_PATH, [...users, created]);
  return created;
}

/** แอดมินเพิ่มบัญชีอีเมล Google ล่วงหน้าพร้อมกำหนดบทบาท */
export async function createPreApprovedUser(input: {
  email: string;
  full_name?: string | null;
  role?: UserRole;
}): Promise<AppUser> {
  const email = input.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("รูปแบบอีเมลไม่ถูกต้อง");
  }
  const { users, storageMode } = await listAppUsers();
  if (users.some((u) => u.email.toLowerCase() === email)) {
    throw new Error("มีอีเมลนี้อยู่ในระบบแล้ว");
  }

  const nowIso = new Date().toISOString();
  const role: UserRole = email === OWNER_EMAIL ? "ADMIN" : input.role === "ADMIN" ? "ADMIN" : "MEMBER";
  const created: AppUser = {
    id: crypto.randomUUID(),
    email,
    full_name: input.full_name?.trim() || null,
    avatar_url: null,
    google_sub: null,
    role,
    status: "ACTIVE",
    login_count: 0,
    last_login_at: null,
    created_at: nowIso,
  };

  if (storageMode === "DATABASE") {
    const { data, error } = await getSupabaseAdmin()
      .from("app_users")
      .insert({
        email: created.email,
        full_name: created.full_name,
        role: created.role,
        status: "ACTIVE",
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return data as AppUser;
  }

  await writePrivateJson(USERS_JSON_PATH, [...users, created]);
  return created;
}

/** แอดมินแก้ไขสิทธิ์ (ADMIN/MEMBER) หรือสถานะ (ACTIVE/SUSPENDED) */
export async function updateAppUser(
  targetId: string,
  patch: { role?: UserRole; status?: UserStatus; full_name?: string | null },
  actorId: string,
): Promise<AppUser> {
  const { users, storageMode } = await listAppUsers();
  const target = users.find((u) => u.id === targetId);
  if (!target) throw new Error("ไม่พบบัญชีผู้ใช้นี้");

  const isOwnerTarget = target.email.toLowerCase() === OWNER_EMAIL;
  if (isOwnerTarget && (patch.role === "MEMBER" || patch.status === "SUSPENDED")) {
    throw new Error(`ไม่สามารถลดสิทธิ์หรือระงับบัญชีเจ้าของระบบหลัก (${OWNER_EMAIL}) ได้`);
  }
  if (target.id === actorId && patch.status === "SUSPENDED") {
    throw new Error("ไม่สามารถระงับบัญชีของตัวเองที่กำลังใช้งานอยู่ได้");
  }
  if (target.id === actorId && patch.role === "MEMBER") {
    const otherActiveAdmins = users.filter(
      (u) => u.id !== actorId && u.role === "ADMIN" && u.status === "ACTIVE",
    );
    if (otherActiveAdmins.length === 0) {
      throw new Error("ต้องมีผู้ดูแลระบบ (Admin) ที่ใช้งานได้อย่างน้อย 1 คนเสมอ");
    }
  }

  const updated: AppUser = {
    ...target,
    role: patch.role ?? target.role,
    status: patch.status ?? target.status,
    full_name: patch.full_name !== undefined ? patch.full_name?.trim() || null : target.full_name,
  };

  if (storageMode === "DATABASE") {
    const { data, error } = await getSupabaseAdmin()
      .from("app_users")
      .update({
        role: updated.role,
        status: updated.status,
        full_name: updated.full_name,
      })
      .eq("id", targetId)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return data as AppUser;
  }

  await writePrivateJson(
    USERS_JSON_PATH,
    users.map((u) => (u.id === targetId ? updated : u)),
  );
  return updated;
}

/** แอดมินลบบัญชีผู้ใช้ออกจากระบบ */
export async function deleteAppUser(targetId: string, actorId: string): Promise<void> {
  const { users, storageMode } = await listAppUsers();
  const target = users.find((u) => u.id === targetId);
  if (!target) throw new Error("ไม่พบบัญชีผู้ใช้นี้");
  if (target.id === actorId) {
    throw new Error("ไม่สามารถลบบัญชีของตัวเองขณะล็อกอินอยู่ได้");
  }
  if (target.email.toLowerCase() === OWNER_EMAIL) {
    throw new Error(`ไม่สามารถลบบัญชีเจ้าของระบบหลัก (${OWNER_EMAIL}) ได้`);
  }

  if (storageMode === "DATABASE") {
    const { error } = await getSupabaseAdmin().from("app_users").delete().eq("id", targetId);
    if (error) throw new Error(error.message);
    return;
  }

  await writePrivateJson(
    USERS_JSON_PATH,
    users.filter((u) => u.id !== targetId),
  );
}

/** ดึงข้อมูลผู้ใช้ปัจจุบันพร้อมตรวจสถานะล่าสุดจากฐานข้อมูล (หากเพิ่งโดนระงับจะถูกตัดสิทธิ์ทันที) */
export async function getActiveServerSession(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = extractTokenFromCookieStore(cookieStore);
  const claims = await verifySessionToken(token);
  if (!claims) return null;

  const liveUser = await findAppUserById(claims.id).catch(() => null);
  if (!liveUser || liveUser.status !== "ACTIVE") return null;

  return {
    id: liveUser.id,
    email: liveUser.email,
    full_name: liveUser.full_name,
    avatar_url: liveUser.avatar_url,
    role: liveUser.role,
    status: liveUser.status,
  };
}
