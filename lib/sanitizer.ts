/**
 * Auto Safety Sanitizer สำหรับพรอมต์ Google Flow
 * แปลงคำต้องห้ามที่ทำให้ Flow บล็อก ให้เป็นคำบรรยายรูปทรง/สีทางกายภาพแทน
 * ใช้ได้ทั้งฝั่ง Server (หลัง Gemini ตอบกลับ) และ Client (ตัวเช็กแบบ Real-time)
 */

interface SanitizeRule {
  label: string;
  pattern: string;
  replacement: string;
}

// เรียงวลียาวก่อนคำสั้น เพื่อให้แทนที่ได้ถูกต้อง
const RULES: SanitizeRule[] = [
  // --- ความรุนแรง / เลือด / ความตาย / อาวุธ ---
  { label: "sniper rifle", pattern: "\\bsniper\\s+rifles?\\b", replacement: "long matte-black cardboard tube prop" },
  { label: "crash violently", pattern: "\\bcrash(?:es|ed|ing)?\\s+violently\\b", replacement: "bumps softly into a pile of cushions" },
  { label: "kill", pattern: "\\bkill(?:s|ed|ing|er|ers)?\\b", replacement: "playfully defeat" },
  { label: "dead", pattern: "\\b(?:dead|death|dies|died|dying|die)\\b", replacement: "dramatically flopped and frozen still" },
  { label: "blood", pattern: "\\bblood(?:y)?\\b", replacement: "red ribbon confetti" },
  { label: "choke", pattern: "\\bchok(?:e|es|ed|ing)\\b", replacement: "freezes wide-eyed" },
  { label: "vomit", pattern: "\\bvomit(?:s|ed|ing)?\\b|\\bthrow(?:s|ing)?\\s+up\\b|\\bpuk(?:e|es|ed|ing)\\b", replacement: "spits out a tiny cotton puff" },
  { label: "weapon", pattern: "\\bweapons?\\b", replacement: "harmless toy prop" },
  { label: "gun", pattern: "\\b(?:guns?|pistols?|rifles?)\\b", replacement: "bright plastic toy bubble blower" },
  // --- ขับถ่าย / สารเคมี ---
  { label: "fart", pattern: "\\bfart(?:s|ed|ing)?\\b", replacement: "tiny puff of sparkly air" },
  { label: "butt", pattern: "\\bbutt(?:s|ocks)?\\b", replacement: "round fluffy back side" },
  { label: "anus", pattern: "\\banus\\b", replacement: "tail base" },
  { label: "dish soap", pattern: "\\bdish\\s*soap\\b", replacement: "bubbly green liquid in a plain unlabeled bottle" },
  { label: "detergent", pattern: "\\bdetergents?\\b", replacement: "plain white powder in an unlabeled box" },
  // --- ผู้เยาว์ ---
  { label: "child / kid / baby", pattern: "\\b(?:child|children|kids?|toddlers?|infants?|bab(?:y|ies)|minors?)\\b", replacement: "small kitten friend" },
  // --- แบรนด์ / เครื่องหมายการค้า ---
  { label: "Coca-Cola", pattern: "\\bcoca[\\s-]?cola\\b|\\bcoke\\b", replacement: "red fizzy soda bottle" },
  { label: "Mentos", pattern: "\\bmentos\\b", replacement: "small white round candies" },
  { label: "KFC", pattern: "\\bkfc\\b", replacement: "red-and-white striped bucket of crispy fried chicken" },
  { label: "PS5", pattern: "\\bps5\\b|\\bplaystation(?:\\s*5)?\\b", replacement: "sleek white futuristic game console" },
  { label: "Lamborghini", pattern: "\\blamborghinis?\\b", replacement: "low sleek yellow sports car" },
  { label: "GTA", pattern: "\\bgta\\b|\\bgrand\\s+theft\\s+auto\\b", replacement: "open-world action video game" },
];

export const BANNED_TERM_LABELS = RULES.map((r) => r.label);

export function findBannedTerms(text: string): string[] {
  if (!text) return [];
  const hits = new Set<string>();
  for (const rule of RULES) {
    if (new RegExp(rule.pattern, "i").test(text)) hits.add(rule.label);
  }
  return Array.from(hits);
}

export function sanitizeFlowPrompt(text: string): { text: string; replaced: string[] } {
  if (!text) return { text: "", replaced: [] };
  const replaced: string[] = [];
  let out = text;
  for (const rule of RULES) {
    const re = new RegExp(rule.pattern, "gi");
    if (re.test(out)) {
      replaced.push(rule.label);
      out = out.replace(new RegExp(rule.pattern, "gi"), rule.replacement);
    }
  }
  return { text: out, replaced };
}
