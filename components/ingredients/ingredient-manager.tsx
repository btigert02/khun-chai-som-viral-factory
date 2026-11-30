"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Cat, Copy, ImagePlus, Loader2, Star, Trash2, Upload } from "lucide-react";
import { EmptyState } from "@/components/page-parts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Textarea } from "@/components/ui/input";
import { apiFetch, copyToClipboard } from "@/lib/api-client";
import { BASE_CHARACTER_DESC, DEFAULT_NANO_BANANA_PROMPT, MAX_IMAGE_BYTES } from "@/lib/constants";
import { uploadWithSignedToken } from "@/lib/supabase/browser";
import type { MasterIngredient } from "@/lib/types";
import { cn, errorMessage } from "@/lib/utils";

const ACCEPTED = ["image/png", "image/jpeg", "image/webp"];

export function IngredientManager({ ingredients }: { ingredients: MasterIngredient[] }) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [desc, setDesc] = useState(BASE_CHARACTER_DESC);
  const [prompt, setPrompt] = useState(DEFAULT_NANO_BANANA_PROMPT);
  const [makeDefault, setMakeDefault] = useState(ingredients.length === 0);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function pickFile(f: File | undefined) {
    if (!f) return;
    if (!ACCEPTED.includes(f.type)) {
      toast.error("รองรับเฉพาะไฟล์ PNG, JPG หรือ WEBP");
      return;
    }
    if (f.size > MAX_IMAGE_BYTES) {
      toast.error("รูปใหญ่เกิน 10MB");
      return;
    }
    setFile(f);
    if (!name) setName(f.name.replace(/\.[^.]+$/, ""));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!file) {
      toast.error("เลือกรูปต้นแบบก่อน");
      return;
    }
    setSaving(true);
    const id = toast.loading("กำลังอัปโหลดรูปต้นแบบ...");
    try {
      const signed = await apiFetch<{ bucket: string; path: string; token: string; publicUrl: string }>(
        "/api/ingredients/upload-url",
        { method: "POST", body: JSON.stringify({ contentType: file.type, size: file.size }) },
      );
      await uploadWithSignedToken(signed.bucket, signed.path, signed.token, file);
      await apiFetch("/api/ingredients", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim() || "คุณชายส้ม ลุคใหม่",
          image_url: signed.publicUrl,
          base_character_desc: desc,
          source_prompt: prompt,
          is_default: makeDefault,
        }),
      });
      toast.success("เพิ่มลุคคุณชายส้มเข้าคลังแล้ว", { id });
      setFile(null);
      setName("");
      setMakeDefault(false);
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err), { id });
    } finally {
      setSaving(false);
    }
  }

  async function setDefault(i: MasterIngredient) {
    setBusyId(i.id);
    try {
      await apiFetch(`/api/ingredients/${i.id}`, { method: "PATCH", body: JSON.stringify({ is_default: true }) });
      toast.success(`ตั้ง “${i.name}” เป็นลุคหลักแล้ว`);
      router.refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusyId(null);
    }
  }

  async function remove(i: MasterIngredient) {
    if (!window.confirm(`ลบลุค “${i.name}” ใช่หรือไม่?`)) return;
    setBusyId(i.id);
    try {
      await apiFetch(`/api/ingredients/${i.id}`, { method: "DELETE" });
      toast.success("ลบลุคแล้ว");
      router.refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusyId(null);
    }
  }

  async function copy(text: string) {
    try {
      await copyToClipboard(text);
      toast.success("คัดลอกพรอมต์แล้ว");
    } catch {
      toast.error("คัดลอกไม่สำเร็จ");
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <Card className="self-start">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ImagePlus className="size-5 text-primary" /> เพิ่มลุคใหม่
          </CardTitle>
          <CardDescription>อัปโหลดภาพที่เจนจาก Nano Banana 2.1 แนวตั้ง 9:16 พร้อมเก็บพรอมต์ไว้ใช้ซ้ำ</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="grid gap-4">
            <label
              htmlFor="ingredient-file"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                pickFile(e.dataTransfer.files?.[0]);
              }}
              className={cn(
                "mx-auto flex aspect-[9/16] w-full max-w-52 cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-xl border-2 border-dashed text-center text-sm text-muted-foreground hover:border-primary",
                preview && "border-solid p-0",
              )}
            >
              {preview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={preview} alt="พรีวิวรูปต้นแบบ" className="size-full object-cover" />
              ) : (
                <>
                  <Upload className="size-6" />
                  ลากรูปมาวาง
                  <br />
                  หรือคลิกเพื่อเลือก
                </>
              )}
              <input
                id="ingredient-file"
                type="file"
                accept={ACCEPTED.join(",")}
                className="sr-only"
                onChange={(e) => pickFile(e.target.files?.[0])}
              />
            </label>
            <div className="grid gap-1.5">
              <Label htmlFor="ing-name">ชื่อลุค</Label>
              <Input
                id="ing-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="เช่น คุณชายส้ม ทักซิโด้สตูดิโอทิพย์"
                required
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ing-desc">คำบรรยายตัวละคร (ภาษาอังกฤษ ใช้ในพรอมต์ Flow)</Label>
              <Textarea id="ing-desc" value={desc} onChange={(e) => setDesc(e.target.value)} className="min-h-20 text-xs" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ing-prompt">พรอมต์ต้นฉบับ Nano Banana 2.1</Label>
              <Textarea id="ing-prompt" value={prompt} onChange={(e) => setPrompt(e.target.value)} className="min-h-32 font-mono text-xs" />
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={makeDefault}
                onChange={(e) => setMakeDefault(e.target.checked)}
                className="size-4 accent-[var(--primary)]"
              />
              ตั้งเป็นลุคหลัก (ใช้อัตโนมัติตอนแปลงบท)
            </label>
            <Button type="submit" variant="velvet" disabled={saving || !file}>
              {saving ? <Loader2 className="animate-spin" /> : <Upload />} บันทึกเข้าคลังตัวละคร
            </Button>
          </form>
        </CardContent>
      </Card>

      <section aria-label="ลุคทั้งหมด">
        {!ingredients.length ? (
          <EmptyState
            icon={<Cat className="size-5" />}
            title="ยังไม่มีลุคคุณชายส้มในคลัง"
            description="อัปโหลดภาพต้นแบบแรก (แนะนำ: แมวส้มอ้วนผูกหูกระต่ายกำมะหยี่แดง พื้นหลังเรียบ)"
          />
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {ingredients.map((i) => (
              <li key={i.id}>
                <Card className={cn("flex h-full flex-col overflow-hidden", i.is_default && "ring-2 ring-primary")}>
                  <div className="relative aspect-[9/16] bg-muted">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={i.image_url} alt={i.name} className="size-full object-cover" loading="lazy" />
                    {i.is_default ? (
                      <Badge variant="velvet" className="absolute top-2 left-2">
                        <Star /> ลุคหลัก
                      </Badge>
                    ) : null}
                  </div>
                  <div className="flex flex-1 flex-col gap-2 p-3">
                    <p className="font-semibold">{i.name}</p>
                    <p className="line-clamp-2 text-xs text-muted-foreground">{i.base_character_desc}</p>
                    <div className="mt-auto flex gap-1">
                      {!i.is_default ? (
                        <Button size="sm" variant="outline" className="flex-1" disabled={busyId === i.id} onClick={() => setDefault(i)}>
                          <Star /> ตั้งเป็นหลัก
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        variant="outline"
                        className="flex-1"
                        disabled={!i.source_prompt}
                        onClick={() => i.source_prompt && copy(i.source_prompt)}
                      >
                        <Copy /> พรอมต์
                      </Button>
                      <Button size="icon" variant="ghost" className="size-8" aria-label={`ลบ ${i.name}`} disabled={busyId === i.id} onClick={() => remove(i)}>
                        {busyId === i.id ? <Loader2 className="animate-spin" /> : <Trash2 className="text-destructive" />}
                      </Button>
                    </div>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
