"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, BookOpen, CheckCircle2, Compass, Sparkles, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api-client";
import type { PublicUserSettings } from "@/lib/types";

interface TourStep {
  id: string;
  anchorSelector: string;
  targetRoute: string;
  title: string;
  description: string;
  actionLabel?: string;
}

const TOUR_STEPS: TourStep[] = [
  {
    id: "step-settings",
    anchorSelector: '[data-tour-nav="/settings"]',
    targetRoute: "/settings",
    title: "1/6 ตั้งค่ารายบุคคล & ผูกคีย์ API",
    description:
      "เริ่มต้นที่เมนู 'ตั้งค่าส่วนตัว' เพื่อผูกคีย์ Gemini, Apify, เพจ Facebook และเวลาโพสต์ของคุณ (สำหรับแอดมิน btigert02@gmail.com ระบบดึงค่าเดิมที่ตั้งไว้ให้พร้อมใช้งานทันที)",
    actionLabel: "ไปหน้าตั้งค่าส่วนตัว",
  },
  {
    id: "step-ingredients",
    anchorSelector: '[data-tour-nav="/ingredients"]',
    targetRoute: "/ingredients",
    title: "2/6 คลังตัวละครต้นแบบ (Master Ingredient)",
    description:
      "อัปโหลดภาพมาสคอตแนวตั้ง 9:16 เก็บไว้เป็นต้นแบบ เพื่อให้ Google Flow สร้างคลิปโดยหน้าตาตัวละครไม่เพี้ยนทุกฉาก",
    actionLabel: "ดูคลังตัวละคร",
  },
  {
    id: "step-radar",
    anchorSelector: '[data-tour-nav="/"]',
    targetRoute: "/",
    title: "3/6 เรดาร์ไวรัล & ทางด่วน 1 คลิป",
    description:
      "วางลิงก์ Instagram Reel เดี่ยวในช่องทางด่วน หรือกดกวาดคลิปไวรัลรอบ 7 วัน เพื่อให้ Gemini วิเคราะห์สูตรฮุกและแต่งบท 15 วินาทีให้อัตโนมัติ",
    actionLabel: "ไปหน้าเรดาร์ไวรัล",
  },
  {
    id: "step-studio",
    anchorSelector: '[data-tour-nav="/studio"]',
    targetRoute: "/studio",
    title: "4/6 สตูดิโอ & One-Click Google Flow 1080p",
    description:
      "ตรวจสอบพรอมต์ แคปชัน แฮชแท็ก และกดปุ่ม One-Click สั่ง Local Flow Worker เชื่อม Chrome ในเครื่องสร้างคลิป 1080p อัตโนมัติ (หรือลากไฟล์ MP4 มาวางเองก็ได้)",
    actionLabel: "ไปหน้าสตูดิโอ",
  },
  {
    id: "step-schedule",
    anchorSelector: '[data-tour-nav="/schedule"]',
    targetRoute: "/schedule",
    title: "5/6 ปฏิทินคิวโพสต์ Facebook Reels",
    description:
      "ระบบกระจายคลิปลงสล็อตว่างสูงสุด 3 รอบ/วัน และอัปโหลดขึ้นไปตั้งเวลารอบนเซิร์ฟเวอร์ Facebook โดยตรง ปิดคอมพิวเตอร์ได้ทันที",
    actionLabel: "ดูปฏิทินคิวโพสต์",
  },
  {
    id: "step-guide",
    anchorSelector: '[data-tour-nav="/guide"]',
    targetRoute: "/guide",
    title: "6/6 คู่มือการใช้งาน & วิธีแก้ปัญหาครบวงจร",
    description:
      "ดูวิธีขอคีย์ Gemini / Apify / Facebook Token ถาวร และวิธีเปิด Local Flow Worker พอร์ต 4100 ได้ทุกเมื่อที่เมนู 'คู่มือการใช้งาน'",
    actionLabel: "เปิดคู่มือการใช้งาน",
  },
];

export function AppTour() {
  const pathname = usePathname();
  const router = useRouter();
  const popoverRef = useRef<HTMLDialogElement | null>(null);

  const [stepIndex, setStepIndex] = useState(0);
  const [isOpen, setIsOpen] = useState(false);
  const [showWelcomeBanner, setShowWelcomeBanner] = useState(false);

  const clearAnchors = useCallback(() => {
    if (typeof document === "undefined") return;
    for (const el of document.querySelectorAll('[data-tour-active="true"]')) {
      el.removeAttribute("data-tour-active");
    }
  }, []);

  const applyAnchorForStep = useCallback(
    (idx: number) => {
      clearAnchors();
      const step = TOUR_STEPS[idx];
      if (!step || typeof document === "undefined") return;
      // เลือกปุ่มเมนูที่มองเห็นอยู่จริงบนหน้าจอ (Desktop Sidebar หรือ Mobile Nav)
      const candidates = Array.from(document.querySelectorAll<HTMLElement>(step.anchorSelector));
      const visibleTarget =
        candidates.find((el) => el.offsetParent !== null) ?? candidates[0] ?? null;
      if (visibleTarget) {
        visibleTarget.setAttribute("data-tour-active", "true");
      }
    },
    [clearAnchors],
  );

  const markTourCompleted = useCallback(async () => {
    setShowWelcomeBanner(false);
    await apiFetch("/api/settings", {
      method: "PUT",
      body: JSON.stringify({ tour_completed: true }),
    }).catch(() => undefined);
  }, []);

  const openTourAt = useCallback(
    (idx: number) => {
      setStepIndex(idx);
      setIsOpen(true);
      setShowWelcomeBanner(false);
      applyAnchorForStep(idx);

      requestAnimationFrame(() => {
        const pop = popoverRef.current;
        if (pop && typeof pop.showPopover === "function") {
          try {
            if (!pop.matches(":popover-open")) {
              pop.showPopover();
            }
          } catch {
            // already open or polyfill pending
          }
        }
        // MANDATORY per persistent-app-tours: ย้ายโฟกัสเข้าไปในปุ่มหลักของ Popover ทันทีหลังเปิดจากการกดปุ่มของผู้ใช้
        pop?.querySelector<HTMLButtonElement>('[data-tour-primary="true"]')?.focus();
      });
    },
    [applyAnchorForStep],
  );

  const closeTour = useCallback(
    (completed = true) => {
      const currentStep = TOUR_STEPS[stepIndex];
      const relatedControl = currentStep
        ? document.querySelector<HTMLElement>(`${currentStep.anchorSelector}[data-tour-active="true"]`)
        : null;

      clearAnchors();
      setIsOpen(false);
      const pop = popoverRef.current;
      if (pop && typeof pop.hidePopover === "function") {
        try {
          if (pop.matches(":popover-open")) {
            pop.hidePopover();
          }
        } catch {
          // ignore
        }
      }
      if (completed) {
        void markTourCompleted();
      }
      // คืนโฟกัสไปยังคอนโทรลที่เกี่ยวข้องเมื่อปิดทัวร์
      relatedControl?.focus();
    },
    [clearAnchors, markTourCompleted, stepIndex],
  );

  // โหลดสถานะผู้ใช้ว่าเคยดูทัวร์หรือยัง (ไม่แย่งโฟกัสตอนโหลดหน้าเว็บ — แสดงแถบต้อนรับสุภาพแทน)
  useEffect(() => {
    if (pathname === "/login") return;
    let cancelled = false;
    apiFetch<{ settings: PublicUserSettings }>("/api/settings")
      .then((res) => {
        if (cancelled) return;
        if (!res.settings.tour_completed) {
          setShowWelcomeBanner(true);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  // รับคำสั่งเปิดทัวร์จากปุ่ม "พาทัวร์ใช้งาน" ใน Sidebar, หน้าตั้งค่า หรือหน้าคู่มือ
  useEffect(() => {
    function onStartTour() {
      openTourAt(0);
    }
    window.addEventListener("kcs:start-tour", onStartTour);
    return () => window.removeEventListener("kcs:start-tour", onStartTour);
  }, [openTourAt]);

  // อัปเดตตำแหน่ง Anchor เมื่อเปลี่ยนหน้าในขณะที่เปิดทัวร์ค้างอยู่
  useEffect(() => {
    if (isOpen) {
      applyAnchorForStep(stepIndex);
    }
  }, [applyAnchorForStep, isOpen, pathname, stepIndex]);

  // ซิงก์สถานะเมื่อผู้ใช้กดปุ่มปิดที่มี popovertargetaction="hide"
  useEffect(() => {
    const pop = popoverRef.current;
    if (!pop) return;
    function handleToggle(e: Event) {
      const te = e as ToggleEvent;
      if (te.newState === "closed") {
        clearAnchors();
        setIsOpen(false);
      }
    }
    pop.addEventListener("toggle", handleToggle);
    return () => pop.removeEventListener("toggle", handleToggle);
  }, [clearAnchors]);

  if (pathname === "/login") return null;

  const currentStep = TOUR_STEPS[stepIndex] ?? TOUR_STEPS[0];
  const isLast = stepIndex === TOUR_STEPS.length - 1;

  return (
    <>
      {/* แถบต้อนรับสำหรับผู้ใช้ใหม่ (ไม่แย่งโฟกัสอัตโนมัติตอนเปิดหน้าเว็บ) */}
      {showWelcomeBanner && !isOpen ? (
        <div className="mb-5 flex flex-col gap-3 rounded-xl border border-primary/40 bg-primary/10 px-4 py-3.5 text-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <Sparkles className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <p className="font-semibold text-foreground">
                ยินดีต้อนรับสู่โรงงานไวรัล! มาดูทัวร์แนะนำการใช้งานและการตั้งค่าส่วนตัวใน 1 นาทีกันไหมครับ?
              </p>
              <p className="text-xs text-muted-foreground">
                แนะนำขั้นตอนตั้งแต่ผูกคีย์ส่วนตัว เชื่อม Local Flow Worker สร้างคลิป 1080p ไปจนถึงตั้งเวลาโพสต์อัตโนมัติ
              </p>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button type="button" variant="velvet" size="sm" onClick={() => openTourAt(0)}>
              <Compass className="size-4" aria-hidden="true" />
              เริ่มพาทัวร์ทีละขั้น
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/guide">
                <BookOpen className="size-4" aria-hidden="true" />
                อ่านคู่มือ
              </Link>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => void markTourCompleted()}
            >
              ไว้ทีหลัง
            </Button>
          </div>
        </div>
      ) : null}

      {/* Persistent Tethered Tour Popover (popover="manual" + role="dialog" + CSS Anchor Positioning) */}
      <dialog
        ref={popoverRef}
        id="kcs-tour-popover"
        popover="manual"
        role="dialog"
        aria-labelledby="kcs-tour-title"
        className="kcs-tour-popover z-50 w-[min(92vw,24rem)] rounded-2xl border-2 border-primary bg-card p-4 text-card-foreground shadow-2xl"
      >
        <div className="grid gap-3">
          <div className="flex items-start justify-between gap-2">
            <Badge variant="velvet" className="gap-1">
              <Compass className="size-3" aria-hidden="true" /> โหมดพาทัวร์การใช้งาน
            </Badge>
            <button
              type="button"
              popoverTarget="kcs-tour-popover"
              popoverTargetAction="hide"
              aria-label="ปิดโหมดพาทัวร์"
              onClick={() => closeTour(true)}
              className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-1.5">
            <h2 id="kcs-tour-title" className="text-base font-bold leading-snug">
              {currentStep.title}
            </h2>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {currentStep.description}
            </p>
          </div>

          {currentStep.actionLabel && pathname !== currentStep.targetRoute ? (
            <div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full text-xs"
                onClick={() => router.push(currentStep.targetRoute)}
              >
                เปิดหน้านี้ดูจริง: {currentStep.actionLabel}
              </Button>
            </div>
          ) : null}

          <div className="flex items-center justify-between gap-2 border-t pt-2.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={stepIndex === 0}
              onClick={() => openTourAt(Math.max(0, stepIndex - 1))}
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" /> ย้อนกลับ
            </Button>

            {isLast ? (
              <Button
                data-tour-primary="true"
                type="button"
                variant="velvet"
                size="sm"
                popoverTarget="kcs-tour-popover"
                popoverTargetAction="hide"
                onClick={() => closeTour(true)}
              >
                <CheckCircle2 className="size-4" aria-hidden="true" /> เริ่มใช้งานจริงเลย!
              </Button>
            ) : (
              <Button
                data-tour-primary="true"
                type="button"
                variant="velvet"
                size="sm"
                onClick={() => openTourAt(stepIndex + 1)}
              >
                ถัดไป <ArrowRight className="size-3.5" aria-hidden="true" />
              </Button>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}
