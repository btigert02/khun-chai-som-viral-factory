# 🐱 Khun Chai Som Viral Factory

โรงงานผลิตคลิปไวรัลคุณชายส้มอัตโนมัติครบวงจร: **Instagram (Apify) → Gemini 3.5 Flash → Google Flow (1080p) → Facebook Reels (Scheduled)**

Next.js 15 (App Router, TypeScript) · Tailwind CSS v4 · shadcn/ui · Lucide · Supabase (PostgreSQL + Storage) · Playwright CDP Local Worker

## เริ่มต้นใช้งาน

1. **สร้างตาราง + Storage Buckets**: เปิด Supabase Dashboard → SQL Editor แล้วรันไฟล์
   [`supabase/migrations/001_init_khun_chai_som.sql`](supabase/migrations/001_init_khun_chai_som.sql)
2. **ตั้งค่า `.env.local`**: คัดลอกจาก `.env.example` เป็น `.env.local` แล้วกรอกคีย์ของ Supabase, Apify, Gemini, Facebook Page Access Token ถาวร และ `CRON_SECRET`
3. **ติดตั้งและรันระบบ (เว็บแอป + Local Chrome Flow Worker)**:
   ```bash
   npm install
   npm run flow-worker   # รันตัวควบคุม Google Flow พอร์ต 4100
   npm run dev           # รันเว็บแอปที่ http://localhost:3000
   ```
   *(บน Windows สามารถดับเบิลคลิกไฟล์ `run-dev.bat` เพื่อเปิดทั้งสองตัวพร้อมกันได้ทันที)*

## Workflow

| ขั้น | หน้า | ทำอะไร |
| --- | --- | --- |
| 1 | `/` แดชบอร์ด | วางลิงก์คลิปด่วน 1 คลิป หรือเพิ่มเพจ IG ต้นทาง → **สแกนคลิปไวรัล 7 วันล่าสุด** |
| 2 | `/` | กด **แปลงบทเป็นคุณชายส้ม** (หรือ **Full Auto 1080p & จัดคิว FB**) → Gemini 3.5 Flash ดูวิดีโอจริงและเขียนพรอมต์ 15s ปลอดคำต้องห้าม |
| 3 | `/studio/[id]` | กด **One-Click: สร้างคลิป 1080p & ส่งตั้งเวลาบน FB** → Local Chrome Worker เข้า `flow.google.com` แนบรูป Master Ingredient + พิมพ์พรอมต์ + ดาวน์โหลด `Upscaled (1080p)` อัตโนมัติ |
| 4 | `/studio/[id]` | อัปโหลด MP4 1080p เข้า Supabase Storage และส่งไปตั้งเวลาล่วงหน้าบนเพจ Facebook (`video_state=SCHEDULED`) สูงสุดวันละ 3 คลิป (ปิดคอมได้เลย) |
| 5 | `/schedule` | ตรวจสอบการเชื่อมต่อเพจ Facebook, ตั้งเวลา 1-3 รอบ/วัน, สลับ/ย้าย/ยกเลิกคิว, โพสต์ทันที และดูประวัติโพสต์ล่าสุด |

## ความปลอดภัยของคีย์ลับ

- ไฟล์ `.env` และ `.env*.local` ถูกเพิกเฉยใน `.gitignore` เรียบร้อยแล้ว **ห้ามนำคีย์จริงขึ้น Git เด็ดขาด**
