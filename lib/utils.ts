import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === "string") return e;
  if (e && typeof e === "object" && "message" in e) return String((e as { message: unknown }).message);
  try {
    return JSON.stringify(e);
  } catch {
    return "เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ";
  }
}

const compactFormatter = new Intl.NumberFormat("th-TH", { notation: "compact", maximumFractionDigits: 1 });

export function compactNumber(n: number | string | null | undefined): string {
  return compactFormatter.format(Number(n ?? 0));
}

export function formatDuration(sec: number | string | null | undefined): string {
  const s = Math.round(Number(sec ?? 0));
  if (!s) return "-";
  if (s >= 60) return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} นาที`;
  return `${s} วิ`;
}
