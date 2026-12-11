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
import { filterResourcesForEmail, getCurrentEffectiveSettings } from "./user-settings";

function must<T>(result: { data: T | null; error: { message: string } | null }, label: string): T {
  if (result.error) throw new Error(`${label}: ${result.error.message}`);
  return result.data as T;
}

export async function listIngredients(): Promise<MasterIngredient[]> {
  const eff = await getCurrentEffectiveSettings();
  const sb = getSupabaseAdmin();
  const all = must(
    await sb
      .from("master_ingredients")
      .select("*")
      .order("is_default", { ascending: false })
      .order("created_at", { ascending: false }),
    "master_ingredients",
  ) as MasterIngredient[];
  return filterResourcesForEmail("ingredients", all, eff.email);
}

export async function loadDashboard(): Promise<{
  config: ScheduleConfig;
  candidates: ViralCandidate[];
  ingredients: MasterIngredient[];
  stats: DashboardStats;
}> {
  await syncCompletedFacebookSchedules().catch(() => undefined);
  const eff = await getCurrentEffectiveSettings();
  const sb = getSupabaseAdmin();
  const config = await getScheduleConfig(eff.email);
  const today = todayInTz(config.timezone);
  const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;

  const [candidatesRes, ingredients, prodsRes, slotsRes] = await Promise.all([
    sb.from("viral_candidates").select("*").order("viral_score", { ascending: false }).limit(150),
    listIngredients(),
    sb.from("som_productions").select("id, status").limit(300),
    sb
      .from("publish_slots")
      .select("id, scheduled_at_utc, slot_time, scheduled_date, publish_status")
      .gte("scheduled_date", today)
      .order("scheduled_at_utc", { ascending: true }),
  ]);

  for (const [res, label] of [
    [candidatesRes, "viral_candidates"],
    [prodsRes, "som_productions"],
    [slotsRes, "publish_slots"],
  ] as const) {
    if (res.error) throw new Error(`${label}: ${res.error.message}`);
  }

  const [candidates, prods, slots] = await Promise.all([
    filterResourcesForEmail("candidates", (candidatesRes.data ?? []) as ViralCandidate[], eff.email),
    filterResourcesForEmail("productions", (prodsRes.data ?? []) as { id: string; status: string }[], eff.email),
    filterResourcesForEmail(
      "slots",
      (slotsRes.data ?? []) as {
        id: string;
        scheduled_at_utc: string;
        slot_time: string;
        scheduled_date: string;
        publish_status: string;
      }[],
      eff.email,
    ),
  ]);

  const nowIso = new Date().toISOString();
  const newViral7d = candidates.filter(
    (c) => c.status === "NEW" && c.posted_at && new Date(c.posted_at).getTime() >= sevenDaysAgoMs,
  ).length;
  const awaitingVideo = prods.filter((p) => p.status === "AWAITING_VIDEO").length;
  const todayQueue = slots.filter((s) => s.scheduled_date === today).length;
  const nextSlot = slots.find((s) => s.publish_status === "PENDING" && s.scheduled_at_utc >= nowIso);

  return {
    config,
    candidates: candidates.slice(0, 60),
    ingredients,
    stats: {
      newViral7d,
      awaitingVideo,
      todayQueue,
      maxPerDay: effectiveMaxPerDay(config),
      nextPost: nextSlot
        ? {
            scheduled_at_utc: nextSlot.scheduled_at_utc,
            slot_time: nextSlot.slot_time,
            scheduled_date: nextSlot.scheduled_date,
          }
        : null,
    },
  };
}

export async function listProductions(): Promise<ProductionListItem[]> {
  const eff = await getCurrentEffectiveSettings();
  const sb = getSupabaseAdmin();
  const all = must(
    await sb
      .from("som_productions")
      .select(
        "*, candidate:viral_candidates(thumbnail_url, owner_username, reel_url), ingredient:master_ingredients(name, image_url)",
      )
      .order("created_at", { ascending: false })
      .limit(150),
    "som_productions",
  ) as ProductionListItem[];
  return filterResourcesForEmail("productions", all, eff.email);
}

export async function loadProduction(id: string): Promise<{
  production: ProductionWithRelations | null;
  slot: PublishSlot | null;
  ingredients: MasterIngredient[];
  timezone: string;
  flowWorkerUrl: string;
}> {
  const eff = await getCurrentEffectiveSettings();
  const sb = getSupabaseAdmin();
  const [prodRes, slotRes, ingredients, config] = await Promise.all([
    sb
      .from("som_productions")
      .select("*, candidate:viral_candidates(*), ingredient:master_ingredients(*)")
      .eq("id", id)
      .maybeSingle(),
    sb.from("publish_slots").select("*").eq("production_id", id).maybeSingle(),
    listIngredients(),
    getScheduleConfig(eff.email),
  ]);

  const rawProd = must(prodRes, "som_productions") as ProductionWithRelations | null;
  const allowedProds = rawProd ? await filterResourcesForEmail("productions", [rawProd], eff.email) : [];
  const production = allowedProds[0] ?? null;

  return {
    production,
    slot: production ? (must(slotRes, "publish_slots") as PublishSlot | null) : null,
    ingredients,
    timezone: config.timezone,
    flowWorkerUrl: eff.flowWorkerUrl,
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
  const eff = await getCurrentEffectiveSettings();
  const sb = getSupabaseAdmin();
  const config = await getScheduleConfig(eff.email);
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
      .limit(20),
  ]);

  const [slots, ready, history] = await Promise.all([
    filterResourcesForEmail("slots", must(slotsRes, "publish_slots") as SlotWithProduction[], eff.email),
    filterResourcesForEmail("productions", must(readyRes, "som_productions") as ProductionListItem[], eff.email),
    filterResourcesForEmail("slots", must(historyRes, "publish_slots(history)") as SlotWithProduction[], eff.email),
  ]);

  return {
    config,
    dates,
    slots,
    ready,
    history: history.slice(0, 8),
  };
}

export type { SomProduction };
