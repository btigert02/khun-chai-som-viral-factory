"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ClipboardPaste,
  ExternalLink,
  Eye,
  Heart,
  Loader2,
  MessageCircle,
  Plus,
  Radar,
  RotateCcw,
  Sparkles,
  Timer,
  Undo2,
  X,
  Zap,
} from "lucide-react";
import { EmptyState } from "@/components/page-parts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CoverImage } from "@/components/ui/cover-image";
import { Input, Label, NativeSelect } from "@/components/ui/input";
import { apiFetch } from "@/lib/api-client";
import { CANDIDATE_STATUS_META } from "@/lib/constants";
import type { CandidateStatus, MasterIngredient, SomProduction, ViralCandidate } from "@/lib/types";
import { cn, compactNumber, errorMessage, formatDuration } from "@/lib/utils";

type Filter = CandidateStatus | "ALL";
const FILTERS: { value: Filter; label: string }[] = [
  { value: "NEW", label: "ใหม่" },
  { value: "ADAPTED", label: "แปลงบทแล้ว" },
  { value: "SKIPPED", label: "ข้ามแล้ว" },
  { value: "ALL", label: "ทั้งหมด" },
];

const IG_REEL_CLIENT_RE =
  /^(?:https?:\/\/)?(?:(?:www|m)\.)?instagram\.com\/(?:[A-Za-z0-9._]+\/)?(?:reel|reels|p)\/[A-Za-z0-9_-]+/i;

function isValidIgReelUrl(value: string): boolean {
  return IG_REEL_CLIENT_RE.test(value.trim());
}

function normalizeSource(input: string): string {
  const v = input.trim();
  if (v.startsWith("#")) return v.replace(/\s+/g, "");
  return v
    .replace(/^@/, "")
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, "")
    .replace(/[/?#].*$/, "");
}

export function ViralRadar({
  sources: initialSources,
  candidates,
  ingredients,
}: {
  sources: string[];
  candidates: ViralCandidate[];
  ingredients: MasterIngredient[];
}) {
  const router = useRouter();
  const quickInputRef = useRef<HTMLInputElement>(null);

  const [quickUrl, setQuickUrl] = useState("");
  const [quickTouched, setQuickTouched] = useState(false);
  const [quickInvalid, setQuickInvalid] = useState(false);
  const [quickRunning, setQuickRunning] = useState(false);
  const [quickAutoMode, setQuickAutoMode] = useState(false);

  const [sources, setSources] = useState(initialSources);
  const [newSource, setNewSource] = useState("");
  const [savingSources, setSavingSources] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [filter, setFilter] = useState<Filter>("NEW");
  const [ingredientId, setIngredientId] = useState(
    ingredients.find((i) => i.is_default)?.id ?? ingredients[0]?.id ?? "",
  );
  const [busyId, setBusyId] = useState<string | null>(null);

  function handleQuickUrlChange(value: string) {
    setQuickUrl(value);
    if (quickInvalid && isValidIgReelUrl(value)) {
      setQuickInvalid(false);
    }
  }

  function handleQuickUrlBlur() {
    if (!quickTouched || !quickUrl.trim()) return;
    setQuickInvalid(!isValidIgReelUrl(quickUrl));
  }

  async function pasteQuickUrl() {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) {
        toast.info("ไม่มีข้อความในคลิปบอร์ด");
        return;
      }
      setQuickTouched(true);
      setQuickUrl(text);
      setQuickInvalid(!isValidIgReelUrl(text));
      quickInputRef.current?.focus();
    } catch {
      toast.error("เบราว์เซอร์ไม่อนุญาตให้อ่านคลิปบอร์ด กรุณากด Ctrl+V วางลิงก์ในช่องโดยตรง");
    }
  }

  async function submitQuickReel(e: FormEvent) {
    e.preventDefault();
    setQuickTouched(true);
    if (!isValidIgReelUrl(quickUrl)) {
      setQuickInvalid(true);
      quickInputRef.current?.focus();
      return;
    }
    setQuickInvalid(false);
    setQuickRunning(true);
    const id = toast.loading(
      "กำลังดึงคลิปผ่าน Apify และส่งให้ Gemini 3.5 Flash แปลงบทคุณชายส้ม 15 วินาที... (ประมาณ 20-60 วินาที)",
    );
    try {
      const r = await apiFetch<{
        production: SomProduction;
        analysis_source: string;
        sanitized_terms: string[];
      }>("/api/quick-reel", {
        method: "POST",
        body: JSON.stringify({
          reel_url: quickUrl.trim(),
          ingredient_id: ingredientId || null,
        }),
      });
      const sourceLabel =
        r.analysis_source === "VIDEO"
          ? "วิเคราะห์จากวิดีโอจริง"
          : r.analysis_source === "THUMBNAIL"
            ? "วิเคราะห์จากภาพปก + แคปชัน"
            : "วิเคราะห์จากแคปชัน";
      toast.success(`ดึงคลิปและแปลงบทสำเร็จ (${sourceLabel})! กำลังเปิดหน้าสตูดิโอ...`, { id });
      setQuickUrl("");
      setQuickTouched(false);
      router.push(quickAutoMode ? `/studio/${r.production.id}?autorun=1` : `/studio/${r.production.id}`);
    } catch (err) {
      toast.error(errorMessage(err), { id });
      setQuickRunning(false);
    }
  }

  async function persistSources(next: string[]) {
    setSavingSources(true);
    try {
      await apiFetch("/api/schedule/config", { method: "PUT", body: JSON.stringify({ target_ig_sources: next }) });
      setSources(next);
      toast.success("บันทึกรายชื่อเพจ IG ต้นทางแล้ว");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSavingSources(false);
    }
  }

  function addSource(e: FormEvent) {
    e.preventDefault();
    const value = normalizeSource(newSource);
    if (!value) return;
    if (sources.some((s) => s.toLowerCase() === value.toLowerCase())) {
      toast.info("มีเพจนี้อยู่ในรายชื่อแล้ว");
      return;
    }
    setNewSource("");
    void persistSources([...sources, value]);
  }

  async function scan() {
    if (!sources.length) {
      toast.error("เพิ่มชื่อเพจ IG ต้นทางอย่างน้อย 1 เพจก่อน");
      return;
    }
    setScanning(true);
    const id = toast.loading("กำลังกวาด Reels ไวรัล 7 วันล่าสุดผ่าน Apify... (อาจใช้เวลา 1-3 นาที)");
    try {
      const r = await apiFetch<{ scanned: number; saved: number }>("/api/scrape-ig", {
        method: "POST",
        body: JSON.stringify({ sources }),
      });
      toast.success(`สแกนเสร็จ! พบ ${r.scanned} รายการ บันทึกคลิปไวรัล ${r.saved} คลิป`, { id });
      setFilter("NEW");
      router.refresh();
    } catch (e) {
      toast.error(errorMessage(e), { id });
    } finally {
      setScanning(false);
    }
  }

  async function adapt(candidate: ViralCandidate, autoFlow = false) {
    setBusyId(candidate.id);
    const id = toast.loading(
      autoFlow
        ? "Gemini กำลังแปลงบท และเตรียมสั่งสร้างคลิป 1080p ใน Google Flow ต่อทันที..."
        : "Gemini กำลังดูคลิปต้นฉบับและแปลงบทเป็นคุณชายส้ม 15 วินาที...",
    );
    try {
      const r = await apiFetch<{ production: SomProduction; analysis_source: string; sanitized_terms: string[] }>(
        "/api/adapt-script",
        { method: "POST", body: JSON.stringify({ candidate_id: candidate.id, ingredient_id: ingredientId || null }) },
      );
      const sourceLabel =
        r.analysis_source === "VIDEO"
          ? "วิเคราะห์จากวิดีโอจริง"
          : r.analysis_source === "THUMBNAIL"
            ? "วิเคราะห์จากภาพปก + แคปชัน"
            : "วิเคราะห์จากแคปชัน";
      toast.success(`แปลงบทสำเร็จ (${sourceLabel}) กำลังพาไปที่สตูดิโอ...`, { id });
      router.push(autoFlow ? `/studio/${r.production.id}?autorun=1` : `/studio/${r.production.id}`);
    } catch (e) {
      toast.error(errorMessage(e), { id });
      setBusyId(null);
    }
  }

  async function setStatus(candidate: ViralCandidate, status: CandidateStatus) {
    setBusyId(candidate.id);
    try {
      await apiFetch(`/api/candidates/${candidate.id}`, { method: "PATCH", body: JSON.stringify({ status }) });
      router.refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusyId(null);
    }
  }

  const filtered = filter === "ALL" ? candidates : candidates.filter((c) => c.status === filter);

  return (
    <div className="grid gap-6">
      {/* ---------- ทางด่วน 1 คลิป: วางลิงก์ Instagram Reel แล้วแปลงเป็นคุณชายส้มทันที ---------- */}
      <Card className="border-primary/40 shadow-md">
        <CardHeader>
          <CardTitle id="quick-reel-heading" className="flex items-center gap-2">
            <Zap className="size-5 text-primary" aria-hidden="true" />
            วางลิงก์ Instagram Reel ด่วน 1 คลิป
          </CardTitle>
          <CardDescription>
            เจอคลิปไวรัลจากมือถือ ก๊อปลิงก์มาวางที่นี่เพื่อให้ Apify ดึงวิดีโอและส่งต่อให้ Gemini แปลงเป็นพรอมต์คุณชายส้ม 15 วินาทีทันทีโดยไม่ต้องสแกนทั้งเพจ
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            aria-labelledby="quick-reel-heading"
            action="/api/quick-reel"
            method="POST"
            noValidate
            onSubmit={submitQuickReel}
            className="grid gap-4"
          >
            <div className="grid gap-1.5">
              <Label htmlFor="quick-reel-url">ลิงก์คลิป Instagram Reel</Label>
              <span id="quick-reel-hint" className="text-xs text-muted-foreground">
                รูปแบบที่รองรับ: <code>https://www.instagram.com/reel/...</code> หรือลิงก์ที่กดแชร์จากแอป IG บนมือถือ
              </span>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  ref={quickInputRef}
                  id="quick-reel-url"
                  name="reel_url"
                  type="url"
                  inputMode="url"
                  enterKeyHint="go"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  placeholder="https://www.instagram.com/reel/ABC123xyz/"
                  value={quickUrl}
                  aria-invalid={quickInvalid ? "true" : "false"}
                  aria-describedby={quickInvalid ? "quick-reel-hint quick-reel-error" : "quick-reel-hint"}
                  onChange={(e) => {
                    setQuickTouched(true);
                    handleQuickUrlChange(e.target.value);
                  }}
                  onBlur={handleQuickUrlBlur}
                  className={cn("flex-1 font-mono text-xs sm:text-sm", quickInvalid && "border-destructive bg-destructive/5")}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={pasteQuickUrl}
                  disabled={quickRunning}
                  className="shrink-0"
                >
                  <ClipboardPaste aria-hidden="true" /> วางลิงก์
                </Button>
              </div>
              {quickInvalid ? (
                <p id="quick-reel-error" role="alert" className="text-xs font-medium text-destructive">
                  <span role="img" aria-label="ข้อผิดพลาด">
                    ❌
                  </span>{" "}
                  กรุณาวางลิงก์ Instagram Reel ที่ถูกต้อง เช่น https://www.instagram.com/reel/ABC123xyz/
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="grid gap-1.5 sm:w-80">
                <Label htmlFor="quick-ingredient-pick" className="text-xs text-muted-foreground">
                  ลุคคุณชายส้มที่ใช้แปลงบท
                </Label>
                <NativeSelect
                  id="quick-ingredient-pick"
                  name="ingredient_id"
                  value={ingredientId}
                  onChange={(e) => setIngredientId(e.target.value)}
                >
                  {!ingredients.length ? <option value="">ลุคมาตรฐาน (ยังไม่ได้อัปโหลดรูป)</option> : null}
                  {ingredients.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name}
                      {i.is_default ? " ⭐" : ""}
                    </option>
                  ))}
                </NativeSelect>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  type="submit"
                  variant="outline"
                  size="lg"
                  disabled={quickRunning}
                  onClick={() => setQuickAutoMode(false)}
                >
                  {quickRunning && !quickAutoMode ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Sparkles aria-hidden="true" />}
                  แปลงบทก่อน (ตรวจเอง)
                </Button>
                <Button
                  type="submit"
                  variant="velvet"
                  size="lg"
                  disabled={quickRunning}
                  onClick={() => setQuickAutoMode(true)}
                >
                  {quickRunning && quickAutoMode ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Zap aria-hidden="true" />}
                  {quickRunning && quickAutoMode
                    ? "กำลังดึงคลิป & เดินสายพาน..."
                    : "Full Auto: เจน 1080p & ตั้งเวลา FB"}
                </Button>
              </div>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* ---------- เรดาร์กวาดทั้งเพจรอบ 7 วัน ---------- */}
      <Card>
        <CardHeader>
          <CardTitle id="radar-sources-heading" className="flex items-center gap-2">
            <Radar className="size-5 text-primary" aria-hidden="true" /> เพจ IG ต้นทางสำหรับเรดาร์ไวรัล
          </CardTitle>
          <CardDescription>
            ใส่ชื่อบัญชี Instagram (เช่น the.meow.moves) ระบบจะดึงคลิปใหม่ในรอบ 7 วัน สูงสุด 10 คลิปต่อเพจเพื่อประหยัดเครดิต Apify
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <ul role="list" className="flex flex-wrap gap-2" aria-label="รายชื่อเพจต้นทาง">
            {sources.map((s) => (
              <li key={s} className="flex items-center gap-1 rounded-full border bg-secondary py-1 pr-1 pl-3 text-sm text-secondary-foreground">
                {s.startsWith("#") ? s : `@${s}`}
                <button
                  type="button"
                  className="grid size-6 cursor-pointer place-items-center rounded-full hover:bg-background/70 disabled:opacity-50"
                  aria-label={`ลบ ${s}`}
                  disabled={savingSources}
                  onClick={() => void persistSources(sources.filter((x) => x !== s))}
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
            {!sources.length ? <li className="text-sm text-muted-foreground">ยังไม่มีเพจต้นทาง</li> : null}
          </ul>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
            <form aria-labelledby="radar-sources-heading" onSubmit={addSource} className="flex flex-1 gap-2">
              <div className="flex-1">
                <Label htmlFor="new-source" className="sr-only">
                  ชื่อเพจ IG
                </Label>
                <Input
                  id="new-source"
                  name="source"
                  placeholder="เพิ่มชื่อเพจ IG เช่น @pubity หรือวางลิงก์โปรไฟล์"
                  value={newSource}
                  onChange={(e) => setNewSource(e.target.value)}
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                />
              </div>
              <Button type="submit" variant="outline" disabled={savingSources || !newSource.trim()}>
                <Plus aria-hidden="true" /> เพิ่ม
              </Button>
            </form>
            <Button variant="velvet" size="lg" onClick={scan} disabled={scanning}>
              {scanning ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Radar aria-hidden="true" />}
              สแกนคลิปไวรัล 7 วันล่าสุด
            </Button>
          </div>
        </CardContent>
      </Card>

      <section aria-label="คลิปไวรัล">
        <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div className="flex flex-wrap gap-1 rounded-lg bg-muted p-1" role="tablist" aria-label="กรองสถานะ">
            {FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                role="tab"
                aria-selected={filter === f.value}
                onClick={() => setFilter(f.value)}
                className={cn(
                  "cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                  filter === f.value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {f.label}
                <span className="ml-1 text-xs opacity-70">
                  ({f.value === "ALL" ? candidates.length : candidates.filter((c) => c.status === f.value).length})
                </span>
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <Label htmlFor="ingredient-pick" className="shrink-0 text-xs text-muted-foreground">
              ลุคคุณชายส้มที่ใช้แปลงบท
            </Label>
            <NativeSelect
              id="ingredient-pick"
              className="w-64"
              value={ingredientId}
              onChange={(e) => setIngredientId(e.target.value)}
            >
              {!ingredients.length ? <option value="">ลุคมาตรฐาน (ยังไม่ได้อัปโหลดรูป)</option> : null}
              {ingredients.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                  {i.is_default ? " ⭐" : ""}
                </option>
              ))}
            </NativeSelect>
          </div>
        </div>

        {!filtered.length ? (
          <EmptyState
            icon={<Radar className="size-5" />}
            title="ยังไม่มีคลิปในหมวดนี้"
            description="วางลิงก์คลิปด่วนด้านบน หรือกดปุ่ม “สแกนคลิปไวรัล 7 วันล่าสุด” เพื่อเริ่มกวาดหา Reels"
          />
        ) : (
          <ul role="list" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {filtered.map((c, idx) => {
              const meta = CANDIDATE_STATUS_META[c.status];
              const busy = busyId === c.id;
              return (
                <li key={c.id}>
                  <Card className="flex h-full flex-col overflow-hidden">
                    <div className="relative aspect-[9/16] max-h-80 w-full overflow-hidden bg-muted">
                      <CoverImage
                        src={c.thumbnail_url}
                        fallbackSrc={ingredients.find((i) => i.id === ingredientId)?.image_url ?? ingredients[0]?.image_url}
                        alt={`ปกคลิปของ @${c.owner_username ?? "-"}`}
                        placeholder="🎬"
                      />
                      <div className="absolute top-2 left-2 flex gap-1">
                        <Badge variant="velvet">#{idx + 1}</Badge>
                        <Badge variant={meta.variant} className="bg-card/90 backdrop-blur">
                          {meta.label}
                        </Badge>
                      </div>
                      <div className="absolute right-2 bottom-2 rounded-md bg-black/70 px-2 py-0.5 text-xs text-white">
                        <Timer className="mr-1 inline size-3" aria-hidden="true" />
                        {formatDuration(c.duration_sec)}
                      </div>
                    </div>
                    <div className="flex flex-1 flex-col gap-3 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-semibold">@{c.owner_username ?? "unknown"}</p>
                        <a
                          href={c.reel_url}
                          target="_blank"
                          rel="noreferrer"
                          className="flex shrink-0 items-center gap-1 text-xs text-primary hover:underline"
                        >
                          ดูคลิปต้นฉบับ <ExternalLink className="size-3" aria-hidden="true" />
                        </a>
                      </div>
                      {c.original_caption ? (
                        <p className="line-clamp-2 text-xs text-muted-foreground">{c.original_caption}</p>
                      ) : null}
                      <dl className="grid grid-cols-3 gap-2 text-center text-xs">
                        <div className="rounded-md bg-muted p-2">
                          <dt className="sr-only">ยอดวิว</dt>
                          <dd className="flex items-center justify-center gap-1 font-semibold">
                            <Eye className="size-3.5" aria-hidden="true" /> {compactNumber(c.views_count)}
                          </dd>
                        </div>
                        <div className="rounded-md bg-muted p-2">
                          <dt className="sr-only">ยอดไลก์</dt>
                          <dd className="flex items-center justify-center gap-1 font-semibold">
                            <Heart className="size-3.5" aria-hidden="true" /> {compactNumber(c.likes_count)}
                          </dd>
                        </div>
                        <div className="rounded-md bg-muted p-2">
                          <dt className="sr-only">คอมเมนต์</dt>
                          <dd className="flex items-center justify-center gap-1 font-semibold">
                            <MessageCircle className="size-3.5" aria-hidden="true" /> {compactNumber(c.comments_count)}
                          </dd>
                        </div>
                      </dl>
                      <p className="text-xs text-muted-foreground">
                        Viral Score: <span className="font-semibold text-foreground">{compactNumber(c.viral_score)}</span>
                      </p>
                      <div className="mt-auto grid gap-2">
                        <Button
                          variant="velvet"
                          className="w-full"
                          disabled={busy}
                          onClick={() => adapt(c, true)}
                        >
                          {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Zap aria-hidden="true" />}
                          Full Auto 1080p &amp; จัดคิว FB
                        </Button>
                        <div className="flex gap-2">
                          <Button variant="outline" size="sm" className="flex-1" disabled={busy} onClick={() => adapt(c, false)}>
                            <Sparkles aria-hidden="true" />
                            {c.status === "ADAPTED" ? "แปลงบทอีกเวอร์ชัน" : "แปลงบทก่อน"}
                          </Button>
                          {c.status === "SKIPPED" ? (
                            <Button variant="outline" size="icon" className="size-8" aria-label="กู้คืนคลิปนี้" disabled={busy} onClick={() => setStatus(c, "NEW")}>
                              <Undo2 aria-hidden="true" />
                            </Button>
                          ) : c.status === "NEW" ? (
                            <Button variant="outline" size="icon" className="size-8" aria-label="ข้ามคลิปนี้" disabled={busy} onClick={() => setStatus(c, "SKIPPED")}>
                              <X aria-hidden="true" />
                            </Button>
                          ) : (
                            <Button variant="outline" size="icon" className="size-8" aria-label="ย้ายกลับไปหมวดใหม่" disabled={busy} onClick={() => setStatus(c, "NEW")}>
                              <RotateCcw aria-hidden="true" />
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
