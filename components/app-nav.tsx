"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { CalendarClock, Cat, Clapperboard, Moon, Radar, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/", label: "แดชบอร์ด & เรดาร์ไวรัล", short: "เรดาร์", icon: Radar },
  { href: "/studio", label: "สตูดิโอแปลงบท & เจนคลิป", short: "สตูดิโอ", icon: Clapperboard },
  { href: "/schedule", label: "ปฏิทินคิวโพสต์", short: "คิวโพสต์", icon: CalendarClock },
  { href: "/ingredients", label: "คลังตัวละคร", short: "ตัวละคร", icon: Cat },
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

export function Sidebar() {
  const pathname = usePathname();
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
      <div className="mt-auto flex items-center justify-between rounded-lg border bg-background/60 p-3">
        <div className="text-xs text-muted-foreground">
          โพสต์สูงสุด <span className="font-semibold text-foreground">3 คลิป/วัน</span>
          <br />
          เวลาไทย (Asia/Bangkok)
        </div>
        <ThemeToggle />
      </div>
    </aside>
  );
}

export function MobileHeader() {
  const pathname = usePathname();
  return (
    <header className="sticky top-0 z-30 border-b bg-background/90 backdrop-blur md:hidden">
      <div className="flex items-center justify-between px-4 py-3">
        <Brand />
        <ThemeToggle />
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
