"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowLeftRight,
  CalendarPlus,
  CheckCircle2,
  CloudUpload,
  ExternalLink,
  History,
  Loader2,
  MoveRight,
  Send,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CoverImage } from "@/components/ui/cover-image";
import { apiFetch } from "@/lib/api-client";
import { MAX_SLOTS_PER_DAY, PUBLISH_STATUS_META, SLOT_BUFFER_MINUTES } from "@/lib/constants";
import { formatThaiDate, formatThaiDateTime, zonedTimeToUtc } from "@/lib/time";
import type { ProductionListItem, PublishSlot, SlotWithProduction } from "@/lib/types";
import { cn, errorMessage } from "@/lib/utils";

interface Props {
  dates: string[];
  slots: SlotWithProduction[];
  history?: SlotWithProduction[];
  activeSlots: string[];
  maxPerDay: number;
  timezone: string;
  ready: ProductionListItem[];
}

export function WeekCalendar({ dates, slots, history = [], activeSlots, maxPerDay, timezone, ready }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [moving, setMoving] = useState<SlotWithProduction | null>(null);

  const byKey = new Map(slots.map((s) => [`${s.scheduled_date}#${s.slot_index}`, s]));
  const nowMs = Date.now();

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    try {
      await fn();
      router.refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const scheduleToFb = (slot: SlotWithProduction) =>
    run(slot.id, async () => {
      const id = toast.loading("กำลังอัปโหลดคลิปไปตั้งเวลารอไว้บนเพจ Facebook... (ประมาณ 10-30 วินาที)");
      try {
        await apiFetch<{ slot: PublishSlot }>(`/api/schedule/slots/${slot.id}/schedule-fb`, {
          method: "POST",
        });
        toast.success("ส่งไปตั้งเวลารอไว้บนเพจ Facebook สำเร็จ! ปิดคอมได้เลย 100%", { id });
      } catch (e) {
        toast.error(errorMessage(e), { id });
      }
    });

  const publishNow = (slot: SlotWithProduction) =>
    run(slot.id, async () => {
      if (!window.confirm("โพสต์คลิปนี้ขึ้นเพจ Facebook ทันทีตอนนี้เลยใช่หรือไม่?")) return;
      const id = toast.loading("กำลังอัปโหลดขึ้น Facebook Reels (3 เฟส)...");
      try {
        const r = await apiFetch<{ outcome: { permalink?: string | null } }>(`/api/schedule/slots/${slot.id}/publish`, {
          method: "POST",
        });
        toast.success("โพสต์ขึ้น Facebook Reels สำเร็จ!", {
          id,
          action: r.outcome.permalink
            ? { label: "ดูโพสต์", onClick: () => window.open(r.outcome.permalink ?? "", "_blank", "noopener") }
            : undefined,
        });
      } catch (e) {
        toast.error(errorMessage(e), { id });
      }
    });

  const cancel = (slot: SlotWithProduction) =>
    run(slot.id, async () => {
      const warning = slot.fb_reel_id
        ? "คลิปนี้ถูกส่งไปตั้งเวลารอไว้บนเพจ Facebook แล้ว (หากไม่ต้องการให้โพสต์ ต้องไปกดลบใน Meta Business Suite -> ตัววางแผน ด้วย) ยืนยันเอาออกจากตารางในเว็บนี้หรือไม่?"
        : "ยกเลิกคิวนี้? คลิปจะกลับไปสถานะ “พร้อมเข้าคิว”";
      if (!window.confirm(warning)) return;
      await apiFetch(`/api/schedule/slots/${slot.id}`, { method: "DELETE" });
      toast.success("เอาออกจากคิวในเว็บแล้ว");
    });

  const swapWith = (target: SlotWithProduction) =>
    run(target.id, async () => {
      if (!moving) return;
      await apiFetch("/api/schedule/swap", { method: "POST", body: JSON.stringify({ slot_a: moving.id, slot_b: target.id }) });
      setMoving(null);
      toast.success("สลับคิวเรียบร้อย");
    });

  const moveTo = (date: string, index: number) =>
    run(`${date}#${index}`, async () => {
      if (!moving) return;
      await apiFetch("/api/schedule/swap", {
        method: "POST",
        body: JSON.stringify({ slot_a: moving.id, target_date: date, target_index: index }),
      });
      setMoving(null);
      toast.success("ย้ายคิวเรียบร้อย");
    });

  const assign = (productionId: string) =>
    run(productionId, async () => {
      const id = toast.loading("กำลังจองสล็อตและอัปโหลดคลิปไปตั้งเวลารอไว้บนเพจ Facebook...");
      try {
        const { slot } = await apiFetch<{ slot: PublishSlot }>("/api/schedule/auto-assign", {
          method: "POST",
          body: JSON.stringify({ production_id: productionId }),
        });
        toast.success(
          slot.fb_reel_id
            ? `ส่งไปตั้งเวลาบนเพจ Facebook รอบ ${formatThaiDateTime(slot.scheduled_at_utc, timezone)} สำเร็จ! ปิดคอมได้เลย`
            : `จองคิว ${formatThaiDateTime(slot.scheduled_at_utc, timezone)} แล้ว`,
          { id },
        );
      } catch (e) {
        toast.error(errorMessage(e), { id });
      }
    });

  return (
    <div className="grid gap-6">
      {ready.length ? (
        <Card>
          <CardHeader>
            <CardTitle>คลิปพร้อมเข้าคิว ({ready.length})</CardTitle>
            <CardDescription>กดเพื่อจัดลงสล็อตว่างถัดไป และส่งคลิปไปตั้งเวลารอไว้บนเพจ Facebook ทันที (ปิดคอมได้)</CardDescription>
          </CardHeader>
          <CardContent>
            <ul role="list" className="flex gap-3 overflow-x-auto pb-1">
              {ready.map((p) => (
                <li key={p.id} className="flex w-72 shrink-0 items-center gap-3 rounded-lg border p-2">
                  <div className="aspect-[9/16] w-12 shrink-0 overflow-hidden rounded bg-muted">
                    <CoverImage
                      src={p.candidate?.thumbnail_url}
                      fallbackSrc={p.ingredient?.image_url}
                      placeholder="🐱"
                    />
                  </div>
                  <Link href={`/studio/${p.id}`} className="line-clamp-2 flex-1 text-sm font-medium hover:text-primary">
                    {p.title_th}
                  </Link>
                  <Button size="icon" variant="velvet" aria-label="จัดลงสล็อตว่างและตั้งเวลาบน Facebook" disabled={busy !== null} onClick={() => assign(p.id)}>
                    {busy === p.id ? <Loader2 className="animate-spin" aria-hidden="true" /> : <CalendarPlus aria-hidden="true" />}
                  </Button>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      {moving ? (
        <div className="sticky top-2 z-20 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary bg-primary/10 p-3 text-sm backdrop-blur">
          <span>
            กำลังย้าย/สลับ: <strong>{moving.production?.title_th ?? "คลิป"}</strong> — เลือกช่องว่างที่ยังไม่เลยเวลาเพื่อย้าย หรือเลือกคิวอื่นเพื่อสลับ
          </span>
          <Button size="sm" variant="outline" onClick={() => setMoving(null)}>
            <X aria-hidden="true" /> ยกเลิก
          </Button>
        </div>
      ) : null}

      <section aria-label="ปฏิทินคิวโพสต์ 7 วันข้างหน้า" className="grid gap-3 md:grid-cols-2 xl:grid-cols-7">
        {dates.map((date, dayIdx) => {
          const dayCount = slots.filter((s) => s.scheduled_date === date).length;
          const full = dayCount >= maxPerDay;
          return (
            <Card key={date} className={cn("flex flex-col", dayIdx === 0 && "ring-2 ring-primary/50")}>
              <div className="flex items-center justify-between border-b px-3 py-2">
                <div>
                  <p className="text-sm font-semibold">{dayIdx === 0 ? "วันนี้" : dayIdx === 1 ? "พรุ่งนี้" : formatThaiDate(date, { weekday: "long" })}</p>
                  <p className="text-xs text-muted-foreground">{formatThaiDate(date)}</p>
                </div>
                <Badge variant={full ? "velvet" : "outline"}>
                  {dayCount}/{maxPerDay}
                </Badge>
              </div>
              <ol className="grid flex-1 gap-2 p-2">
                {Array.from({ length: MAX_SLOTS_PER_DAY }, (_, i) => i + 1).map((index) => {
                  const slot = byKey.get(`${date}#${index}`);
                  const configuredTime = activeSlots[index - 1];
                  const key = `${date}#${index}`;

                  if (slot) {
                    const meta = PUBLISH_STATUS_META[slot.publish_status];
                    const hasCover = Boolean(slot.production?.candidate?.thumbnail_url || slot.production?.ingredient?.image_url);
                    const isMovingSource = moving?.id === slot.id;
                    const pending = slot.publish_status === "PENDING";
                    const scheduledOnFb = pending && Boolean(slot.fb_reel_id);
                    const canStillScheduleFb =
                      new Date(slot.scheduled_at_utc).getTime() >= nowMs + 11 * 60 * 1000;

                    return (
                      <li key={key} className={cn("rounded-lg border bg-background/60 p-2", isMovingSource && "border-primary ring-2 ring-primary/40")}>
                        <div className="mb-2 flex items-center justify-between gap-1">
                          <span className="text-sm font-bold">{slot.slot_time}</span>
                          {scheduledOnFb ? (
                            <Badge variant="success">
                              <CheckCircle2 aria-hidden="true" /> ตั้งเวลาบน FB แล้ว
                            </Badge>
                          ) : (
                            <Badge variant={meta.variant}>{pending ? "ยังไม่ส่งขึ้น FB" : meta.label}</Badge>
                          )}
                        </div>
                        <div className="flex gap-2">
                          <div className="aspect-[9/16] w-12 shrink-0 overflow-hidden rounded bg-muted">
                            {slot.production?.mp4_storage_url && !hasCover ? (
                              <video src={slot.production.mp4_storage_url} muted preload="metadata" className="size-full object-cover" />
                            ) : (
                              <CoverImage
                                src={slot.production?.candidate?.thumbnail_url}
                                fallbackSrc={slot.production?.ingredient?.image_url}
                                placeholder="🐱"
                              />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            {slot.production ? (
                              <Link href={`/studio/${slot.production.id}`} className="line-clamp-2 text-xs font-semibold hover:text-primary">
                                {slot.production.title_th}
                              </Link>
                            ) : (
                              <p className="text-xs text-muted-foreground">ไม่มีคลิป</p>
                            )}
                            <p className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground">{slot.production?.fb_caption_th}</p>
                          </div>
                        </div>

                        {scheduledOnFb ? (
                          <div className="mt-2 grid gap-1 rounded bg-success/10 p-1.5 text-[11px] text-success">
                            <span className="font-medium">ฝากไว้บนเพจ Facebook แล้ว ปิดคอมได้เลย!</span>
                            <a
                              href="https://business.facebook.com/latest/content_calendar"
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 underline underline-offset-2"
                            >
                              เปิดดูใน Meta ตัววางแผน <ExternalLink className="size-3" aria-hidden="true" />
                            </a>
                          </div>
                        ) : null}

                        {slot.publish_status === "FAILED" && slot.log_detail ? (
                          <p className="mt-2 line-clamp-3 rounded bg-destructive/10 p-1.5 text-[11px] text-destructive" title={slot.log_detail}>
                            {slot.log_detail}
                          </p>
                        ) : null}
                        {slot.publish_status === "PUBLISHED" && slot.fb_permalink ? (
                          <a href={slot.fb_permalink} target="_blank" rel="noreferrer" className="mt-2 flex items-center gap-1 text-xs text-primary hover:underline">
                            ดูโพสต์บน Facebook <ExternalLink className="size-3" aria-hidden="true" />
                          </a>
                        ) : null}

                        {slot.publish_status !== "PUBLISHED" && slot.publish_status !== "UPLOADING" ? (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {scheduledOnFb ? (
                              <Button
                                size="sm"
                                variant="outline"
                                className="w-full text-xs"
                                disabled={busy !== null}
                                onClick={() => cancel(slot)}
                              >
                                <X aria-hidden="true" /> เอาออกจากตารางเว็บ
                              </Button>
                            ) : moving && !isMovingSource && pending && canStillScheduleFb ? (
                              <Button size="sm" variant="secondary" className="flex-1" disabled={busy !== null} onClick={() => swapWith(slot)}>
                                {busy === slot.id ? <Loader2 className="animate-spin" aria-hidden="true" /> : <ArrowLeftRight aria-hidden="true" />} สลับกับคิวนี้
                              </Button>
                            ) : (
                              <>
                                {canStillScheduleFb ? (
                                  <Button
                                    size="sm"
                                    variant="velvet"
                                    className="w-full"
                                    disabled={busy !== null}
                                    onClick={() => scheduleToFb(slot)}
                                  >
                                    {busy === slot.id ? <Loader2 className="animate-spin" aria-hidden="true" /> : <CloudUpload aria-hidden="true" />}
                                    ส่งไปตั้งเวลาบน FB
                                  </Button>
                                ) : null}
                                <Button
                                  size="sm"
                                  variant={canStillScheduleFb ? "outline" : "velvet"}
                                  className="flex-1"
                                  disabled={busy !== null}
                                  onClick={() => publishNow(slot)}
                                  title="โพสต์ทันทีตอนนี้"
                                >
                                  <Send aria-hidden="true" /> โพสต์ทันที
                                </Button>
                                {pending ? (
                                  <Button
                                    size="icon"
                                    variant="outline"
                                    className="size-8"
                                    aria-label="สลับ/ย้ายคิว"
                                    disabled={busy !== null}
                                    onClick={() => setMoving(isMovingSource ? null : slot)}
                                  >
                                    <ArrowLeftRight aria-hidden="true" />
                                  </Button>
                                ) : null}
                                <Button size="icon" variant="outline" className="size-8" aria-label="ยกเลิกคิว" disabled={busy !== null} onClick={() => cancel(slot)}>
                                  <X aria-hidden="true" />
                                </Button>
                              </>
                            )}
                          </div>
                        ) : null}
                      </li>
                    );
                  }

                  if (!configuredTime) {
                    return (
                      <li key={key} className="rounded-lg border border-dashed p-2 text-center text-xs text-muted-foreground/60">
                        สล็อต {index} ปิดใช้งาน
                      </li>
                    );
                  }

                  const slotMs = zonedTimeToUtc(date, configuredTime, timezone).getTime();
                  const isPastSlot = slotMs < nowMs + SLOT_BUFFER_MINUTES * 60 * 1000;
                  const canMoveHere = Boolean(moving) && !full && !isPastSlot;

                  return (
                    <li
                      key={key}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-lg border border-dashed p-2",
                        isPastSlot && "opacity-60",
                      )}
                    >
                      <div>
                        <p className="text-sm font-semibold text-muted-foreground">{configuredTime}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {full ? "วันนี้ครบโควตาแล้ว" : isPastSlot ? "เลยเวลาแล้ว" : "ว่าง"}
                        </p>
                      </div>
                      {canMoveHere ? (
                        <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => moveTo(date, index)}>
                          {busy === key ? <Loader2 className="animate-spin" aria-hidden="true" /> : <MoveRight aria-hidden="true" />} ย้ายมาที่นี่
                        </Button>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            </Card>
          );
        })}
      </section>

      {history.length ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <History className="size-4 text-primary" aria-hidden="true" />
              ประวัติโพสต์ล่าสุดบนเพจ Facebook ({history.length})
            </CardTitle>
            <CardDescription>รายการคลิปที่ผ่านวันนัดโพสต์ไปแล้ว พร้อมลิงก์เปิดดู Reel บนเพจ</CardDescription>
          </CardHeader>
          <CardContent>
            <ul role="list" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {history.map((s) => {
                const meta = PUBLISH_STATUS_META[s.publish_status];
                return (
                  <li key={s.id} className="flex items-center gap-3 rounded-lg border bg-background/60 p-2.5">
                    <div className="aspect-[9/16] w-11 shrink-0 overflow-hidden rounded bg-muted">
                      <CoverImage
                        src={s.production?.candidate?.thumbnail_url}
                        fallbackSrc={s.production?.ingredient?.image_url}
                        placeholder="🐱"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant={meta.variant}>{meta.label}</Badge>
                        <span className="text-[11px] text-muted-foreground">
                          {formatThaiDateTime(s.scheduled_at_utc, timezone)}
                        </span>
                      </div>
                      {s.production ? (
                        <Link href={`/studio/${s.production.id}`} className="block truncate text-xs font-semibold hover:text-primary">
                          {s.production.title_th}
                        </Link>
                      ) : null}
                      {s.fb_permalink ? (
                        <a
                          href={s.fb_permalink}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                        >
                          เปิดดู Reel บน Facebook <ExternalLink className="size-3" aria-hidden="true" />
                        </a>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
