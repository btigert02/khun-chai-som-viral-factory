/**
 * ตัวช่วยจัดการเวลาตามโซน (ค่าเริ่มต้น Asia/Bangkok = UTC+7)
 * ใช้ได้ทั้งฝั่ง Server และ Client (ไม่มี dependency ภายนอก)
 */
import { MAX_SLOTS_PER_DAY } from "./constants";

export const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** วันที่ปัจจุบันในโซนเวลาที่กำหนด รูปแบบ YYYY-MM-DD */
export function todayInTz(timeZone: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** offset (ms) ของ timeZone ณ instant ที่กำหนด: wallClock(tz) - UTC */
function tzOffsetMs(timeZone: string, instant: number): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(instant));
  const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - Math.floor(instant / 1000) * 1000;
}

/** แปลง "วันที่ + เวลา" ตามโซนเวลา (เช่น 2026-11-27 07:00 Asia/Bangkok) เป็น Date (UTC) */
export function zonedTimeToUtc(dateStr: string, timeStr: string, timeZone: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm] = timeStr.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const offset1 = tzOffsetMs(timeZone, guess);
  let ts = guess - offset1;
  const offset2 = tzOffsetMs(timeZone, ts);
  if (offset2 !== offset1) ts = guess - offset2;
  return new Date(ts);
}

/** กรองเวลา HH:mm ที่ถูกต้อง ลบซ้ำ เรียงลำดับ และจำกัดไม่เกิน 3 สล็อต */
export function normalizeSlots(slots: readonly string[]): string[] {
  return Array.from(new Set(slots.map((s) => s.trim()).filter((s) => TIME_RE.test(s))))
    .sort()
    .slice(0, MAX_SLOTS_PER_DAY);
}

export function formatThaiDate(dateStr: string, opts: Intl.DateTimeFormatOptions = {}): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Intl.DateTimeFormat("th-TH", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
    ...opts,
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

export function formatThaiDateTime(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("th-TH", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}
