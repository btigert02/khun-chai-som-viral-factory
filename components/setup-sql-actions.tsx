"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Copy, ExternalLink, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiFetch, copyToClipboard } from "@/lib/api-client";
import { errorMessage } from "@/lib/utils";

export function SetupSqlActions({ sqlEditorUrl }: { sqlEditorUrl: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  async function fetchAndCopy(openTab: boolean) {
    setLoading(true);
    try {
      const { sql } = await apiFetch<{ sql: string }>("/api/setup-sql");
      await copyToClipboard(sql);
      setCopied(true);
      toast.success(
        openTab
          ? "คัดลอกโค้ด SQL ทั้งหมดแล้ว! กด Ctrl+V วางในหน้า Supabase SQL Editor แล้วกด Run ได้เลย"
          : "คัดลอกโค้ด SQL ทั้งหมดเข้าคลิปบอร์ดแล้ว!",
      );
      if (openTab) {
        window.open(sqlEditorUrl, "_blank", "noopener,noreferrer");
      }
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="velvet" size="lg" disabled={loading} onClick={() => fetchAndCopy(true)}>
          {loading ? (
            <Loader2 className="animate-spin" aria-hidden="true" />
          ) : copied ? (
            <Check aria-hidden="true" />
          ) : (
            <Copy aria-hidden="true" />
          )}
          1. คัดลอก SQL &amp; เปิดหน้า Supabase SQL Editor
          <ExternalLink aria-hidden="true" />
        </Button>
        <Button type="button" variant="outline" size="lg" disabled={loading} onClick={() => fetchAndCopy(false)}>
          <Copy aria-hidden="true" /> คัดลอกเฉพาะ SQL
        </Button>
        <Button type="button" variant="secondary" size="lg" onClick={() => router.refresh()}>
          <RefreshCw aria-hidden="true" /> 2. รีเฟรชหน้านี้ (หลังกด Run เสร็จ)
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        วิธีทำ: กดปุ่มที่ 1 → ในแท็บ Supabase ที่เปิดขึ้นมากด <kbd className="rounded border px-1.5 py-0.5">Ctrl + V</kbd>{" "}
        วางโค้ด → กดปุ่มสีเขียว <strong>Run</strong> มุมขวาล่าง → กลับมากดปุ่มที่ 2 รีเฟรชหน้านี้
      </p>
    </div>
  );
}
