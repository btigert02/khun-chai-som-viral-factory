-- ============================================================================
-- Khun Chai Som Viral Factory — Migration 002: ระบบจัดการบัญชีผู้ใช้ (Google Sign-In)
-- รันใน Supabase SQL Editor (ทางเลือกเสริม — ระบบมี Private Storage Fallback ให้อัตโนมัติอยู่แล้ว)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.app_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  full_name TEXT,
  avatar_url TEXT,
  google_sub TEXT UNIQUE,
  role TEXT NOT NULL DEFAULT 'MEMBER' CHECK (role IN ('ADMIN', 'MEMBER')),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED')),
  login_count INTEGER NOT NULL DEFAULT 0,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_app_users_email ON public.app_users (email);

ALTER TABLE public.app_users ENABLE ROW LEVEL SECURITY;

-- เข้าถึงผ่าน Service Role ฝั่ง Server เท่านั้น (ปกป้องข้อมูลผู้ใช้ 100%)
CREATE POLICY "service_role_only_app_users" ON public.app_users
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);
