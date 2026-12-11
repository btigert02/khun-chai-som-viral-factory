"use client";

import Link from "next/link";
import { toast } from "sonner";
import {
  AlertCircle,
  BookOpen,
  Bot,
  CalendarClock,
  Cat,
  CheckCircle2,
  Clapperboard,
  Compass,
  Copy,
  Crown,
  ExternalLink,
  KeyRound,
  Radar,
  Settings,
  ShieldCheck,
  Terminal,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { copyToClipboard } from "@/lib/api-client";

function CopyCodeButton({ text, label }: { text: string; label: string }) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="h-7 text-xs"
      onClick={() => {
        void copyToClipboard(text).then(() => toast.success(`คัดลอก ${label} แล้ว`));
      }}
    >
      <Copy className="size-3" aria-hidden="true" /> คัดลอก
    </Button>
  );
}

export function UserGuide() {
  function startInteractiveTour() {
    window.dispatchEvent(new CustomEvent("kcs:start-tour"));
  }

  return (
    <div className="grid gap-6">
      {/* Hero Action Card */}
      <Card className="border-primary/40 bg-primary/5">
        <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="velvet">คู่มือฉบับสมบูรณ์</Badge>
              <span className="text-sm font-semibold">เริ่มต้นใช้งานใน 4 ขั้นตอนตั้งแต่ศูนย์จนโพสต์จริง</span>
            </div>
            <p className="text-xs text-muted-foreground">
              ต้องการให้ระบบชี้จุดเมนูและอธิบายทีละปุ่มบนหน้าจอจริง สามารถกดปุ่ม <strong>เริ่มโหมดพาทัวร์ทีละขั้น</strong> ได้ทันที
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button type="button" variant="velvet" onClick={startInteractiveTour}>
              <Compass className="size-4" aria-hidden="true" />
              เริ่มโหมดพาทัวร์ทีละขั้น
            </Button>
            <Button asChild variant="outline">
              <Link href="/settings">
                <Settings className="size-4" aria-hidden="true" />
                ไปหน้าตั้งค่าส่วนตัว
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* สารบัญทางด่วน */}
      <nav aria-label="สารบัญคู่มือ" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <a
          href="#workflow"
          className="flex items-center gap-2.5 rounded-xl border bg-card p-3 text-xs font-semibold transition-colors hover:border-primary"
        >
          <Clapperboard className="size-4 text-primary" aria-hidden="true" />
          1. ภาพรวมสายพาน 4 ขั้นตอน
        </a>
        <a
          href="#api-keys"
          className="flex items-center gap-2.5 rounded-xl border bg-card p-3 text-xs font-semibold transition-colors hover:border-primary"
        >
          <KeyRound className="size-4 text-primary" aria-hidden="true" />
          2. วิธีขอคีย์ Gemini / Apify / FB
        </a>
        <a
          href="#worker"
          className="flex items-center gap-2.5 rounded-xl border bg-card p-3 text-xs font-semibold transition-colors hover:border-primary"
        >
          <Bot className="size-4 text-primary" aria-hidden="true" />
          3. วิธีเชื่อม Local Flow Worker
        </a>
        <a
          href="#faq"
          className="flex items-center gap-2.5 rounded-xl border bg-card p-3 text-xs font-semibold transition-colors hover:border-primary"
        >
          <AlertCircle className="size-4 text-primary" aria-hidden="true" />
          4. สิทธิ์รายบุคคล & การแก้ปัญหา
        </a>
      </nav>

      {/* หมวด 1: ภาพรวมสายพาน 4 ขั้นตอน */}
      <Card id="workflow">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <BookOpen className="size-5 text-primary" aria-hidden="true" />
            1. ภาพรวมสายพานผลิตคลิปไวรัล 4 ขั้นตอน
          </CardTitle>
          <CardDescription>
            ลำดับการทำงานตั้งแต่หาไอเดียไวรัลจนถึงปล่อยคลิปขึ้นเพจ Facebook อัตโนมัติ
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border bg-background/60 p-4">
            <div className="mb-1.5 flex items-center gap-2 font-semibold text-sm">
              <Cat className="size-4 text-primary" aria-hidden="true" />
              ขั้นที่ 1: เตรียมรูปต้นแบบใน “คลังตัวละคร” (/ingredients)
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              อัปโหลดรูปตัวละครหลักอัตราส่วนแนวตั้ง 9:16 อย่างน้อย 1 รูป แล้วตั้งเป็นค่าเริ่มต้น (Default) เพื่อให้ Google Flow ยึดหน้าตาและชุดตัวละครเดิมทุกคลิป
            </p>
          </div>

          <div className="rounded-xl border bg-background/60 p-4">
            <div className="mb-1.5 flex items-center gap-2 font-semibold text-sm">
              <Radar className="size-4 text-primary" aria-hidden="true" />
              ขั้นที่ 2: ดึงคลิปต้นฉบับ & แต่งบทใน “เรดาร์ไวรัล” (/)
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              วางลิงก์ Instagram Reel ในช่อง <strong>ทางด่วน 1 คลิป</strong> (หรือกดปุ่มกวาดเพจไวรัล 7 วัน) ระบบจะใช้ Apify ดึงคลิปจริงส่งให้ Gemini ดูและเขียนบท 15 วินาที (Hook / Escalation / Punchline) พร้อมกรองคำต้องห้ามให้อัตโนมัติ
            </p>
          </div>

          <div className="rounded-xl border bg-background/60 p-4">
            <div className="mb-1.5 flex items-center gap-2 font-semibold text-sm">
              <Bot className="size-4 text-primary" aria-hidden="true" />
              ขั้นที่ 3: สร้างคลิป 1080p ใน “สตูดิโอ” (/studio)
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              กดปุ่ม <strong>One-Click: สร้างคลิป 1080p & ส่งตั้งเวลาบน FB</strong> หุ่นยนต์ในเครื่องจะเปิดแท็บ Google Flow ใส่รูปต้นแบบ วางพรอมต์ รอเรนเดอร์ กดอัปสเกล 1080p และอัปโหลดเข้าสตูดิโอให้ครบวงจร (หรือลากไฟล์ MP4 มาวางเองก็ได้)
            </p>
          </div>

          <div className="rounded-xl border bg-background/60 p-4">
            <div className="mb-1.5 flex items-center gap-2 font-semibold text-sm">
              <CalendarClock className="size-4 text-primary" aria-hidden="true" />
              ขั้นที่ 4: ตั้งเวลาปล่อยอัตโนมัติใน “ปฏิทินคิวโพสต์” (/schedule)
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              คลิปที่พร้อมแล้วจะถูกส่งขึ้นเซิร์ฟเวอร์ Meta ด้วยโหมด <code>video_state=SCHEDULED</code> ตามสล็อตเวลาที่คุณตั้งไว้ (สูงสุด 3 คลิป/วัน) เมื่อขึ้นสถานะส่งฝากแล้ว <strong>สามารถปิดเบราว์เซอร์และปิดคอมพิวเตอร์ได้ 100%</strong>
            </p>
          </div>
        </CardContent>
      </Card>

      {/* หมวด 2: วิธีขอและผูกคีย์ API รายบุคคล */}
      <Card id="api-keys">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <KeyRound className="size-5 text-primary" aria-hidden="true" />
            2. คู่มือการตั้งค่ารายบุคคล & วิธีขอคีย์ API ทั้งหมด
          </CardTitle>
          <CardDescription>
            ผู้ใช้แต่ละคนที่ล็อกอินด้วย Google จะมีการตั้งค่าของตัวเองแยกอิสระ (สำหรับบัญชีแอดมิน{" "}
            <code>btigert02@gmail.com</code> ระบบผูกค่าเดิมทั้งหมดไว้ให้พร้อมใช้งานแล้ว)
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="rounded-xl border p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold text-sm">2.1 วิธีขอ Google Gemini API Key (ใช้แต่งบทและวิเคราะห์วิดีโอ)</h3>
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
              >
                เปิด Google AI Studio <ExternalLink className="size-3" aria-hidden="true" />
              </a>
            </div>
            <ol className="list-decimal pl-5 text-xs leading-relaxed text-muted-foreground space-y-1">
              <li>เข้าเว็บ <code>aistudio.google.com/apikey</code> แล้วลงชื่อเข้าใช้ด้วยบัญชี Google ของคุณ</li>
              <li>กดปุ่ม <strong>Create API key</strong> คัดลอกคีย์ที่ขึ้นต้นด้วย <code>AIza...</code></li>
              <li>นำมาวางในหน้า <Link href="/settings" className="text-primary underline">ตั้งค่าส่วนตัว (/settings)</Link> ช่อง <strong>Google Gemini API Key</strong> แล้วกดปุ่ม <strong>ทดสอบเชื่อมต่อ</strong></li>
            </ol>
          </div>

          <div className="rounded-xl border p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold text-sm">2.2 วิธีขอ Apify API Token (ใช้ดึงคลิปไวรัลจาก Instagram)</h3>
              <a
                href="https://console.apify.com/settings/integrations"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
              >
                เปิด Apify Console <ExternalLink className="size-3" aria-hidden="true" />
              </a>
            </div>
            <ol className="list-decimal pl-5 text-xs leading-relaxed text-muted-foreground space-y-1">
              <li>สมัครหรือล็อกอินที่ <code>console.apify.com</code> (มีเครดิตฟรีรายเดือนให้ใช้งาน)</li>
              <li>ไปที่เมนู <strong>Settings → Integrations</strong> คัดลอกค่า <strong>Personal API token</strong> (ขึ้นต้นด้วย <code>apify_api_...</code>)</li>
              <li>นำมาวางในหน้า <Link href="/settings" className="text-primary underline">ตั้งค่าส่วนตัว (/settings)</Link> ช่อง <strong>Apify API Token</strong> แล้วกดปุ่ม <strong>ทดสอบเชื่อมต่อ</strong></li>
            </ol>
          </div>

          <div className="rounded-xl border p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold text-sm">2.3 วิธีขอ Facebook Page ID & Page Access Token แบบถาวร</h3>
              <a
                href="https://developers.facebook.com/tools/explorer/"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
              >
                เปิด Meta Graph API Explorer <ExternalLink className="size-3" aria-hidden="true" />
              </a>
            </div>
            <ol className="list-decimal pl-5 text-xs leading-relaxed text-muted-foreground space-y-1">
              <li>เปิดเพจ Facebook ของคุณ → ไปที่ <strong>เกี่ยวกับ (About) → ความโปร่งใสของเพจ</strong> เพื่อคัดลอก <strong>รหัสเพจ (Page ID)</strong></li>
              <li>เข้า <code>developers.facebook.com/tools/explorer</code> เลือกแอปของคุณ</li>
              <li>ในช่อง <strong>User or Page</strong> ให้เลือกชื่อเพจของคุณ และเพิ่มสิทธิ์ (Permissions) ครบ 3 ตัว: <code>pages_show_list</code>, <code>pages_read_engagement</code>, <code>pages_manage_posts</code></li>
              <li>กด <strong>Generate Access Token</strong> จากนั้นคลิกไอคอนตัว <code>i</code> หน้าโทเค็น → กด <strong>Open in Access Token Tool</strong> → กด <strong>Extend Access Token</strong> เพื่อให้กลายเป็นโทเค็นเพจแบบไม่มีวันหมดอายุ</li>
              <li>นำ Page ID และ Page Access Token มาวางในหน้า <Link href="/settings" className="text-primary underline">ตั้งค่าส่วนตัว (/settings)</Link> แล้วกด <strong>ทดสอบเชื่อมต่อ</strong></li>
            </ol>
          </div>
        </CardContent>
      </Card>

      {/* หมวด 3: วิธีเชื่อม Local Flow Worker กับเว็บออนไลน์ */}
      <Card id="worker" className="border-primary/40">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Terminal className="size-5 text-primary" aria-hidden="true" />
            3. วิธีเชื่อมหน้าเว็บออนไลน์กับ Local Flow Worker ในเครื่อง (แก้ปัญหา Worker ออฟไลน์)
          </CardTitle>
          <CardDescription>
            เนื่องจาก Google Flow ทำงานบนบัญชี Chrome ในคอมพิวเตอร์ของคุณ จึงต้องเปิดตัวยึดสะพาน (Worker พอร์ต 4100) ทิ้งไว้ในเครื่องขณะสั่งเจนคลิป 1080p
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 text-xs leading-relaxed">
          <div className="rounded-xl border bg-muted/40 p-4 space-y-2.5">
            <p className="font-semibold text-sm text-foreground">
              ขั้นตอนตั้งค่าครั้งแรกครั้งเดียวบนคอมพิวเตอร์ของคุณ:
            </p>
            <ol className="list-decimal pl-5 space-y-2 text-muted-foreground">
              <li>
                <strong className="text-foreground">เปิดอนุญาต Remote Debugging ใน Chrome:</strong> เปิดแท็บใหม่แล้วพิมพ์ที่อยู่ด้านล่างลงในช่อง URL ของ Chrome จากนั้นติ๊กถูกที่{" "}
                <strong>&ldquo;Allow remote debugging for this browser instance&rdquo;</strong>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <code className="rounded bg-background px-2 py-1 font-mono text-[11px]">
                    chrome://inspect/#remote-debugging
                  </code>
                  <CopyCodeButton text="chrome://inspect/#remote-debugging" label="ลิงก์ตั้งค่า Chrome" />
                </div>
              </li>

              <li>
                <strong className="text-foreground">เปิดโปรแกรม Local Flow Worker บนคอมพิวเตอร์:</strong> ดับเบิลคลิกไฟล์{" "}
                <code>run-worker.bat</code> ในโฟลเดอร์โปรเจกต์ (หรือรันคำสั่งด้านล่างใน Terminal)
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <code className="rounded bg-background px-2 py-1 font-mono text-[11px]">
                    npm run flow-worker
                  </code>
                  <CopyCodeButton text="npm run flow-worker" label="คำสั่งรัน Worker" />
                </div>
              </li>

              <li>
                <strong className="text-foreground">กดอนุญาตบนหน้าเว็บออนไลน์ 1 ครั้ง:</strong> เมื่อเข้าหน้า{" "}
                <strong>สตูดิโอ</strong> บนเว็บออนไลน์ <code>khun-chai-som-viral-factory.vercel.app</code> ให้กดปุ่ม{" "}
                <strong>&ldquo;อนุญาตเชื่อม Local Worker ในเครื่อง&rdquo;</strong> แล้วคลิก <strong>Allow (อนุญาต)</strong> เมื่อ Chrome ถามสิทธิ์{" "}
                <em>Loopback network</em> และสิทธิ์ควบคุม Chrome เพียงเท่านี้สถานะจะเปลี่ยนเป็นสีเขียว{" "}
                <Badge variant="success" className="mx-1">เชื่อมต่อ Chrome ของคุณแล้ว ✓</Badge> ทันที!
              </li>
            </ol>
          </div>
        </CardContent>
      </Card>

      {/* หมวด 4: สิทธิ์รายบุคคล & คำถามที่พบบ่อย */}
      <Card id="faq">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <ShieldCheck className="size-5 text-primary" aria-hidden="true" />
            4. ระบบแยกบัญชีรายบุคคล & คำถามที่พบบ่อย (FAQ)
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 text-xs leading-relaxed">
          <div className="rounded-lg border p-3.5">
            <p className="flex items-center gap-1.5 font-semibold text-foreground">
              <Crown className="size-4 text-primary" aria-hidden="true" />
              บัญชี Admin (btigert02@gmail.com) ต่างจากบัญชีสมาชิกทั่วไปอย่างไร?
            </p>
            <p className="mt-1 text-muted-foreground">
              บัญชี <code>btigert02@gmail.com</code> จะดึงค่าตั้งต้นและคลังข้อมูลเดิมทั้งหมดที่ตั้งค่าไว้ก่อนหน้ามาใช้งานต่อทันที และสามารถเข้าเมนู{" "}
              <Link href="/users" className="text-primary underline">จัดการบัญชีผู้ใช้ (/users)</Link>{" "}
              เพื่อเลื่อนระดับแอดมิน ระงับสิทธิ์ หรือเพิ่มอีเมลทีมงานได้ ส่วนผู้ใช้คนอื่นที่ล็อกอินด้วย Google เข้ามาจะได้รับพื้นที่ตั้งค่าส่วนตัวแยกต่างหาก ไม่เห็นและไม่ใช้คีย์หรือเพจ Facebook ของแอดมินปะปนกัน
            </p>
          </div>

          <div className="rounded-lg border p-3.5">
            <p className="flex items-center gap-1.5 font-semibold text-foreground">
              <Users className="size-4 text-primary" aria-hidden="true" />
              ถ้าไม่สะดวกเปิด Local Flow Worker สามารถใช้งานสร้างบทและตั้งเวลาโพสต์ได้ไหม?
            </p>
            <p className="mt-1 text-muted-foreground">
              ได้ 100% ครับ คุณสามารถใช้เรดาร์ไวรัลและ Gemini แต่งบทบนมือถือหรือแท็บเล็ต คัดลอกพรอมต์ไปเจนคลิป แล้วอัปโหลดไฟล์ MP4 เข้าโซนอัปโหลดด้านล่างในหน้าสตูดิโอเพื่อส่งตั้งเวลาโพสต์บน Facebook ได้ทันทีโดยไม่ต้องเปิด Worker
            </p>
          </div>

          <div className="rounded-lg border p-3.5">
            <p className="flex items-center gap-1.5 font-semibold text-foreground">
              <CheckCircle2 className="size-4 text-success" aria-hidden="true" />
              เผลอกด Block สิทธิ์เชื่อมต่อเครื่องบน Chrome ต้องแก้อย่างไร?
            </p>
            <p className="mt-1 text-muted-foreground">
              คลิกไอคอนรูปปรับแต่งข้างซ้ายของแถบ URL ด้านบนใน Chrome → เลือก <strong>Site settings (การตั้งค่าเว็บไซต์)</strong> → เปลี่ยน{" "}
              <strong>Loopback network / Local network</strong> ให้เป็น <strong>Allow (อนุญาต)</strong> แล้วกดปุ่มรีเฟรชสถานะในหน้าสตูดิโอ
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
