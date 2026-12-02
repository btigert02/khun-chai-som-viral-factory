"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { CalendarClock, Cat, Clapperboard, Crown, LogOut, Moon, Radar, Sun, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CoverImage } from "@/components/ui/cover-image";
import { apiFetch } from "@/lib/api-client";
import type { SessionUser } from "@/lib/types";
import { cn, errorMessage } from "@/lib/utils";

const NAV = [
  { href: "/", label: "แดชบอร์ด & เรดาร์ไวรัล", short: "เรดาร์", icon: Radar },
  { href: "/studio", label: "สตูดิโอแปลงบท & เจนคลิป", short: "สตูดิโอ", icon: Clapperboard },
  { href: "/schedule", label: "ปฏิทินคิวโพสต์", short: "คิวโพสต์", icon: CalendarClock },
  { href: "/ingredients", label: "คลังตัวละคร", short: "ตัวละคร", icon: Cat },
  { href: "/users", label: "จัดการบัญชีผู้ใช้", short: "บัญชีผู้ใช้", icon: Users },
];

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const isDark = mounted && resolvedTheme === "dark";
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={isDark ? "เปลี่ยนเป็นโหมดสว่าง" : "เปลี่ยนเป็นโหมดมืด"}
      onClick={() => setTheme(isDark ? "light" : "dark")}
    >
      {isDark ? <Sun /> : <Moon />}
    </Button>
  );
}

function Brand() {
  return (
    <Link href="/" className="flex items-center gap-3">
      <span className="velvet-gradient grid size-10 place-items-center rounded-xl text-xl shadow-md" aria-hidden>
        🐱
      </span>
      <span className="leading-tight">
        <span className="velvet-text block text-base font-bold">Khun Chai Som</span>
        <span className="block text-xs text-muted-foreground">Viral Factory</span>
      </span>
    </Link>
  );
}

function useCurrentSession(enabled: boolean) {
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    apiFetch<{ user: SessionUser | null }>("/api/auth/me")
      .then(async (res) => {
        if (cancelled) return;
        if (!res.user) {
          // กรณีถูกระงับสิทธิ์ระหว่างกำลังใช้งาน ให้ล้างคุกกี้และส่งกลับหน้าล็อกอินทันที
          await apiFetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
          router.replace("/login");
          return;
        }
        setUser(res.user);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [enabled, router]);

  async function logout() {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
      toast.success("ออกจากระบบแล้ว");
      router.replace("/login");
      router.refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return { user, logout };
}

export function Sidebar() {
  const pathname = usePathname();
  const hidden = pathname === "/login";
  const { user, logout } = useCurrentSession(!hidden);

  if (hidden) return null;

  return (
    <aside className="sticky top-0 hidden h-dvh w-72 shrink-0 flex-col border-r bg-card/60 p-5 backdrop-blur md:flex">
      <Brand />
      <nav className="mt-8 flex flex-col gap-1" aria-label="เมนูหลัก">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = isActive(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                active ? "velvet-gradient text-white shadow-md" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <Icon className="size-4" />
              {label}
            </Link>
          );
        })}
      </nav>

      <div className="mt-auto grid gap-2.5">
        {user ? (
          <div className="flex items-center gap-2.5 rounded-lg border bg-background/70 p-2.5">
            <Link href="/users" className="size-9 shrink-0 overflow-hidden rounded-full border bg-muted">
              <CoverImage src={user.avatar_url} placeholder="🐱" alt={user.full_name || user.email} />
            </Link>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1">
                <Link href="/users" className="truncate text-xs font-semibold hover:text-primary">
                  {user.full_name || user.email.split("@")[0]}
                </Link>
                {user.role === "ADMIN" ? (
                  <Badge variant="velvet" className="px-1.5 py-0 text-[10px]">
                    <Crown className="size-2.5" aria-hidden="true" /> Admin
                  </Badge>
                ) : null}
              </div>
              <p className="truncate font-mono text-[10px] text-muted-foreground">{user.email}</p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8 shrink-0"
              aria-label="ออกจากระบบ"
              title="ออกจากระบบ"
              onClick={() => void logout()}
            >
              <LogOut className="size-4 text-muted-foreground hover:text-destructive" aria-hidden="true" />
            </Button>
          </div>
        ) : null}

        <div className="flex items-center justify-between rounded-lg border bg-background/60 p-3">
          <div className="text-xs text-muted-foreground">
            โพสต์สูงสุด <span className="font-semibold text-foreground">3 คลิป/วัน</span>
            <br />
            เวลาไทย (Asia/Bangkok)
          </div>
          <ThemeToggle />
        </div>
      </div>
    </aside>
  );
}

export function MobileHeader() {
  const pathname = usePathname();
  const hidden = pathname === "/login";
  const { user, logout } = useCurrentSession(!hidden);

  if (hidden) return null;

  return (
    <header className="sticky top-0 z-30 border-b bg-background/90 backdrop-blur md:hidden">
      <div className="flex items-center justify-between px-4 py-3">
        <Brand />
        <div className="flex items-center gap-1">
          <ThemeToggle />
          {user ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="ออกจากระบบ"
              onClick={() => void logout()}
            >
              <LogOut className="size-4" aria-hidden="true" />
            </Button>
          ) : null}
        </div>
      </div>
      <nav className="flex gap-1 overflow-x-auto px-3 pb-2" aria-label="เมนูหลัก">
        {NAV.map(({ href, short, icon: Icon }) => {
          const active = isActive(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium",
                active ? "velvet-gradient text-white" : "bg-muted text-muted-foreground",
              )}
            >
              <Icon className="size-3.5" />
              {short}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
