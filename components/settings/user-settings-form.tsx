"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import {
  BookOpen,
  Bot,
  CalendarClock,
  CheckCircle2,
  Compass,
  Crown,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, NativeSelect, Textarea } from "@/components/ui/input";
import { apiFetch } from "@/lib/api-client";
import { TIME_RE } from "@/lib/time";
import type { PublicUserSettings } from "@/lib/types";
import { errorMessage } from "@/lib/utils";

interface Props {
  initialSettings: PublicUserSettings;
}

function SourceBadge({ source }: { source: "USER" | "OWNER_ENV" | "NONE" }) {
  if (source === "USER") {
    return <Badge variant="success">ตั้งค่าเฉพาะบัญชีคุณแล้ว ✓</Badge>;
  }
  if (source === "OWNER_ENV") {
    return <Badge variant="velvet">ใช้ค่าเดิมของ Admin อัตโนมัติ ✓</Badge>;
  }
  return <Badge variant="warning">ยังไม่ได้ตั้งค่า</Badge>;
}

function SecretToggleField({
  id,
  name,
  label,
  value,
  onChange,
  maskedPreview,
  source,
  helperText,
  onTest,
  testing,
  onClearCustom,
}: {
  id: string;
  name: string;
  label: string;
  value: string;
  onChange: (val: string) => void;
  maskedPreview: string | null;
  source: "USER" | "OWNER_ENV" | "NONE";
  helperText: string;
  onTest: () => void;
  testing: boolean;
  onClearCustom?: () => void;
}) {
  const [revealed, setRevealed] = useState(false);

  return (
    <div className="grid gap-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label htmlFor={id} className="font-medium">
          {label}
        </Label>
        <SourceBadge source={source} />
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Input
            id={id}
            name={name}
            type={revealed ? "text" : "password"}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={
              maskedPreview
                ? `บันทึกไว้แล้ว (${maskedPreview}) — เว้นว่างได้หากไม่ต้องการเปลี่ยน`
                : "วางคีย์ของคุณที่นี่..."
            }
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-describedby={`${id}-help`}
            className="pr-11 font-mono text-xs"
          />
          <button
            type="button"
            aria-pressed={revealed}
            aria-label={revealed ? `ซ่อน ${label}` : `แสดง ${label}`}
            onClick={() => setRevealed((v) => !v)}
            className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted-foreground hover:text-foreground"
          >
            {revealed ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
          </button>
        </div>

        <div className="flex shrink-0 gap-1.5">
          <Button type="button" variant="outline" size="sm" className="h-10" disabled={testing} onClick={onTest}>
            {testing ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <ShieldCheck className="size-4" aria-hidden="true" />}
            ทดสอบเชื่อมต่อ
          </Button>
          {source === "USER" && onClearCustom ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-10 text-destructive"
              aria-label={`ล้างคีย์ ${label} ที่บันทึกไว้`}
              title="ล้างคีย์ที่ตั้งเอง"
              onClick={onClearCustom}
            >
              <Trash2 className="size-4" aria-hidden="true" />
            </Button>
          ) : null}
        </div>
      </div>

      <p id={`${id}-help`} className="text-xs text-muted-foreground">
        {helperText}
      </p>
    </div>
  );
}

export function UserSettingsForm({ initialSettings }: Props) {
  const router = useRouter();
  const [settings, setSettings] = useState<PublicUserSettings>(initialSettings);

  // คีย์ลับ (ส่งเฉพาะตอนผู้ใช้พิมพ์ค่าใหม่)
  const [geminiKey, setGeminiKey] = useState("");
  const [apifyToken, setApifyToken] = useState("");
  const [fbToken, setFbToken] = useState("");

  // ค่าทั่วไป
  const [geminiModel, setGeminiModel] = useState(initialSettings.gemini_model);
  const [apifyActorId, setApifyActorId] = useState(initialSettings.apify_actor_id);
  const [fbPageId, setFbPageId] = useState(initialSettings.fb_page_id ?? "");
  const [slot1, setSlot1] = useState(initialSettings.active_slots[0] ?? "07:00");
  const [slot2, setSlot2] = useState(initialSettings.active_slots[1] ?? "11:00");
  const [slot3, setSlot3] = useState(initialSettings.active_slots[2] ?? "18:00");
  const [maxPerDay, setMaxPerDay] = useState<number>(initialSettings.max_per_day);
  const [timezone, setTimezone] = useState(initialSettings.timezone);
  const [igSourcesText, setIgSourcesText] = useState(initialSettings.target_ig_sources.join(", "));
  const [personaName, setPersonaName] = useState(initialSettings.persona_name);
  const [characterDesc, setCharacterDesc] = useState(initialSettings.default_character_desc);
  const [hashtags, setHashtags] = useState(initialSettings.default_hashtags);
  const [flowWorkerUrl, setFlowWorkerUrl] = useState(initialSettings.flow_worker_url);

  const [slotError, setSlotError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [testingTarget, setTestingTarget] = useState<null | "gemini" | "apify" | "facebook">(null);

  function validateSlotsInput(): string[] | null {
    const raw = [slot1, slot2, slot3].map((s) => s.trim()).filter(Boolean);
    if (raw.length === 0) {
      setSlotError("กรุณาระบุเวลาโพสต์อย่างน้อย 1 เวลา (เช่น 07:00)");
      return null;
    }
    if (raw.some((s) => !TIME_RE.test(s))) {
      setSlotError("เวลาโพสต์ต้องเป็นรูปแบบ 24 ชั่วโมง HH:mm เช่น 07:00, 11:00, 18:00");
      return null;
    }
    if (new Set(raw).size !== raw.length) {
      setSlotError("เวลาโพสต์ทั้ง 3 ช่องต้องไม่ซ้ำกัน");
      return null;
    }
    setSlotError(null);
    return raw;
  }

  async function testConnection(target: "gemini" | "apify" | "facebook") {
    setTestingTarget(target);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>("/api/settings/test", {
        method: "POST",
        body: JSON.stringify({
          target,
          gemini_api_key: geminiKey.trim() || undefined,
          apify_api_token: apifyToken.trim() || undefined,
          fb_page_id: fbPageId.trim() || undefined,
          fb_page_access_token: fbToken.trim() || undefined,
        }),
      });
      if (res.ok) {
        toast.success(res.message);
      } else {
        toast.error(res.message);
      }
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setTestingTarget(null);
    }
  }

  async function clearSecret(kind: "gemini" | "apify" | "facebook") {
    setSaving(true);
    try {
      const res = await apiFetch<{ settings: PublicUserSettings }>("/api/settings", {
        method: "PUT",
        body: JSON.stringify({
          clear_gemini_key: kind === "gemini" ? true : undefined,
          clear_apify_token: kind === "apify" ? true : undefined,
          clear_fb_token: kind === "facebook" ? true : undefined,
        }),
      });
      setSettings(res.settings);
      toast.success(
        res.settings.is_owner_admin
          ? "รีเซ็ตกลับไปใช้คีย์หลักเดิมของ Admin เรียบร้อยแล้ว"
          : "ลบคีย์ที่บันทึกไว้ออกจากบัญชีของคุณแล้ว",
      );
      router.refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setStatusMessage(null);

    const validSlots = validateSlotsInput();
    if (!validSlots) {
      document.getElementById("slot-1")?.focus();
      return;
    }

    setSaving(true);
    try {
      const igList = igSourcesText
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean);

      const res = await apiFetch<{ settings: PublicUserSettings }>("/api/settings", {
        method: "PUT",
        body: JSON.stringify({
          gemini_api_key: geminiKey.trim() || undefined,
          gemini_model: geminiModel.trim(),
          apify_api_token: apifyToken.trim() || undefined,
          apify_actor_id: apifyActorId.trim(),
          fb_page_id: fbPageId.trim() || null,
          fb_page_access_token: fbToken.trim() || undefined,
          active_slots: validSlots,
          max_per_day: Math.min(maxPerDay, validSlots.length),
          timezone: timezone.trim(),
          target_ig_sources: igList,
          persona_name: personaName.trim(),
          default_character_desc: characterDesc.trim(),
          default_hashtags: hashtags.trim(),
          flow_worker_url: flowWorkerUrl.trim(),
        }),
      });

      setSettings(res.settings);
      setGeminiKey("");
      setApifyToken("");
      setFbToken("");
      setStatusMessage("บันทึกการตั้งค่าส่วนตัวของคุณเรียบร้อยแล้ว!");
      toast.success("บันทึกการตั้งค่ารายบุคคลสำเร็จ!");
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  function launchTour() {
    window.dispatchEvent(new CustomEvent("kcs:start-tour"));
  }

  return (
    <div className="grid gap-6">
      {/* แถบสรุปสถานะการตั้งค่าเฉพาะบุคคล */}
      <Card className="border-primary/40 bg-primary/5">
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1 text-sm">
            <div className="flex flex-wrap items-center gap-2 font-semibold">
              {settings.is_owner_admin ? (
                <>
                  <Crown className="size-4 text-primary" aria-hidden="true" />
                  <span>บัญชีผู้ดูแลระบบหลัก ({settings.email})</span>
                  <Badge variant="velvet">ใช้ค่าตั้งต้นเดิมอัตโนมัติ ✓</Badge>
                </>
              ) : (
                <>
                  <Sparkles className="size-4 text-primary" aria-hidden="true" />
                  <span>โปรไฟล์การตั้งค่าส่วนตัว ({settings.email})</span>
                  <Badge variant="secondary">แยกอิสระเฉพาะคุณ</Badge>
                </>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {settings.is_owner_admin
                ? "ระบบเชื่อมต่อค่าเดิมทั้งหมดที่คุณตั้งไว้ก่อนหน้า (Gemini, Apify, เพจ Khun Chai Som และสล็อตโพสต์) ให้พร้อมใช้งานทันที โดยสามารถปรับเปลี่ยนเพิ่มเติมในหน้านี้ได้ตลอดเวลา"
                : "ข้อมูลคีย์ API, เพจ Facebook, เวลาโพสต์ และคลังคลิปของคุณถูกแยกเป็นส่วนตัวเฉพาะบัญชี Google นี้ ไม่ปะปนกับผู้ใช้อื่น"}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={launchTour}>
              <Compass className="size-4 text-primary" aria-hidden="true" />
              พาทัวร์การตั้งค่า
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/guide">
                <BookOpen className="size-4" aria-hidden="true" />
                คู่มือวิธีขอคีย์ API
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>

      <form
        id="user-settings-form"
        action="/api/settings"
        method="POST"
        aria-labelledby="settings-form-heading"
        onSubmit={handleSubmit}
        className="grid gap-6"
      >
        <h2 id="settings-form-heading" className="sr-only">
          แบบฟอร์มตั้งค่าระบบรายบุคคล
        </h2>

        {/* 1) AI & Scraper Keys */}
        <Card id="tour-anchor-keys">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <KeyRound className="size-5 text-primary" aria-hidden="true" />
              1. คีย์ AI แปลงบท (Google Gemini) & ตัวดึงคลิปไวรัล (Apify)
            </CardTitle>
            <CardDescription>
              คีย์ทั้งหมดถูกเข้ารหัสเก็บฝั่งเซิร์ฟเวอร์เท่านั้น ไม่ส่งค่าจริงกลับมาแสดงบนเบราว์เซอร์
            </CardDescription>
          </CardHeader>
          <CardContent>
            <fieldset className="grid gap-5 border-0 p-0 m-0">
              <legend className="sr-only">การตั้งค่าคีย์ Gemini และ Apify</legend>

              <SecretToggleField
                id="gemini-api-key"
                name="gemini_api_key"
                label="Google Gemini API Key"
                value={geminiKey}
                onChange={setGeminiKey}
                maskedPreview={settings.gemini_key_masked}
                source={settings.gemini_key_source}
                helperText="ใช้สำหรับดูวิดีโอไวรัลต้นฉบับและแต่งบท 15 วินาที (ขอฟรีได้ที่ aistudio.google.com/apikey)"
                onTest={() => void testConnection("gemini")}
                testing={testingTarget === "gemini"}
                onClearCustom={() => void clearSecret("gemini")}
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="gemini-model">โมเดล Gemini หลัก</Label>
                  <NativeSelect
                    id="gemini-model"
                    name="gemini_model"
                    value={geminiModel}
                    onChange={(e) => setGeminiModel(e.target.value)}
                  >
                    <option value="gemini-3.5-flash">gemini-3.5-flash (แนะนำ — เร็วและแม่นยำ)</option>
                    <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (ประหยัดโควตาสูงสุด)</option>
                    <option value="gemini-flash-latest">gemini-flash-latest (รุ่นเสถียรอัตโนมัติ)</option>
                  </NativeSelect>
                </div>

                <div className="grid gap-1.5">
                  <Label htmlFor="apify-actor-id">Apify Actor สำหรับดึง IG Reels</Label>
                  <Input
                    id="apify-actor-id"
                    name="apify_actor_id"
                    value={apifyActorId}
                    onChange={(e) => setApifyActorId(e.target.value)}
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    className="font-mono text-xs"
                  />
                </div>
              </div>

              <SecretToggleField
                id="apify-api-token"
                name="apify_api_token"
                label="Apify API Token"
                value={apifyToken}
                onChange={setApifyToken}
                maskedPreview={settings.apify_token_masked}
                source={settings.apify_token_source}
                helperText="ใช้สำหรับกวาด Reels ไวรัลและดึงลิงก์ IG เดี่ยว (ดูคีย์ได้ที่ console.apify.com → Settings → Integrations)"
                onTest={() => void testConnection("apify")}
                testing={testingTarget === "apify"}
                onClearCustom={() => void clearSecret("apify")}
              />
            </fieldset>
          </CardContent>
        </Card>

        {/* 2) Facebook Page Connection */}
        <Card id="tour-anchor-fb">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="size-5 text-primary" aria-hidden="true" />
              2. การเชื่อมต่อเพจ Facebook สำหรับโพสต์ Reels อัตโนมัติ
            </CardTitle>
            <CardDescription>
              ใช้ส่งคลิป 1080p ขึ้นไปตั้งเวลาล่วงหน้าบนเซิร์ฟเวอร์ Facebook โดยตรง (ปิดคอมได้หลังส่งเสร็จ)
            </CardDescription>
          </CardHeader>
          <CardContent>
            <fieldset className="grid gap-5 border-0 p-0 m-0">
              <legend className="sr-only">ข้อมูลเพจ Facebook และ Page Access Token</legend>

              <div className="grid gap-1.5">
                <Label htmlFor="fb-page-id">Facebook Page ID (รหัสเพจตัวเลข)</Label>
                <Input
                  id="fb-page-id"
                  name="fb_page_id"
                  value={fbPageId}
                  onChange={(e) => setFbPageId(e.target.value)}
                  placeholder="เช่น 1483961638137757"
                  inputMode="numeric"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  className="font-mono text-sm"
                />
                <p className="text-xs text-muted-foreground">
                  ดูได้จากหน้าเพจ Facebook → เกี่ยวกับ (About) → ความโปร่งใสของเพจ (Page transparency)
                </p>
              </div>

              <SecretToggleField
                id="fb-page-token"
                name="fb_page_access_token"
                label="Facebook Page Access Token (สิทธิ์ pages_manage_posts, pages_read_engagement)"
                value={fbToken}
                onChange={setFbToken}
                maskedPreview={settings.fb_token_masked}
                source={settings.fb_token_source}
                helperText="ต้องเป็นโทเค็นระดับ Page (ไม่ใช่ User Token) แนะนำให้ต่ออายุเป็นแบบถาวรตามคู่มือในหน้า /guide"
                onTest={() => void testConnection("facebook")}
                testing={testingTarget === "facebook"}
                onClearCustom={() => void clearSecret("facebook")}
              />
            </fieldset>
          </CardContent>
        </Card>

        {/* 3) Schedule & IG Viral Sources */}
        <Card id="tour-anchor-schedule">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarClock className="size-5 text-primary" aria-hidden="true" />
              3. ตารางเวลาปล่อยคลิป & รายชื่อเพจ IG ต้นทางของคุณ
            </CardTitle>
            <CardDescription>
              กำหนดเวลาโพสต์อัตโนมัติสูงสุด 3 รอบต่อวัน และรายชื่อเพจ Instagram ที่ต้องการให้เรดาร์สแกนหาคลิปไวรัล
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-5">
            <fieldset className="grid gap-3 border-0 p-0 m-0">
              <legend className="text-sm font-medium">
                เวลาโพสต์รายวัน (รูปแบบ HH:mm, อย่างน้อย 1 เวลา) <span aria-hidden="true">*</span>
              </legend>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="grid gap-1">
                  <Label htmlFor="slot-1" className="text-xs text-muted-foreground">
                    รอบที่ 1 (เช้า)
                  </Label>
                  <Input
                    id="slot-1"
                    name="slot_1"
                    value={slot1}
                    onChange={(e) => {
                      setSlot1(e.target.value);
                      if (slotError) setSlotError(null);
                    }}
                    onBlur={validateSlotsInput}
                    aria-invalid={Boolean(slotError)}
                    aria-describedby={slotError ? "slot-error" : undefined}
                    placeholder="07:00"
                    required
                    className="font-mono"
                  />
                </div>
                <div className="grid gap-1">
                  <Label htmlFor="slot-2" className="text-xs text-muted-foreground">
                    รอบที่ 2 (กลางวัน — เว้นว่างได้)
                  </Label>
                  <Input
                    id="slot-2"
                    name="slot_2"
                    value={slot2}
                    onChange={(e) => {
                      setSlot2(e.target.value);
                      if (slotError) setSlotError(null);
                    }}
                    onBlur={validateSlotsInput}
                    placeholder="11:00"
                    className="font-mono"
                  />
                </div>
                <div className="grid gap-1">
                  <Label htmlFor="slot-3" className="text-xs text-muted-foreground">
                    รอบที่ 3 (เย็น — เว้นว่างได้)
                  </Label>
                  <Input
                    id="slot-3"
                    name="slot_3"
                    value={slot3}
                    onChange={(e) => {
                      setSlot3(e.target.value);
                      if (slotError) setSlotError(null);
                    }}
                    onBlur={validateSlotsInput}
                    placeholder="18:00"
                    className="font-mono"
                  />
                </div>
              </div>
              {slotError ? (
                <p id="slot-error" role="alert" className="text-xs font-medium text-destructive">
                  {slotError}
                </p>
              ) : null}
            </fieldset>

            {/* ใช้ Radio Buttons ตามแนวทางตัวเลือกไม่เกิน 5 ข้อ เพื่อให้เห็นครบโดยไม่ต้องคลิกเปิด Dropdown */}
            <fieldset className="grid gap-2 border-0 p-0 m-0">
              <legend className="text-sm font-medium">จำนวนโพสต์สูงสุดต่อวัน</legend>
              <div className="flex flex-wrap gap-3">
                {[1, 2, 3].map((count) => (
                  <div key={count} className="flex items-center gap-2 rounded-lg border bg-background px-3.5 py-2">
                    <input
                      type="radio"
                      id={`max-day-${count}`}
                      name="max_per_day"
                      value={count}
                      checked={maxPerDay === count}
                      onChange={() => setMaxPerDay(count)}
                      className="size-4 accent-[var(--primary)]"
                    />
                    <label htmlFor={`max-day-${count}`} className="cursor-pointer text-sm font-medium">
                      {count} คลิป / วัน
                    </label>
                  </div>
                ))}
              </div>
            </fieldset>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="timezone-select">โซนเวลา (Timezone)</Label>
                <NativeSelect
                  id="timezone-select"
                  name="timezone"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                >
                  <option value="Asia/Bangkok">Asia/Bangkok (เวลาไทย GMT+7)</option>
                  <option value="Asia/Tokyo">Asia/Tokyo (GMT+9)</option>
                  <option value="Asia/Singapore">Asia/Singapore (GMT+8)</option>
                  <option value="Europe/London">Europe/London</option>
                  <option value="America/New_York">America/New_York</option>
                </NativeSelect>
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="ig-sources">รายชื่อเพจ IG / Hashtag ต้นทาง (คั่นด้วยจุลภาค ,)</Label>
                <Input
                  id="ig-sources"
                  name="target_ig_sources"
                  value={igSourcesText}
                  onChange={(e) => setIgSourcesText(e.target.value)}
                  placeholder="the.meow.moves, sillyneural, pubity"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 4) Character Persona & Local Worker */}
        <Card id="tour-anchor-worker">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Bot className="size-5 text-primary" aria-hidden="true" />
              4. คาแรกเตอร์หลัก & พอร์ตเชื่อมต่อ Local Flow Worker ในเครื่องคุณ
            </CardTitle>
            <CardDescription>
              ปรับแต่งชื่อตัวละคร รายละเอียดต้นแบบ แฮชแท็กประจำเพจ และที่อยู่ Local Worker บนคอมพิวเตอร์ของคุณ
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="persona-name">ชื่อตัวละคร / ชื่อเพจ</Label>
                <Input
                  id="persona-name"
                  name="persona_name"
                  value={personaName}
                  onChange={(e) => setPersonaName(e.target.value)}
                  placeholder="คุณชายส้ม"
                />
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="flow-worker-url">Local Flow Worker URL (ในคอมพิวเตอร์ของคุณ)</Label>
                <div className="flex gap-2">
                  <Input
                    id="flow-worker-url"
                    name="flow_worker_url"
                    value={flowWorkerUrl}
                    onChange={(e) => setFlowWorkerUrl(e.target.value)}
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    className="font-mono text-xs"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    title="รีเซ็ตค่ามาตรฐาน http://127.0.0.1:4100"
                    aria-label="รีเซ็ต URL ของ Local Flow Worker เป็นค่าเริ่มต้น"
                    onClick={() => setFlowWorkerUrl("http://127.0.0.1:4100")}
                  >
                    <RotateCcw className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="character-desc">คำบรรยายลักษณะตัวละครภาษาอังกฤษ (สำหรับใส่ในพรอมต์ Google Flow)</Label>
              <Textarea
                id="character-desc"
                name="default_character_desc"
                rows={2}
                value={characterDesc}
                onChange={(e) => setCharacterDesc(e.target.value)}
                className="font-mono text-xs"
              />
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="default-hashtags">แฮชแท็กบังคับประจำช่อง (คั่นด้วยเว้นวรรค)</Label>
              <Input
                id="default-hashtags"
                name="default_hashtags"
                value={hashtags}
                onChange={(e) => setHashtags(e.target.value)}
              />
            </div>
          </CardContent>
        </Card>

        {statusMessage ? (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 rounded-xl border border-success/40 bg-success/10 px-4 py-3 text-sm font-medium text-success"
          >
            <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
            <span>{statusMessage}</span>
          </div>
        ) : null}

        <div className="flex justify-end">
          <Button type="submit" variant="velvet" size="lg" disabled={saving}>
            {saving ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Save aria-hidden="true" />}
            บันทึกการตั้งค่าส่วนตัวทั้งหมด
          </Button>
        </div>
      </form>
    </div>
  );
}
