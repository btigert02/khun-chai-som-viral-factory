import { NextResponse } from "next/server";
import type { SessionUser, UserRole, UserStatus } from "./types";

export const PROD_SESSION_COOKIE = "__Host-kcs_session";
export const DEV_SESSION_COOKIE = "kcs_session";
const SESSION_TTL_SEC = 30 * 24 * 60 * 60; // 30 วัน

interface TokenClaims extends SessionUser {
  iat: number;
  exp: number;
}

function getSigningSecret(): string {
  const secret =
    process.env.AUTH_SECRET ||
    process.env.CRON_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    "kcs-dev-fallback-secret-change-in-prod";
  return secret;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

async function getHmacKey(): Promise<CryptoKey> {
  const enc = new TextEncoder();
  return crypto.subtle.importKey(
    "raw",
    enc.encode(getSigningSecret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

/** สร้างโทเค็นเซสชันลงนามด้วย Web Crypto HMAC-SHA256 (ทำงานได้ทั้งบน Edge Middleware และ Node.js) */
export async function signSessionToken(user: SessionUser): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const payload: TokenClaims = {
    ...user,
    iat: now,
    exp: now + SESSION_TTL_SEC,
  };
  const payloadB64 = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await getHmacKey();
  const sigBuf = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payloadB64));
  const sigB64 = toBase64Url(new Uint8Array(sigBuf));
  return `${payloadB64}.${sigB64}`;
}

export async function verifySessionToken(token: string | undefined | null): Promise<SessionUser | null> {
  if (!token || !token.includes(".")) return null;
  const [payloadB64, sigB64] = token.split(".");
  if (!payloadB64 || !sigB64) return null;

  try {
    const key = await getHmacKey();
    const sigBytes = fromBase64Url(sigB64);
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      sigBytes.buffer.slice(sigBytes.byteOffset, sigBytes.byteOffset + sigBytes.byteLength) as ArrayBuffer,
      new TextEncoder().encode(payloadB64),
    );
    if (!valid) return null;

    const rawJson = new TextDecoder().decode(fromBase64Url(payloadB64));
    const parsed = JSON.parse(rawJson) as Partial<TokenClaims>;
    const now = Math.floor(Date.now() / 1000);
    if (!parsed.exp || parsed.exp <= now) return null;
    if (!parsed.id || !parsed.email) return null;
    const role: UserRole = parsed.role === "ADMIN" ? "ADMIN" : "MEMBER";
    const status: UserStatus = parsed.status === "SUSPENDED" ? "SUSPENDED" : "ACTIVE";
    if (status !== "ACTIVE") return null;

    return {
      id: String(parsed.id),
      email: String(parsed.email),
      full_name: parsed.full_name ?? null,
      avatar_url: parsed.avatar_url ?? null,
      role,
      status,
    };
  } catch {
    return null;
  }
}

export function extractTokenFromCookieStore(cookieReader: {
  get(name: string): { value: string } | undefined;
}): string | null {
  return (
    cookieReader.get(PROD_SESSION_COOKIE)?.value ||
    cookieReader.get(DEV_SESSION_COOKIE)?.value ||
    null
  );
}

export function setSessionCookie(res: NextResponse, token: string, isHttps: boolean): void {
  const cookieName = isHttps ? PROD_SESSION_COOKIE : DEV_SESSION_COOKIE;
  res.cookies.set({
    name: cookieName,
    value: token,
    httpOnly: true,
    secure: isHttps,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SEC,
  });
}

export function clearSessionCookies(res: NextResponse): void {
  res.cookies.set({
    name: PROD_SESSION_COOKIE,
    value: "",
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  res.cookies.set({
    name: DEV_SESSION_COOKIE,
    value: "",
    httpOnly: true,
    secure: false,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  res.headers.set("Clear-Site-Data", '"cookies", "storage", "cache"');
}
