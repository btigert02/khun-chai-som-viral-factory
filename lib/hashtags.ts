import { FALLBACK_HASHTAGS, REQUIRED_HASHTAGS } from "./constants";

/** บังคับให้มีแฮชแท็กหลักครบ 4 ตัว และรวมทั้งหมด 7-8 แท็ก */
export function normalizeHashtags(raw: string): string {
  const found = (raw.match(/#[^\s#,]+/g) ?? []).map((t) => t.trim());
  const result: string[] = [...REQUIRED_HASHTAGS];
  const has = (tag: string) => result.some((t) => t.toLowerCase() === tag.toLowerCase());

  for (const tag of found) {
    if (result.length >= 8) break;
    if (!has(tag)) result.push(tag);
  }
  for (const tag of FALLBACK_HASHTAGS) {
    if (result.length >= 7) break;
    if (!has(tag)) result.push(tag);
  }
  return result.slice(0, 8).join(" ");
}
