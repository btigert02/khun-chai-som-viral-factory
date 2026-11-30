"use client";

import { useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  PlugZap,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { apiFetch } from "@/lib/api-client";
import type { FacebookPageCheckResult } from "@/lib/facebook";
import { formatThaiDateTime } from "@/lib/time";
import { errorMessage } from "@/lib/utils";

const REQUIRED_PERMS = [
  { key: "pages_manage_posts", label: "pages_manage_posts (โพสต์คลิป Reels ลงเพจ)" },
  { key: "pages_read_engagement", label: "pages_read_engagement (อ่านข้อมูลเพจและสถานะโพสต์)" },
] as const;

export function FacebookConnectionCard({ timezone = "Asia/Bangkok" }: { timezone?: string }) {
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<FacebookPageCheckResult | null>(null);

  async function verifyConnection() {
    setChecking(true);
    try {
      const res = await apiFetch<FacebookPageCheckResult>("/api/facebook/verify", {
        method: "GET",
      });
      setResult(res);
      if (res.ok) {
        toast.success(`เชื่อมต่อเพจ "${res.pageName ?? res.pageId}" สำเร็จ พร้อมโพสต์ Reels!`);
      } else if (res.expired) {
        toast.error("Page Access Token หมดอายุแล้ว กรุณาต่ออายุโทเค็นใหม่");
      } else if (res.missingPermissions.length > 0) {
        toast.warning(`ยังไม่ได้เปิดสิทธิ์: ${res.missingPermissions.join(", ")}`);
      } else {
        toast.error(res.errorMessage ?? res.warnings[0] ?? "พบปัญหาในการเชื่อมต่อ Facebook Page");
      }
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setChecking(false);
    }
  }

  const hasCriticalAlert =
    result !== null && (!result.ok || result.expired || result.missingPermissions.length > 0 || Boolean(result.errorMessage));

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2">
            <PlugZap className="size-5 text-primary" aria-hidden="true" />
            เชื่อมต่อเพจ Facebook Reels
          </CardTitle>
          <CardDescription>
            ตรวจสอบชื่อเพจ รูปโปรไฟล์ อายุของ Page Access Token และสิทธิ์ <code>pages_manage_posts</code> /{" "}
            <code>pages_read_engagement</code> จาก Meta Graph API โดยตรง
          </CardDescription>
        </div>
        <Button variant="velvet" onClick={verifyConnection} disabled={checking} className="shrink-0">
          {checking ? <Loader2 className="animate-spin" aria-hidden="true" /> : <PlugZap aria-hidden="true" />}
          {checking ? "กำลังตรวจสอบ..." : "ทดสอบการเชื่อมต่อ Facebook Page"}
        </Button>
      </CardHeader>

      {result ? (
        <CardContent className="grid gap-4">
          {/* แถบข้อมูลเพจ + สถานะอายุโทเค็น */}
          <div className="flex flex-col gap-4 rounded-xl border bg-background/60 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3.5">
              {result.pictureUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={result.pictureUrl}
                  alt={result.pageName ? `${result.pageName} Facebook Page` : "Facebook Page"}
                  className="size-14 shrink-0 rounded-full border-2 border-primary/40 object-cover shadow-sm"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div
                  className="grid size-14 shrink-0 place-items-center rounded-full border bg-muted text-xl"
                  aria-hidden="true"
                >
                  📄
                </div>
              )}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate text-base font-bold">{result.pageName ?? "ไม่พบชื่อเพจ"}</p>
                  {result.ok ? (
                    <Badge variant="success">
                      <CheckCircle2 aria-hidden="true" /> พร้อมใช้งาน
                    </Badge>
                  ) : (
                    <Badge variant="destructive">
                      <XCircle aria-hidden="true" /> ต้องแก้ไขการตั้งค่า
                    </Badge>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Page ID: <code className="font-mono">{result.pageId ?? "-"}</code>
                  {result.appName ? ` · แอป Meta: ${result.appName}` : ""}
                  {result.pageId ? (
                    <>
                      {" · "}
                      <a
                        href={`https://www.facebook.com/${encodeURIComponent(result.pageId)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-primary hover:underline"
                      >
                        เปิดหน้าเพจ <ExternalLink className="size-3" aria-hidden="true" />
                      </a>
                    </>
                  ) : null}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {result.expired ? (
                <Badge variant="destructive">
                  <ShieldAlert aria-hidden="true" /> โทเค็นหมดอายุแล้ว
                </Badge>
              ) : result.isNeverExpiring ? (
                <Badge variant="success">
                  <ShieldCheck aria-hidden="true" /> โทเค็นถาวร (ไม่มีวันหมดอายุ)
                </Badge>
              ) : result.expiresAtIso ? (
                <Badge variant="warning">
                  หมดอายุ: {formatThaiDateTime(result.expiresAtIso, timezone)}
                </Badge>
              ) : null}
            </div>
          </div>

          {/* รายการตรวจสอบสิทธิ์ที่จำเป็น */}
          <div className="grid gap-2">
            <p className="text-xs font-medium text-muted-foreground">สิทธิ์ที่จำเป็นสำหรับการโพสต์ Facebook Reels:</p>
            <ul role="list" className="grid gap-2 sm:grid-cols-2">
              {REQUIRED_PERMS.map((perm) => {
                const granted = result.grantedPermissions.includes(perm.key);
                return (
                  <li
                    key={perm.key}
                    className="flex items-center justify-between gap-2 rounded-lg border bg-card px-3 py-2 text-xs"
                  >
                    <span className="font-mono font-medium">{perm.label}</span>
                    {granted ? (
                      <Badge variant="success">เปิดสิทธิ์แล้ว</Badge>
                    ) : (
                      <Badge variant="destructive">ยังไม่เปิดสิทธิ์</Badge>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>

          {/* กล่องแจ้งเตือนทันทีกรณี Token หมดอายุ หรือ สิทธิ์ไม่ครบ */}
          {hasCriticalAlert ? (
            <div
              role="alert"
              className="grid gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive"
            >
              <p className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
                พบปัญหาที่ต้องแก้ไขก่อนโพสต์อัตโนมัติ
              </p>
              <ul role="list" className="grid gap-1 pl-6 list-disc text-xs leading-relaxed">
                {result.errorMessage ? <li>{result.errorMessage}</li> : null}
                {result.warnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
              <div>
                <a
                  href="https://developers.facebook.com/tools/explorer/"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold underline underline-offset-4"
                >
                  ไปที่ Meta Graph API Explorer เพื่อสร้าง/ต่ออายุ Page Access Token ใหม่
                  <ExternalLink className="size-3" aria-hidden="true" />
                </a>
              </div>
            </div>
          ) : (
            <div
              role="status"
              aria-live="polite"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-success/30 bg-success/10 px-4 py-3 text-sm text-success"
            >
              <span className="flex items-center gap-2 font-medium">
                <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                เชื่อมต่อเพจ {result.pageName} สำเร็จ สิทธิ์ครบถ้วน พร้อมโพสต์คลิปขึ้น Facebook Reels อัตโนมัติ!
              </span>
              {result.warnings.length > 0 ? (
                <span className="text-xs text-foreground">{result.warnings.join(" · ")}</span>
              ) : null}
            </div>
          )}
        </CardContent>
      ) : null}
    </Card>
  );
}
