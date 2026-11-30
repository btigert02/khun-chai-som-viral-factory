import "server-only";
import { effectiveMaxPerDay, getScheduleConfig } from "./config";
import { syncCompletedFacebookSchedules } from "./publisher";
import { getSupabaseAdmin } from "./supabase/server";
import { addDays, todayInTz } from "./time";
import type {
  DashboardStats,
  MasterIngredient,
  ProductionListItem,
  ProductionWithRelations,
  PublishSlot,
  ScheduleConfig,
  SlotWithProduction,
  SomProduction,
  ViralCandidate,
} from "./types";

function must<T>(result: { data: T | null; error: { message: string } | null }, label: string): T {
  if (result.error) throw new Error(`${label}: ${result.error.message}`);
  return result.data as T;
}

export async function listIngredients(): Promise<MasterIngredient[]> {
  const sb = getSupabaseAdmin();
  return must(
    await sb
      .from("master_ingredients")
      .select("*")
      .order("is_default", { ascending: false })
      .order("created_at", { ascending: false }),
    "master_ingredients",
  ) as MasterIngredient[];
}

export async function loadDashboard(): Promise<{
  config: ScheduleConfig;
  candidates: ViralCandidate[];
  ingredients: MasterIngredient[];
  stats: DashboardStats;
}> {
  await syncCompletedFacebookSchedules().catch(() => undefined);
  const sb = getSupabaseAdmin();
  const config = await getScheduleConfig();
  const today = todayInTz(config.timezone);
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const [candidatesRes, ingredients, newRes, awaitingRes, todayRes, nextRes] = await Promise.all([
    sb.from("viral_candidates").select("*").order("viral_score", { ascending: false }).limit(60),
    listIngredients(),
    sb
      .from("viral_candidates")
      .select("id", { count: "exact", head: true })
      .eq("status", "NEW")
      .gte("posted_at", sevenDaysAgo),
    sb.from("som_productions").select("id", { count: "exact", head: true }).eq("status", "AWAITING_VIDEO"),
    sb.from("publish_slots").select("id", { count: "exact", head: true }).eq("scheduled_date", today),
    sb
      .from("publish_slots")
      .select("scheduled_at_utc, slot_time, scheduled_date")
      .eq("publish_status", "PENDING")
      .gte("scheduled_at_utc", new Date().toISOString())
      .order("scheduled_at_utc", { ascending: true })
      .limit(1)
      .maybeSingle(),
  ]);

  for (const [res, label] of [
    [candidatesRes, "viral_candidates"],
    [newRes, "viral_candidates(count)"],
    [awaitingRes, "som_productions(count)"],
    [todayRes, "publish_slots(count)"],
    [nextRes, "publish_slots(next)"],
  ] as const) {
    if (res.error) throw new Error(`${label}: ${res.error.message}`);
  }

  return {
    config,
    candidates: (candidatesRes.data ?? []) as ViralCandidate[],
    ingredients,
    stats: {
      newViral7d: newRes.count ?? 0,
      awaitingVideo: awaitingRes.count ?? 0,
      todayQueue: todayRes.count ?? 0,
      maxPerDay: effectiveMaxPerDay(config),
      nextPost: (nextRes.data as DashboardStats["nextPost"]) ?? null,
    },
  };
}

export async function listProductions(): Promise<ProductionListItem[]> {
  const sb = getSupabaseAdmin();
  return must(
    await sb
      .from("som_productions")
      .select(
        "*, candidate:viral_candidates(thumbnail_url, owner_username, reel_url), ingredient:master_ingredients(name, image_url)",
      )
      .order("created_at", { ascending: false })
      .limit(100),
    "som_productions",
  ) as ProductionListItem[];
}

export async function loadProduction(id: string): Promise<{
  production: ProductionWithRelations | null;
  slot: PublishSlot | null;
  ingredients: MasterIngredient[];
  timezone: string;
}> {
  const sb = getSupabaseAdmin();
  const [prodRes, slotRes, ingredients, config] = await Promise.all([
    sb
      .from("som_productions")
      .select("*, candidate:viral_candidates(*), ingredient:master_ingredients(*)")
      .eq("id", id)
      .maybeSingle(),
    sb.from("publish_slots").select("*").eq("production_id", id).maybeSingle(),
    listIngredients(),
    getScheduleConfig(),
  ]);
  return {
    production: must(prodRes, "som_productions") as ProductionWithRelations | null,
    slot: must(slotRes, "publish_slots") as PublishSlot | null,
    ingredients,
    timezone: config.timezone,
  };
}

export async function loadSchedule(days = 7): Promise<{
  config: ScheduleConfig;
  dates: string[];
  slots: SlotWithProduction[];
  ready: ProductionListItem[];
  history: SlotWithProduction[];
}> {
  await syncCompletedFacebookSchedules().catch(() => undefined);
  const sb = getSupabaseAdmin();
  const config = await getScheduleConfig();
  const today = todayInTz(config.timezone);
  const dates = Array.from({ length: days }, (_, i) => addDays(today, i));

  const slotSelect =
    "*, production:som_productions(id, title_th, fb_caption_th, fb_hashtags, mp4_storage_url, status, candidate:viral_candidates(thumbnail_url), ingredient:master_ingredients(image_url))";

  const [slotsRes, readyRes, historyRes] = await Promise.all([
    sb
      .from("publish_slots")
      .select(slotSelect)
      .gte("scheduled_date", dates[0])
      .lte("scheduled_date", dates[dates.length - 1])
      .order("scheduled_at_utc", { ascending: true }),
    sb
      .from("som_productions")
      .select(
        "*, candidate:viral_candidates(thumbnail_url, owner_username, reel_url), ingredient:master_ingredients(name, image_url)",
      )
      .eq("status", "READY_TO_SCHEDULE")
      .order("created_at", { ascending: true }),
    sb
      .from("publish_slots")
      .select(slotSelect)
      .lt("scheduled_date", dates[0])
      .order("scheduled_at_utc", { ascending: false })
      .limit(8),
  ]);

  return {
    config,
    dates,
    slots: must(slotsRes, "publish_slots") as SlotWithProduction[],
    ready: must(readyRes, "som_productions") as ProductionListItem[],
    history: must(historyRes, "publish_slots(history)") as SlotWithProduction[],
  };
}

export type { SomProduction };
