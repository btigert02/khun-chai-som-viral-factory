"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let browserClient: SupabaseClient | null = null;

/** ใช้ฝั่งเบราว์เซอร์เฉพาะการอัปโหลดไฟล์ผ่าน Signed Upload URL ที่ Server ออกให้ */
export function getSupabaseBrowser(): SupabaseClient {
  if (browserClient) return browserClient;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("ยังไม่ได้ตั้งค่า NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY");
  browserClient = createClient(url, key, { auth: { persistSession: false } });
  return browserClient;
}

/** อัปโหลดไฟล์ด้วย signed token (ไฟล์วิ่งตรงเข้า Supabase ไม่ผ่าน Server ของเรา จึงไม่ติดลิมิต body size) */
export async function uploadWithSignedToken(
  bucket: string,
  path: string,
  token: string,
  file: File,
): Promise<void> {
  const { error } = await getSupabaseBrowser()
    .storage.from(bucket)
    .uploadToSignedUrl(path, token, file, { contentType: file.type, upsert: true });
  if (error) throw new Error(`อัปโหลดไฟล์ไม่สำเร็จ: ${error.message}`);
}
