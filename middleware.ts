import { NextResponse, type NextRequest } from "next/server";
import {
  DEV_SESSION_COOKIE,
  extractTokenFromCookieStore,
  PROD_SESSION_COOKIE,
  verifySessionToken,
} from "@/lib/session";

const PUBLIC_PATHS = ["/login"];
const PUBLIC_API_PREFIXES = ["/api/auth/", "/api/cron/"];

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // อนุญาตไฟล์ Static และระบบภายในของ Next.js
  if (
    pathname.startsWith("/_next") ||
    pathname === "/favicon.ico" ||
    /\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map|woff2?)$/i.test(pathname)
  ) {
    return NextResponse.next();
  }

  const isLoginPage = PUBLIC_PATHS.includes(pathname);
  const isPublicApi = PUBLIC_API_PREFIXES.some((p) => pathname.startsWith(p));

  const token = extractTokenFromCookieStore(request.cookies);
  const session = await verifySessionToken(token);

  // หน้า /login: ต้องใส่ Cross-Origin-Opener-Policy: same-origin-allow-popups เพื่อให้ป๊อปอัป Google Sign-In ส่งข้อมูลกลับมาได้
  if (isLoginPage) {
    const isRevoked = request.nextUrl.searchParams.get("revoked") === "1";
    if (session && !isRevoked) {
      return NextResponse.redirect(new URL("/", request.url));
    }
    const res = NextResponse.next();
    if (isRevoked) {
      res.cookies.delete(PROD_SESSION_COOKIE);
      res.cookies.delete(DEV_SESSION_COOKIE);
    }
    res.headers.set("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
    res.headers.set("X-Frame-Options", "DENY");
    res.headers.set("X-Content-Type-Options", "nosniff");
    res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    return res;
  }

  if (isPublicApi) {
    return NextResponse.next();
  }

  // อนุญาตคำสั่ง CLI/Server ภายในที่แนบ CRON_SECRET ที่ถูกต้อง
  const authHeader = request.headers.get("authorization");
  if (
    pathname.startsWith("/api/") &&
    process.env.CRON_SECRET &&
    authHeader === `Bearer ${process.env.CRON_SECRET}`
  ) {
    return NextResponse.next();
  }

  // บล็อกทุกหน้าและทุก API ทันทีหากยังไม่ได้เข้าสู่ระบบด้วยบัญชี Google
  if (!session) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "กรุณาเข้าสู่ระบบด้วยบัญชี Google ก่อนใช้งาน" },
        { status: 401 },
      );
    }
    const loginUrl = new URL("/login", request.url);
    const nextTarget = `${pathname}${search}`;
    if (nextTarget && nextTarget !== "/") {
      loginUrl.searchParams.set("next", nextTarget);
    }
    return NextResponse.redirect(loginUrl);
  }

  // เฉพาะแอดมินที่เรียก API จัดการบัญชีผู้ใช้ได้
  if (pathname.startsWith("/api/users") && session.role !== "ADMIN") {
    return NextResponse.json(
      { error: "เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่จัดการบัญชีผู้ใช้ได้" },
      { status: 403 },
    );
  }

  const res = NextResponse.next();
  res.headers.set("X-Frame-Options", "DENY");
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
