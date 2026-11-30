"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Clock, Loader2, Lock, Plus, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, NativeSelect } from "@/components/ui/input";
import { apiFetch } from "@/lib/api-client";
import { DEFAULT_SLOTS, MAX_SLOTS_PER_DAY } from "@/lib/constants";
import { TIME_RE } from "@/lib/time";
import { errorMessage } from "@/lib/utils";

const SUGGESTIONS = ["12:00", "15:00", "20:00", "21:00"];

export function SlotSettings({ initialSlots, initialMaxPerDay }: { initialSlots: string[]; initialMaxPerDay: number }) {
  const router = useRouter();
  const [slots, setSlots] = useState<string[]>(initialSlots.length ? initialSlots : DEFAULT_SLOTS);
  const [maxPerDay, setMaxPerDay] = useState(Math.min(initialMaxPerDay, initialSlots.length || 3));
  const [saving, setSaving] = useState(false);

  const atLimit = slots.length >= MAX_SLOTS_PER_DAY;
  const duplicates = new Set(slots).size !== slots.length;
  const invalid = slots.some((s) => !TIME_RE.test(s));

  function updateSlot(index: number, value: string) {
    setSlots((s) => s.map((v, i) => (i === index ? value : v)));
  }

  function addSlot() {
    if (atLimit) return;
    const next = SUGGESTIONS.find((t) => !slots.includes(t)) ?? "12:00";
    setSlots((s) => [...s, next]);
  }

  function removeSlot(index: number) {
    if (slots.length <= 1) return;
    const next = slots.filter((_, i) => i !== index);
    setSlots(next);
    setMaxPerDay((m) => Math.min(m, next.length));
  }

  async function save() {
    if (invalid || duplicates) {
      toast.error(duplicates ? "ห้ามตั้งเวลาซ้ำกัน" : "รูปแบบเวลาไม่ถูกต้อง");
      return;
    }
    setSaving(true);
    try {
      const sorted = [...slots].sort();
      await apiFetch("/api/schedule/config", {
        method: "PUT",
        body: JSON.stringify({ active_slots: sorted, max_per_day: Math.min(maxPerDay, sorted.length) }),
      });
      setSlots(sorted);
      toast.success("บันทึกเวลาโพสต์ประจำวันแล้ว");
      router.refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Clock className="size-5 text-primary" /> สล็อตเวลาโพสต์ประจำวัน
        </CardTitle>
        <CardDescription>
          เปิดใช้ได้ 1, 2 หรือ 3 เวลาต่อวัน (ล็อกสูงสุด 3 เวลาเด็ดขาด) · คิวที่จองไว้แล้วจะคงเวลาเดิม
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <ol className="grid gap-3 sm:grid-cols-3">
          {slots.map((time, i) => (
            <li key={i} className="flex items-end gap-2 rounded-lg border bg-background/60 p-3">
              <div className="grid flex-1 gap-1.5">
                <Label htmlFor={`slot-${i}`} className="text-xs text-muted-foreground">
                  รอบที่ {i + 1}
                </Label>
                <Input
                  id={`slot-${i}`}
                  type="time"
                  step={300}
                  value={time}
                  onChange={(e) => updateSlot(i, e.target.value)}
                  className="text-lg font-semibold"
                  required
                />
              </div>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`ลบรอบที่ ${i + 1}`}
                onClick={() => removeSlot(i)}
                disabled={slots.length <= 1}
              >
                <Trash2 />
              </Button>
            </li>
          ))}
          {!atLimit ? (
            <li>
              <button
                type="button"
                onClick={addSlot}
                className="flex h-full min-h-20 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-dashed text-sm text-muted-foreground hover:border-primary hover:text-primary"
              >
                <Plus className="size-4" /> เพิ่มเวลาโพสต์
              </button>
            </li>
          ) : null}
        </ol>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <Label htmlFor="max-per-day">โพสต์สูงสุดต่อวัน</Label>
            <NativeSelect
              id="max-per-day"
              className="w-28"
              value={String(maxPerDay)}
              onChange={(e) => setMaxPerDay(Number(e.target.value))}
            >
              {Array.from({ length: slots.length }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n} คลิป
                </option>
              ))}
            </NativeSelect>
            {atLimit ? (
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <Lock className="size-3" /> ครบ 3 เวลาแล้ว (เพิ่มไม่ได้)
              </span>
            ) : null}
          </div>
          <Button variant="velvet" onClick={save} disabled={saving || invalid || duplicates}>
            {saving ? <Loader2 className="animate-spin" /> : <Save />} บันทึกเวลาโพสต์
          </Button>
        </div>
        {duplicates ? <p className="text-sm text-destructive">มีเวลาซ้ำกัน กรุณาแก้ไข</p> : null}
      </CardContent>
    </Card>
  );
}
