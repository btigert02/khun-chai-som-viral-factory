import "server-only";
import type { ViralCandidate } from "./types";
import { getCurrentEffectiveSettings } from "./user-settings";

export type CandidateInsert = Omit<ViralCandidate, "id" | "status" | "scraped_at">;
type RawItem = Record<string, unknown>;

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const IG_REEL_PATH_RE = /^\/(?:(?:[A-Za-z0-9._]+\/)?(?:reel|reels|p))\/([A-Za-z0-9_-]+)/i;

/** แยก shortcode และแปลงลิงก์ Instagram Reel/Post จากมือถือหรือเว็บให้เป็น URL มาตรฐาน */
export function parseInstagramReelUrl(rawInput: string): { shortcode: string; canonicalUrl: string } | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const u = new URL(withProto);
    const host = u.hostname.toLowerCase();
    if (host !== "instagram.com" && host !== "www.instagram.com" && host !== "m.instagram.com") {
      return null;
    }
    const match = u.pathname.match(IG_REEL_PATH_RE);
    if (!match?.[1]) return null;
    const shortcode = match[1];
    return {
      shortcode,
      canonicalUrl: `https://www.instagram.com/reel/${shortcode}/`,
    };
  } catch {
    return null;
  }
}

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : 0;
};

export function computeViralScore(views: number, likes: number, comments: number): number {
  return views * 1.0 + likes * 5.0 + comments * 10.0;
}

/** แปลงรายชื่อเพจ (@user / user / #hashtag) เป็นค่าที่ Apify Reel Scraper รับได้ */
export function toApifyTargets(sources: string[]): string[] {
  return Array.from(
    new Set(
      sources
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) =>
          s.startsWith("#")
            ? `https://www.instagram.com/explore/tags/${encodeURIComponent(s.slice(1))}/`
            : s.replace(/^@/, ""),
        ),
    ),
  );
}

/** เรียก Apify แบบ run-sync แล้วรับ dataset items กลับมาทันที */
export async function fetchViralReels(sources: string[]): Promise<RawItem[]> {
  const eff = await getCurrentEffectiveSettings();
  const token = eff.apifyApiToken;
  const actorId = eff.apifyActorId || "apify~instagram-reel-scraper";
  if (!token) {
    throw new Error("ยังไม่ได้ตั้งค่า Apify API Token สำหรับบัญชีของคุณ — กรุณาไปที่เมนู 'ตั้งค่าส่วนตัว' (/settings) เพื่อผูกคีย์ Apify");
  }

  const targets = toApifyTargets(sources);
  if (!targets.length) throw new Error("ยังไม่มีรายชื่อเพจ IG ต้นทางให้สแกน");

  const url = `https://api.apify.com/v2/acts/${encodeURIComponent(actorId)}/run-sync-get-dataset-items?token=${encodeURIComponent(token)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    body: JSON.stringify({
      username: targets,
      resultsLimit: 10, // ต่อโปรไฟล์ เพื่อประหยัดเครดิต
      onlyPostsNewerThan: "7 days",
      skipPinnedPosts: true,
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Apify ตอบกลับ ${res.status}: ${text.slice(0, 400)}`);
  }
  const items = (await res.json()) as unknown;
  return Array.isArray(items) ? (items as RawItem[]) : [];
}

/** ดึงข้อมูล Instagram Reel เดี่ยว 1 คลิปผ่าน Apify โดยตรง (ไม่จำกัดอายุ 7 วัน และไม่ข้ามโพสต์ปักหมุด) */
export async function fetchSingleReelFromApify(canonicalReelUrl: string): Promise<CandidateInsert> {
  const eff = await getCurrentEffectiveSettings();
  const token = eff.apifyApiToken;
  const actorId = eff.apifyActorId || "apify~instagram-reel-scraper";
  if (!token) {
    throw new Error("ยังไม่ได้ตั้งค่า Apify API Token สำหรับบัญชีของคุณ — กรุณาไปที่เมนู 'ตั้งค่าส่วนตัว' (/settings) เพื่อผูกคีย์ Apify");
  }

  const url = `https://api.apify.com/v2/acts/${encodeURIComponent(actorId)}/run-sync-get-dataset-items?token=${encodeURIComponent(token)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    body: JSON.stringify({
      username: [canonicalReelUrl],
      resultsLimit: 1,
      skipPinnedPosts: false,
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Apify ตอบกลับ ${res.status}: ${text.slice(0, 400)}`);
  }
  const items = (await res.json()) as unknown;
  const list = Array.isArray(items) ? (items as RawItem[]) : [];
  if (!list.length) {
    throw new Error("ไม่พบข้อมูลคลิปนี้จาก Apify (ลิงก์อาจเป็นบัญชีส่วนตัวหรือถูกลบไปแล้ว)");
  }
  if (list[0]?.error) {
    throw new Error(`Apify ดึงคลิปไม่สำเร็จ: ${String(list[0].errorDescription ?? list[0].error)}`);
  }
  const mapped = mapReelToCandidate(list[0], { allowAnyAge: true, allowPinned: true });
  if (!mapped) {
    throw new Error("ไม่สามารถแปลงข้อมูลคลิปจาก Apify ได้ กรุณาตรวจสอบว่าเป็นลิงก์ Instagram Reel สาธารณะ");
  }
  return mapped;
}

export function mapReelToCandidate(
  item: RawItem,
  opts: { allowAnyAge?: boolean; allowPinned?: boolean } = {},
): CandidateInsert | null {
  if (item.error) return null;
  const shortcode = str(item.shortCode) ?? str(item.shortcode) ?? str(item.code);
  if (!shortcode) return null;
  if (!opts.allowPinned && item.isPinned === true) return null;

  const views = Math.max(
    0,
    num(item.videoPlayCount) || num(item.videoViewCount) || num(item.playCount) || num(item.viewCount),
  );
  const likes = Math.max(0, num(item.likesCount)); // IG ซ่อนยอดไลก์จะได้ -1
  const comments = Math.max(0, num(item.commentsCount));

  const rawTs = str(item.timestamp) ?? str(item.takenAt);
  const postedDate = rawTs ? new Date(rawTs) : null;
  const postedAt = postedDate && !Number.isNaN(postedDate.getTime()) ? postedDate.toISOString() : null;
  // กันพลาด: ตัดคลิปที่เก่ากว่า 7 วันทิ้งเฉพาะโหมดกวาดเพจรายสัปดาห์
  if (!opts.allowAnyAge && postedDate && Date.now() - postedDate.getTime() > SEVEN_DAYS_MS) return null;

  return {
    ig_shortcode: shortcode,
    owner_username: str(item.ownerUsername),
    reel_url: str(item.url) ?? `https://www.instagram.com/reel/${shortcode}/`,
    video_url: str(item.videoUrl),
    thumbnail_url: str(item.displayUrl) ?? str(item.thumbnailUrl),
    original_caption: str(item.caption),
    views_count: Math.round(views),
    likes_count: Math.round(likes),
    comments_count: Math.round(comments),
    duration_sec: num(item.videoDuration) || null,
    posted_at: postedAt,
    viral_score: computeViralScore(views, likes, comments),
  };
}
