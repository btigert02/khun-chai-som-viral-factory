"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  CalendarPlus,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Timer,
  Trash2,
  Wand2,
} from "lucide-react";
import { FlowAutoRunner } from "@/components/studio/flow-auto-runner";
import {
  formatExactSeconds,
  Mp4Uploader,
  REELS_MAX_DURATION_SEC,
  REELS_MIN_DURATION_SEC,
  type VideoClientMeta,
} from "@/components/studio/mp4-uploader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, NativeSelect, Textarea } from "@/components/ui/input";
import { apiFetch, copyToClipboard } from "@/lib/api-client";
import { PRODUCTION_STATUS_META, PUBLISH_STATUS_META } from "@/lib/constants";
import { findBannedTerms, sanitizeFlowPrompt } from "@/lib/sanitizer";
import { formatThaiDateTime } from "@/lib/time";
import type { MasterIngredient, ProductionWithRelations, PublishSlot, SomProduction } from "@/lib/types";
import { errorMessage } from "@/lib/utils";

interface Props {
  production: ProductionWithRelations;
  ingredients: MasterIngredient[];
  slot: PublishSlot | null;
  timezone: string;
  flowWorkerUrl?: string;
  wrapperEnabled: boolean;
  flowUrl: string;
  autoRun?: boolean;
}

type FormState = {
  title_th: string;
  flow_video_prompt_15s: string;
  flow_ingredient_prompt: string;
  fb_caption_th: string;
  fb_hashtags: string;
};

function toForm(p: SomProduction): FormState {
  return {
    title_th: p.title_th,
    flow_video_prompt_15s: p.flow_video_prompt_15s,
    flow_ingredient_prompt: p.flow_ingredient_prompt ?? "",
    fb_caption_th: p.fb_caption_th,
    fb_hashtags: p.fb_hashtags,
  };
}

export function ProductionEditor({
  production,
  ingredients,
  slot: initialSlot,
  timezone,
  flowWorkerUrl = "http://127.0.0.1:4100",
  wrapperEnabled,
  flowUrl,
  autoRun = false,
}: Props) {
  const router = useRouter();
  const [saved, setSaved] = useState<FormState>(() => toForm(production));
  const [form, setForm] = useState<FormState>(() => toForm(production));
  const [ingredientId, setIngredientId] = useState(production.ingredient_id ?? "");
  const [mp4Url, setMp4Url] = useState(production.mp4_storage_url);
  const [slot, setSlot] = useState<PublishSlot | null>(initialSlot);
  const [videoMeta, setVideoMeta] = useState<VideoClientMeta | null>(null);
  const [status, setStatus] = useState(production.status);
  const [errorBanner, setErrorBanner] = useState<string | null>(production.error_message);
  const [busy, setBusy] = useState<null | "save" | "schedule" | "generate" | "delete">(null);

  const dirty = useMemo(
    () => (Object.keys(form) as (keyof FormState)[]).some((k) => form[k] !== saved[k]),
    [form, saved],
  );
  const bannedTerms = useMemo(() => findBannedTerms(form.flow_video_prompt_15s), [form.flow_video_prompt_15s]);
  const ingredient = ingredients.find((i) => i.id === ingredientId) ?? production.ingredient;
  const statusMeta = PRODUCTION_STATUS_META[status];
  const canSchedule = Boolean(mp4Url) && !slot && status !== "PUBLISHED";

  const set = (key: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  async function copy(text: string, label: string) {
    try {
      await copyToClipboard(text);
      toast.success(`คัดลอก${label}แล้ว`);
    } catch {
      toast.error("คัดลอกไม่สำเร็จ ลองเลือกข้อความแล้วกด Ctrl+C");
    }
  }

  async function save(silent = false): Promise<boolean> {
    if (bannedTerms.length && !silent) {
      toast.warning(`พรอมต์ยังมีคำเสี่ยงโดน Flow บล็อก: ${bannedTerms.join(", ")}`);
    }
    setBusy("save");
    try {
      const { production: updated } = await apiFetch<{ production: SomProduction }>(`/api/productions/${production.id}`, {
        method: "PATCH",
        body: JSON.stringify({ ...form, ingredient_id: ingredientId || null }),
      });
      const next = toForm(updated);
      setSaved(next);
      setForm(next);
      if (!silent) toast.success("บันทึกการแก้ไขแล้ว");
      return true;
    } catch (e) {
      toast.error(errorMessage(e));
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function changeIngredient(id: string) {
    setIngredientId(id);
    try {
      await apiFetch(`/api/productions/${production.id}`, { method: "PATCH", body: JSON.stringify({ ingredient_id: id || null }) });
      toast.success("สลับลุคคุณชายส้มแล้ว");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  function autoSanitize() {
    const result = sanitizeFlowPrompt(form.flow_video_prompt_15s);
    setForm((f) => ({ ...f, flow_video_prompt_15s: result.text }));
    toast.success(result.replaced.length ? `แทนที่คำเสี่ยงแล้ว: ${result.replaced.join(", ")}` : "ไม่พบคำต้องห้าม");
  }

  async function schedule() {
    if (dirty && !(await save(true))) return;
    setBusy("schedule");
    const toastId = toast.loading(
      "กำลังจองสล็อตและอัปโหลดคลิปไปตั้งเวลารอไว้บนเพจ Facebook... (ใช้เวลาประมาณ 10-30 วินาที)",
    );
    try {
      const { slot: assigned } = await apiFetch<{ slot: PublishSlot }>("/api/schedule/auto-assign", {
        method: "POST",
        body: JSON.stringify({ production_id: production.id }),
      });
      toast.success(
        assigned.fb_reel_id
          ? `ส่งไปตั้งเวลาบนเพจ Facebook สำเร็จ! โพสต์อัตโนมัติ ${formatThaiDateTime(assigned.scheduled_at_utc, timezone)} (ปิดคอมได้เลย 100%)`
          : `จองคิวสำเร็จ! โพสต์ ${formatThaiDateTime(assigned.scheduled_at_utc, timezone)} (สล็อต ${assigned.slot_index}/3)`,
        { id: toastId },
      );
      setSlot(assigned);
      setStatus("SCHEDULED");
      router.refresh();
    } catch (e) {
      toast.error(errorMessage(e), { id: toastId });
    } finally {
      setBusy(null);
    }
  }

  async function generateViaWrapper() {
    if (dirty && !(await save(true))) return;
    setBusy("generate");
    const id = toast.loading("ส่งงานไปเจนผ่าน Flow API Wrapper... (อาจใช้เวลาหลายนาที)");
    try {
      const r = await apiFetch<{ production?: SomProduction }>(`/api/productions/${production.id}/generate?mode=WRAPPER_API`, {
        method: "POST",
      });
      if (r.production?.mp4_storage_url) {
        setVideoMeta(null);
        setMp4Url(r.production.mp4_storage_url);
        setStatus(r.production.status);
      }
      toast.success("เจนวิดีโอสำเร็จ!", { id });
      router.refresh();
    } catch (e) {
      toast.error(errorMessage(e), { id });
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!window.confirm("ลบโปรเจกต์นี้ (รวมถึงคิวโพสต์ที่ผูกอยู่) ใช่หรือไม่?")) return;
    setBusy("delete");
    try {
      await apiFetch(`/api/productions/${production.id}`, { method: "DELETE" });
      toast.success("ลบโปรเจกต์แล้ว");
      router.push("/studio");
      router.refresh();
    } catch (e) {
      toast.error(errorMessage(e));
      setBusy(null);
    }
  }

  return (
    <div className="grid gap-6">
      {/* ---------- Header ---------- */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
            <Badge variant="outline">
              {wrapperEnabled || production.generation_mode === "WRAPPER_API"
                ? "Flow Wrapper API (One-Click 1080p)"
                : "Assisted Queue"}
            </Badge>
            {slot ? (
              <Badge variant={PUBLISH_STATUS_META[slot.publish_status].variant}>
                {PUBLISH_STATUS_META[slot.publish_status].label} · {formatThaiDateTime(slot.scheduled_at_utc, timezone)}
              </Badge>
            ) : null}
          </div>
          <Label htmlFor="title_th" className="sr-only">
            ชื่อโปรเจกต์
          </Label>
          <Input id="title_th" value={form.title_th} onChange={set("title_th")} className="h-12 text-lg font-bold md:text-xl" />
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => save()} disabled={!dirty || busy !== null}>
            {busy === "save" ? <Loader2 className="animate-spin" /> : <Save />} บันทึกการแก้ไข
          </Button>
          <Button variant="ghost" size="icon" aria-label="ลบโปรเจกต์" onClick={remove} disabled={busy !== null}>
            <Trash2 className="text-destructive" />
          </Button>
        </div>
      </div>

      {errorBanner ? (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          <span>ข้อผิดพลาดก่อนหน้า: {errorBanner}</span>
          <Button type="button" variant="ghost" size="sm" onClick={() => setErrorBanner(null)}>
            ซ่อน
          </Button>
        </div>
      ) : null}

      {/* ---------- Auto Flow 1080p Runner (ด้านบนสุดเพื่อให้เห็นแถบสถานะสดทันที) ---------- */}
      <FlowAutoRunner
        productionId={production.id}
        timezone={timezone}
        flowWorkerUrl={flowWorkerUrl}
        autoStart={autoRun}
        alreadyScheduled={Boolean(slot) || status === "PUBLISHED"}
        onBeforeStart={async () => {
          setErrorBanner(null);
          return dirty ? await save(true) : true;
        }}
        onCompleted={({ production: updated, slot: newSlot }) => {
          setErrorBanner(null);
          setVideoMeta(null);
          setMp4Url(updated.mp4_storage_url);
          setStatus(updated.status);
          if (newSlot) setSlot(newSlot);
          router.refresh();
        }}
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        {/* ---------- Left: Ingredient + viral formula ---------- */}
        <div className="grid content-start gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Master Ingredient คุณชายส้ม</CardTitle>
              <CardDescription>รูปนี้ใช้เป็น Ingredient ใน Google Flow (Omni Flash 1.2)</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="mx-auto aspect-[9/16] w-full max-w-60 overflow-hidden rounded-xl border bg-muted">
                {ingredient?.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={ingredient.image_url} alt={ingredient.name} className="size-full object-cover" />
                ) : (
                  <div className="grid size-full place-items-center p-4 text-center text-sm text-muted-foreground">
                    ยังไม่มีรูป Ingredient
                    <br />
                    อัปโหลดได้ที่หน้าคลังตัวละคร
                  </div>
                )}
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="ingredient">สลับลุค</Label>
                <NativeSelect id="ingredient" value={ingredientId} onChange={(e) => void changeIngredient(e.target.value)}>
                  <option value="">— ไม่ระบุ (ใช้ลุคมาตรฐาน) —</option>
                  {ingredients.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name}
                      {i.is_default ? " ⭐" : ""}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="flex flex-wrap gap-2">
                {ingredient?.image_url ? (
                  <Button asChild variant="outline" size="sm">
                    <a href={ingredient.image_url} target="_blank" rel="noreferrer" download>
                      <Download /> ดาวน์โหลดรูป Ingredient
                    </a>
                  </Button>
                ) : null}
                <Button asChild variant="ghost" size="sm">
                  <Link href="/ingredients">
                    <Sparkles /> จัดการคลังตัวละคร
                  </Link>
                </Button>
              </div>
              <div className="grid gap-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="flow_ingredient_prompt">พรอมต์ Ingredient ใหม่ (Nano Banana)</Label>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={!form.flow_ingredient_prompt}
                    onClick={() => copy(form.flow_ingredient_prompt, "พรอมต์ Ingredient ")}
                  >
                    <Copy /> คัดลอก
                  </Button>
                </div>
                <Textarea
                  id="flow_ingredient_prompt"
                  value={form.flow_ingredient_prompt}
                  onChange={set("flow_ingredient_prompt")}
                  className="min-h-28 font-mono text-xs"
                  placeholder="ใช้สร้างภาพคุณชายส้มในชุด/ฉากเฉพาะของเรื่องนี้"
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>สูตรไวรัลที่ Gemini แกะมาให้</CardTitle>
              {production.candidate ? (
                <CardDescription>
                  ต้นฉบับจาก @{production.candidate.owner_username ?? "-"} ·{" "}
                  <a href={production.candidate.reel_url} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                    ดูคลิปต้นฉบับ <ExternalLink className="inline size-3" />
                  </a>
                </CardDescription>
              ) : null}
            </CardHeader>
            <CardContent>
              <p className="text-sm leading-relaxed whitespace-pre-line">
                {production.viral_formula_notes || "— ไม่มีบันทึก —"}
              </p>
            </CardContent>
          </Card>
        </div>

        {/* ---------- Right: Prompt + caption ---------- */}
        <div className="grid content-start gap-6">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>Video Prompt 15 วินาที (Google Flow)</CardTitle>
                {bannedTerms.length ? (
                  <Badge variant="destructive">
                    <ShieldAlert /> พบคำเสี่ยงโดนบล็อก {bannedTerms.length} คำ
                  </Badge>
                ) : (
                  <Badge variant="success">
                    <ShieldCheck /> ปลอดคำติดเซนเซอร์ Flow 100%
                  </Badge>
                )}
              </div>
              <CardDescription>Omni Flash 1.2 · Ingredients · แนวตั้ง 9:16 · 3 จังหวะ Hook / Escalation / Punchline</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3">
              <Label htmlFor="flow_video_prompt_15s" className="sr-only">
                Video Prompt
              </Label>
              <Textarea
                id="flow_video_prompt_15s"
                value={form.flow_video_prompt_15s}
                onChange={set("flow_video_prompt_15s")}
                className="min-h-72 font-mono text-xs"
                spellCheck={false}
              />
              {bannedTerms.length ? (
                <div className="flex flex-wrap items-center gap-2 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
                  คำเสี่ยง: {bannedTerms.join(", ")}
                  <Button size="sm" variant="destructive" onClick={autoSanitize}>
                    <Wand2 /> แทนที่อัตโนมัติ
                  </Button>
                </div>
              ) : null}
              <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
                <Button variant="velvet" size="lg" onClick={() => copy(form.flow_video_prompt_15s, " Video Prompt (15s) ")}>
                  <Copy /> คัดลอก Video Prompt (15s)
                </Button>
                <Button asChild variant="outline" size="lg">
                  <a href={flowUrl} target="_blank" rel="noreferrer">
                    <ExternalLink /> เปิด Google Flow
                  </a>
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>แคปชัน & แฮชแท็ก Facebook Reels</CardTitle>
              <CardDescription>บรรทัดแรกห้ามสปอยล์มุก · ปิดท้ายด้วยคำถามชวนคอมเมนต์</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="grid gap-1.5">
                <Label htmlFor="fb_caption_th">แคปชันภาษาไทย</Label>
                <Textarea id="fb_caption_th" value={form.fb_caption_th} onChange={set("fb_caption_th")} className="min-h-32" />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="fb_hashtags">แฮชแท็ก (7-8 แท็ก)</Label>
                <Input id="fb_hashtags" value={form.fb_hashtags} onChange={set("fb_hashtags")} />
              </div>
              <Button
                variant="outline"
                onClick={() => copy(`${form.fb_caption_th.trim()}\n\n${form.fb_hashtags.trim()}`, "แคปชัน + แฮชแท็ก ")}
              >
                <Copy /> คัดลอกแคปชัน + แฮชแท็ก
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* ---------- Bottom: Upload + preview + schedule ---------- */}
      <Card>
        <CardHeader>
          <CardTitle>อัปโหลดไฟล์ MP4 ด้วยตนเอง (โหมดสำรอง) &amp; พรีวิวคลิป</CardTitle>
          <CardDescription>
            ตรวจสเปกคลิปแนวตั้ง (ความสูง &gt; ความกว้าง) และความยาว {REELS_MIN_DURATION_SEC}–{REELS_MAX_DURATION_SEC} วินาทีตามข้อกำหนด Facebook Reels API ก่อนอัปโหลด
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-6 md:grid-cols-[minmax(0,1fr)_16rem]">
          <div className="grid content-start gap-4">
            <Mp4Uploader
              productionId={production.id}
              onUploaded={(p, meta) => {
                setMp4Url(p.mp4_storage_url);
                setVideoMeta(meta);
                setStatus(p.status);
                router.refresh();
              }}
            />
            {slot ? (
              <div className="flex items-center gap-2 rounded-lg bg-success/10 p-3 text-sm">
                <CheckCircle2 className="size-4 text-success" aria-hidden="true" />
                อยู่ในคิวแล้ว: {formatThaiDateTime(slot.scheduled_at_utc, timezone)} (สล็อต {slot.slot_index}/3) ·{" "}
                <Link href="/schedule" className="text-primary hover:underline">
                  ดูปฏิทินคิวโพสต์
                </Link>
              </div>
            ) : null}
            <Button variant="velvet" size="lg" onClick={schedule} disabled={!canSchedule || busy !== null}>
              {busy === "schedule" ? <Loader2 className="animate-spin" aria-hidden="true" /> : <CalendarPlus aria-hidden="true" />}
              ส่งเข้าคิวโพสต์อัตโนมัติ (จัดลงสล็อตว่างถัดไป)
            </Button>
            {!mp4Url ? <p className="text-xs text-muted-foreground">ต้องอัปโหลดไฟล์ MP4 ก่อนจึงจะส่งเข้าคิวได้</p> : null}
          </div>

          <div className="mx-auto flex w-full max-w-64 flex-col gap-2">
            <div className="relative aspect-[9/16] w-full overflow-hidden rounded-xl border bg-black">
              {mp4Url ? (
                <>
                  <video
                    key={mp4Url}
                    src={mp4Url}
                    width={256}
                    height={455}
                    controls
                    playsInline
                    preload="metadata"
                    {...({ loading: "lazy" } as Record<string, string>)}
                    onLoadedMetadata={(e) => {
                      const el = e.currentTarget;
                      if (Number.isFinite(el.duration) && el.duration > 0 && el.videoWidth > 0 && el.videoHeight > 0) {
                        setVideoMeta({
                          durationSec: el.duration,
                          width: el.videoWidth,
                          height: el.videoHeight,
                        });
                      }
                    }}
                    className="size-full object-contain"
                  />
                  {videoMeta ? (
                    <div
                      role="status"
                      aria-live="polite"
                      className="pointer-events-none absolute top-2 left-2 right-2 flex items-center justify-between gap-1"
                    >
                      <Badge variant="velvet" className="shadow-md">
                        <Timer aria-hidden="true" />
                        {formatExactSeconds(videoMeta.durationSec)}
                      </Badge>
                      <span className="rounded-full bg-black/75 px-2 py-0.5 font-mono text-[11px] font-medium text-white backdrop-blur">
                        {videoMeta.width}×{videoMeta.height}
                      </span>
                    </div>
                  ) : null}
                </>
              ) : (
                <div className="grid size-full place-items-center p-4 text-center text-sm text-white/60">
                  พรีวิวแนวตั้ง 9:16
                </div>
              )}
            </div>

            {videoMeta ? (
              <div className="flex flex-wrap items-center justify-between gap-1 rounded-lg border bg-muted/50 px-3 py-1.5 text-xs">
                <span className="font-medium">
                  ความยาวจริง: <strong>{formatExactSeconds(videoMeta.durationSec)}</strong>
                </span>
                {videoMeta.height > videoMeta.width &&
                videoMeta.durationSec >= REELS_MIN_DURATION_SEC &&
                videoMeta.durationSec <= REELS_MAX_DURATION_SEC ? (
                  <Badge variant="success">ผ่านเกณฑ์ Reels</Badge>
                ) : (
                  <Badge variant="destructive">ไม่ตรงสเปก Reels</Badge>
                )}
              </div>
            ) : null}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
