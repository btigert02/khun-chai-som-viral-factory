-- ==============================================================================
-- Khun Chai Som Viral Factory - Initial Schema
-- รันไฟล์นี้ใน Supabase Dashboard -> SQL Editor (หรือ `supabase db push`)
-- ==============================================================================

create extension if not exists pgcrypto;

-- ------------------------------------------------------------------------------
-- 1) schedule_config : ตั้งค่าเวลาโพสต์ (สูงสุด 3 สล็อต/วัน) + เพจ IG ต้นทาง
-- ------------------------------------------------------------------------------
create table if not exists public.schedule_config (
  id                uuid primary key default gen_random_uuid(),
  page_id           text,
  active_slots      text[] not null default array['07:00', '11:00', '18:00']
                    check (array_length(active_slots, 1) between 1 and 3),
  max_per_day       int not null default 3 check (max_per_day between 1 and 3),
  timezone          text not null default 'Asia/Bangkok',
  target_ig_sources text[] not null default array['the.meow.moves', 'sillyneural', 'pubity'],
  updated_at        timestamptz default now()
);

-- ------------------------------------------------------------------------------
-- 2) master_ingredients : คลังภาพต้นแบบคุณชายส้ม (Ingredient สำหรับ Google Flow)
-- ------------------------------------------------------------------------------
create table if not exists public.master_ingredients (
  id                  uuid primary key default gen_random_uuid(),
  name                text not null,
  image_url           text not null,
  base_character_desc text not null default 'a chubby ginger-orange tabby cat ("Khun Chai Som") wearing a neat crimson-red velvet bowtie around its neck',
  -- (เพิ่มเติม) เก็บพรอมต์ต้นฉบับ Nano Banana 2.1 ไว้ใช้ซ้ำ
  source_prompt       text,
  is_default          boolean default false,
  created_at          timestamptz default now()
);

-- ------------------------------------------------------------------------------
-- 3) viral_candidates : คลิป Reels ไวรัลจาก Instagram (Apify)
-- ------------------------------------------------------------------------------
create table if not exists public.viral_candidates (
  id               uuid primary key default gen_random_uuid(),
  ig_shortcode     text unique not null,
  owner_username   text,
  reel_url         text not null,
  video_url        text,
  thumbnail_url    text,
  original_caption text,
  views_count      bigint default 0,
  likes_count      bigint default 0,
  comments_count   bigint default 0,
  duration_sec     numeric,
  posted_at        timestamptz,
  viral_score      numeric default 0,
  status           text not null default 'NEW' check (status in ('NEW', 'ADAPTED', 'SKIPPED')),
  scraped_at       timestamptz default now()
);

-- ------------------------------------------------------------------------------
-- 4) som_productions : บทคุณชายส้ม + พรอมต์ Flow + แคปชัน FB + ไฟล์ MP4
-- ------------------------------------------------------------------------------
create table if not exists public.som_productions (
  id                     uuid primary key default gen_random_uuid(),
  candidate_id           uuid references public.viral_candidates(id) on delete set null,
  ingredient_id          uuid references public.master_ingredients(id) on delete set null,
  title_th               text not null,
  viral_formula_notes    text,
  flow_ingredient_prompt text,
  flow_video_prompt_15s  text not null,
  fb_caption_th          text not null,
  fb_hashtags            text not null,
  mp4_storage_url        text,
  generation_mode        text not null default 'ASSISTED' check (generation_mode in ('ASSISTED', 'WRAPPER_API')),
  status                 text not null default 'AWAITING_VIDEO'
                         check (status in ('DRAFT', 'AWAITING_VIDEO', 'READY_TO_SCHEDULE', 'SCHEDULED', 'PUBLISHED', 'FAILED')),
  error_message          text,
  created_at             timestamptz default now()
);

-- ------------------------------------------------------------------------------
-- 5) publish_slots : คิวโพสต์ Facebook Reels (ห้ามเกิน 3 สล็อต/วัน ระดับ DB)
-- ------------------------------------------------------------------------------
create table if not exists public.publish_slots (
  id               uuid primary key default gen_random_uuid(),
  scheduled_date   date not null,
  slot_index       int not null check (slot_index between 1 and 3),
  slot_time        text not null check (slot_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  scheduled_at_utc timestamptz not null,
  production_id    uuid unique references public.som_productions(id) on delete cascade,
  fb_reel_id       text,
  fb_permalink     text,
  publish_status   text not null default 'PENDING' check (publish_status in ('PENDING', 'UPLOADING', 'PUBLISHED', 'FAILED')),
  log_detail       text,
  unique (scheduled_date, slot_index) -- บังคับระดับ Database: 1 วันมีได้สูงสุด 3 สล็อต (index 1-3) เด็ดขาด
);

-- ------------------------------------------------------------------------------
-- Indexes
-- ------------------------------------------------------------------------------
create index if not exists idx_viral_candidates_status_score on public.viral_candidates (status, viral_score desc);
create index if not exists idx_viral_candidates_posted_at   on public.viral_candidates (posted_at desc);
create index if not exists idx_som_productions_status        on public.som_productions (status, created_at desc);
create index if not exists idx_publish_slots_due              on public.publish_slots (publish_status, scheduled_at_utc);

-- ------------------------------------------------------------------------------
-- updated_at trigger สำหรับ schedule_config
-- ------------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_schedule_config_updated_at on public.schedule_config;
create trigger trg_schedule_config_updated_at
  before update on public.schedule_config
  for each row execute function public.touch_updated_at();

-- ------------------------------------------------------------------------------
-- Row Level Security
-- แอปเข้าถึงข้อมูลผ่าน Server (Service Role Key) เท่านั้น -> เปิด RLS โดยไม่มี policy
-- เพื่อไม่ให้ anon key ฝั่งเบราว์เซอร์อ่าน/เขียนตารางได้โดยตรง
-- ------------------------------------------------------------------------------
alter table public.schedule_config    enable row level security;
alter table public.master_ingredients enable row level security;
alter table public.viral_candidates   enable row level security;
alter table public.som_productions    enable row level security;
alter table public.publish_slots      enable row level security;

-- ------------------------------------------------------------------------------
-- Seed: config เริ่มต้น 1 แถว (07:00, 11:00, 18:00 เวลาไทย)
-- ------------------------------------------------------------------------------
insert into public.schedule_config (page_id, active_slots, max_per_day, timezone)
select null, array['07:00', '11:00', '18:00'], 3, 'Asia/Bangkok'
where not exists (select 1 from public.schedule_config);

-- ------------------------------------------------------------------------------
-- Supabase Storage Buckets (Public read)
--   ingredients    : รูปต้นแบบคุณชายส้ม 9:16
--   rendered-reels : ไฟล์ MP4 15 วินาที ให้ Facebook ดึงไปโพสต์
-- การอัปโหลดทำผ่าน Signed Upload URL ที่ออกโดย Server เท่านั้น
-- ------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('ingredients', 'ingredients', true, 10485760, array['image/png', 'image/jpeg', 'image/webp']),
  ('rendered-reels', 'rendered-reels', true, 52428800, array['video/mp4'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
