import "server-only";
import { GoogleGenAI, Type, createPartFromUri, type Part, type Schema } from "@google/genai";
import { BASE_CHARACTER_DESC } from "./constants";
import { normalizeHashtags } from "./hashtags";
import { sanitizeFlowPrompt } from "./sanitizer";
import type { MasterIngredient, ViralCandidate } from "./types";
import { getCurrentEffectiveSettings } from "./user-settings";

export interface AdaptedScript {
  title_th: string;
  viral_formula_notes: string;
  flow_ingredient_prompt: string;
  flow_video_prompt_15s: string;
  fb_caption_th: string;
  fb_hashtags: string;
  analysis_source: "VIDEO" | "THUMBNAIL" | "TEXT";
  sanitized_terms: string[];
}

const RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    title_th: { type: Type.STRING, description: "ชื่อโปรเจกต์ภาษาไทยสั้นๆ" },
    viral_formula_notes: { type: Type.STRING, description: "สรุปสูตรไวรัลภาษาไทยแบบ bullet" },
    flow_ingredient_prompt: { type: Type.STRING, description: "English Nano Banana image prompt, vertical 9:16" },
    flow_video_prompt_15s: { type: Type.STRING, description: "English Google Flow prompt, 15s, 3 timed beats" },
    fb_caption_th: { type: Type.STRING, description: "Thai Facebook Reels caption" },
    fb_hashtags: { type: Type.STRING, description: "7-8 hashtags separated by spaces" },
  },
  required: [
    "title_th",
    "viral_formula_notes",
    "flow_ingredient_prompt",
    "flow_video_prompt_15s",
    "fb_caption_th",
    "fb_hashtags",
  ],
  propertyOrdering: [
    "title_th",
    "viral_formula_notes",
    "flow_ingredient_prompt",
    "flow_video_prompt_15s",
    "fb_caption_th",
    "fb_hashtags",
  ],
};

function buildSystemInstruction(characterDesc: string): string {
  return `You are the Head Writer of "Khun Chai Som Viral Factory", an expert in short-form viral video structure (hooks, escalation, punchlines) for Facebook Reels in Thailand.

Your job: study the ORIGINAL viral Instagram Reel provided (video, or thumbnail + caption), reverse-engineer WHY it went viral (hook mechanics, pacing, twist timing, emotional trigger), then REWRITE a brand-new 15-second story with the SAME viral formula but starring our mascot.

=== HARD RULES (never break) ===
1) PROTAGONIST — always: ${characterDesc} (from Ingredient). Refer to him as "Khun Chai Som (from Ingredient)" in the video prompt. Never replace or redesign him; keep the crimson-red velvet bowtie visible in every beat. No humans are required; if humans appear they are adults, faces not the focus.

2) "flow_video_prompt_15s" — written in ENGLISH for Google Flow, model Omni Flash 1.2, Ingredients mode, ONE 15-second clip, vertical 9:16.
   - First line exactly in this style: "Vertical 9:16, 15 seconds, Omni Flash 1.2 Ingredients mode. Protagonist: Khun Chai Som (from Ingredient) — ${characterDesc}."
   - Then EXACTLY three timed beats, each on its own line, using these exact labels:
     [00:00-00:04.5] HOOK — a thumb-stopping opening visual within the first second.
     [00:04.5-00:10] ESCALATION — raise the stakes / build the tension of the joke.
     [00:10-00:15] PUNCHLINE — a funny or heart-melting twist ending.
   - For each beat describe: action, camera (shot size, movement), lighting, setting, and SFX/ambient sound cues. No on-screen text, no subtitles, no logos, no spoken dialogue.
   - Whenever the scene changes between shots you MUST write: "INSTANT HARD CUT, zero morphing transitions".

3) AUTO SAFETY SANITIZER — Google Flow blocks unsafe prompts. NEVER use these words or concepts anywhere in the English prompts: kill, dead, death, die, blood, crash violently, choke, vomit, weapon, gun, rifle, sniper rifle, fart, butt, anus, dish soap, detergent; nothing involving children, babies or minors in danger; no brand names or trademarks (e.g. Coca-Cola, Mentos, KFC, PS5, PlayStation, Lamborghini, GTA). Replace them with neutral physical descriptions of shape and color (e.g. "a red fizzy soda bottle", "small white round candies", "a low sleek yellow sports car", "dramatically flops over and freezes still"). Keep everything wholesome slapstick.

4) "flow_ingredient_prompt" — ENGLISH prompt for Nano Banana 2.1 to generate a vertical 9:16 reference still of Khun Chai Som dressed/positioned for THIS story (same character design, bowtie visible, clean background, no text). Same safety rules apply.

5) "title_th" — short catchy Thai project title (max ~60 characters).

6) "viral_formula_notes" — in THAI, 4-6 bullet lines starting with "• ": original hook mechanics, why it went viral, twist timing, and how you adapted it for Khun Chai Som.

7) "fb_caption_th" — in THAI for Facebook Reels. The FIRST LINE must be a curiosity hook that does NOT spoil the punchline. Speak in Khun Chai Som's persona: a slightly posh, self-important but adorable orange cat gentleman who calls himself "กระผม". Include cute emojis (🐱🧡🎀 etc.). 2-4 short lines. The LAST line must be a question inviting viewers to comment or tag a friend. Do NOT put hashtags in the caption.

8) "fb_hashtags" — 7-8 hashtags on one line separated by single spaces. MUST include: #คุณชายส้ม #แมวส้ม #ทาสแมว #ReelsThailand

Respond with JSON only, matching the schema.`;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function uploadVideoToGemini(
  ai: GoogleGenAI,
  videoUrl: string,
): Promise<{ uri: string; mimeType: string; name: string } | null> {
  try {
    const res = await fetch(videoUrl, {
      cache: "no-store",
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36" },
    });
    if (!res.ok) return null;
    const contentType = res.headers.get("content-type") ?? "";
    if (contentType && !contentType.startsWith("video/") && !contentType.includes("octet-stream")) return null;
    const buffer = await res.arrayBuffer();
    if (buffer.byteLength === 0 || buffer.byteLength > 200 * 1024 * 1024) return null;

    let file = await ai.files.upload({
      file: new Blob([buffer], { type: "video/mp4" }),
      config: { mimeType: "video/mp4", displayName: `ig-reel-${Date.now()}` },
    });
    const startedAt = Date.now();
    while (String(file.state) !== "ACTIVE") {
      if (String(file.state) === "FAILED" || !file.name) return null;
      if (Date.now() - startedAt > 120_000) return null;
      await sleep(3000);
      file = await ai.files.get({ name: file.name });
    }
    if (!file.uri || !file.name) return null;
    return { uri: file.uri, mimeType: file.mimeType ?? "video/mp4", name: file.name };
  } catch (e) {
    console.warn("[gemini] video upload fallback:", e);
    return null;
  }
}

async function fetchImagePart(url: string): Promise<Part | null> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return null;
    const mimeType = res.headers.get("content-type") ?? "image/jpeg";
    if (!mimeType.startsWith("image/")) return null;
    const data = Buffer.from(await res.arrayBuffer()).toString("base64");
    return { inlineData: { mimeType, data } };
  } catch {
    return null;
  }
}

export async function adaptViralReel(
  candidate: ViralCandidate,
  ingredient: MasterIngredient | null,
): Promise<AdaptedScript> {
  const eff = await getCurrentEffectiveSettings();
  const apiKey = eff.geminiApiKey;
  if (!apiKey) {
    throw new Error("ยังไม่ได้ตั้งค่า Gemini API Key สำหรับบัญชีของคุณ — กรุณาไปที่เมนู 'ตั้งค่าส่วนตัว' (/settings) เพื่อผูกคีย์ Gemini");
  }
  const configuredModel = eff.geminiModel?.trim() || "gemini-3.5-flash";
  // สลับโมเดลที่ปิดแล้วหรือกำลังติดคิวหนาแน่น (2.5 / 3.8) มาเริ่มที่ gemini-3.5-flash ที่เสถียรและตอบเร็วที่สุดก่อน
  const primaryModel =
    configuredModel === "gemini-2.5-flash" || configuredModel === "gemini-3.8-flash"
      ? "gemini-3.5-flash"
      : configuredModel;
  const candidateModels = Array.from(
    new Set([
      primaryModel,
      "gemini-3.5-flash",
      "gemini-3.5-flash-lite",
      "gemini-3.8-flash",
      "gemini-flash-latest",
    ]),
  );
  const ai = new GoogleGenAI({ apiKey });
  const characterDesc = ingredient?.base_character_desc?.trim() || eff.defaultCharacterDesc || BASE_CHARACTER_DESC;

  const parts: Part[] = [];
  let analysisSource: AdaptedScript["analysis_source"] = "TEXT";
  let uploadedName: string | null = null;

  if (candidate.video_url) {
    const uploaded = await uploadVideoToGemini(ai, candidate.video_url);
    if (uploaded) {
      parts.push(createPartFromUri(uploaded.uri, uploaded.mimeType));
      uploadedName = uploaded.name;
      analysisSource = "VIDEO";
    }
  }
  if (analysisSource === "TEXT" && candidate.thumbnail_url) {
    const imagePart = await fetchImagePart(candidate.thumbnail_url);
    if (imagePart) {
      parts.push(imagePart);
      analysisSource = "THUMBNAIL";
    }
  }

  const sourceNote =
    analysisSource === "VIDEO"
      ? "The attached file is the ORIGINAL viral reel video. Watch it fully, including audio cues."
      : analysisSource === "THUMBNAIL"
        ? "The video link expired. The attached image is the reel's cover frame; infer the story from it plus the caption."
        : "Only the caption and stats are available; infer the most likely viral structure.";

  parts.push({
    text: `${sourceNote}

ORIGINAL REEL METADATA:
${JSON.stringify(
  {
    owner: candidate.owner_username,
    url: candidate.reel_url,
    caption: candidate.original_caption?.slice(0, 1500) ?? null,
    views: candidate.views_count,
    likes: candidate.likes_count,
    comments: candidate.comments_count,
    duration_sec: candidate.duration_sec,
  },
  null,
  2,
)}

INGREDIENT LOOK SELECTED: ${ingredient?.name ?? "คุณชายส้ม หูกระต่ายแดง (ลุคมาตรฐาน)"}
Rewrite this as a 15-second Khun Chai Som reel following every hard rule.`,
  });

  try {
    let text: string | undefined;
    let lastErr: unknown;
    for (const modelName of candidateModels) {
      try {
        const response = await ai.models.generateContent({
          model: modelName,
          contents: [{ role: "user", parts }],
          config: {
            systemInstruction: buildSystemInstruction(characterDesc),
            responseMimeType: "application/json",
            responseSchema: RESPONSE_SCHEMA,
            temperature: 0.9,
            abortSignal: AbortSignal.timeout(45_000),
          },
        });
        text = response.text;
        lastErr = undefined;
        break;
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? `${err.name} ${err.message}` : String(err);
        const isRetryableModelError =
          /503|500|502|504|429|404|UNAVAILABLE|RESOURCE_EXHAUSTED|NOT_FOUND|high demand|overloaded|no longer available|AbortError|TimeoutError|timed out/i.test(
            msg,
          );
        if (!isRetryableModelError) {
          throw err;
        }
        console.warn(`[gemini] model ${modelName} busy/unavailable, switching to next fallback...`, msg.slice(0, 160));
        await sleep(1000);
      }
    }
    if (lastErr) {
      throw new Error("เซิร์ฟเวอร์ Gemini ทุกโมเดลมีผู้ใช้งานหนาแน่นชั่วคราว กรุณารอสักครู่แล้วลองกดใหม่อีกครั้ง");
    }
    if (!text) throw new Error("Gemini ไม่ได้ส่งผลลัพธ์กลับมา");
    const parsed = JSON.parse(text) as Partial<Record<keyof AdaptedScript, string>>;

    const video = sanitizeFlowPrompt(String(parsed.flow_video_prompt_15s ?? ""));
    const ingredientPrompt = sanitizeFlowPrompt(String(parsed.flow_ingredient_prompt ?? ""));
    if (!video.text.trim()) throw new Error("Gemini ไม่ได้สร้าง flow_video_prompt_15s");

    return {
      title_th: String(parsed.title_th ?? "").trim() || "คุณชายส้ม ภารกิจไวรัลใหม่",
      viral_formula_notes: String(parsed.viral_formula_notes ?? "").trim(),
      flow_ingredient_prompt: ingredientPrompt.text.trim(),
      flow_video_prompt_15s: video.text.trim(),
      fb_caption_th: String(parsed.fb_caption_th ?? "").trim() || "กระผมมีเรื่องจะเล่าให้ฟังขอรับ 🐱🎀\nใครเคยเจอแบบนี้บ้าง คอมเมนต์บอกกระผมหน่อย 👇",
      fb_hashtags: normalizeHashtags(String(parsed.fb_hashtags ?? "")),
      analysis_source: analysisSource,
      sanitized_terms: Array.from(new Set([...video.replaced, ...ingredientPrompt.replaced])),
    };
  } finally {
    if (uploadedName) {
      ai.files.delete({ name: uploadedName }).catch(() => undefined);
    }
  }
}
