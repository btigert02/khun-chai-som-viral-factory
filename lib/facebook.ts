import "server-only";

interface MetaError {
  error?: { message?: string; type?: string; code?: number; error_subcode?: number };
}

export interface PublishReelInput {
  pageId: string;
  accessToken: string;
  videoUrl: string;
  description: string;
  /** ถ้าระบุ Unix timestamp (วินาที) จะส่งขึ้นไปตั้งเวลารอบนเพจ Facebook ด้วย video_state=SCHEDULED */
  scheduledPublishTimeUnix?: number;
}

export interface PublishReelResult {
  videoId: string;
  permalink: string | null;
}

export const REQUIRED_FB_PERMISSIONS = ["pages_manage_posts", "pages_read_engagement"] as const;

export interface FacebookPageCheckResult {
  ok: boolean;
  pageId: string | null;
  pageName: string | null;
  pictureUrl: string | null;
  tokenType: string | null;
  appName: string | null;
  isNeverExpiring: boolean;
  expiresAtIso: string | null;
  expired: boolean;
  grantedPermissions: string[];
  missingPermissions: string[];
  warnings: string[];
  errorMessage: string | null;
}

function graphBase(): string {
  return `https://graph.facebook.com/${process.env.FB_GRAPH_API_VERSION || "v21.0"}`;
}

function metaErrorText(stage: string, status: number, body: unknown): string {
  const err = (body as MetaError | null)?.error;
  const detail = err?.message ? `${err.message} (code ${err.code ?? "-"})` : JSON.stringify(body)?.slice(0, 300);
  return `Meta ${stage} ล้มเหลว [HTTP ${status}]: ${detail}`;
}

async function readBody(res: Response): Promise<unknown> {
  const text = await res.text();
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return text;
  }
}

/**
 * โพสต์ Facebook Reels ตามขั้นตอนทางการ 3 เฟส
 * 1) upload_phase=start  -> รับ video_id + upload_url
 * 2) อัปโหลดไฟล์ไปที่ rupload (ใช้ header file_url ก่อน ถ้าไม่ได้จะส่ง binary stream)
 * 3) upload_phase=finish + video_state=PUBLISHED + description
 */
export async function publishReelToPage(input: PublishReelInput): Promise<PublishReelResult> {
  const { pageId, accessToken, videoUrl, description, scheduledPublishTimeUnix } = input;
  const endpoint = `${graphBase()}/${pageId}/video_reels`;

  // ---------- Phase 1: start ----------
  const startRes = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ upload_phase: "start", access_token: accessToken }),
    cache: "no-store",
  });
  const startBody = (await readBody(startRes)) as { video_id?: string; upload_url?: string } & MetaError;
  if (!startRes.ok || !startBody?.video_id) throw new Error(metaErrorText("start", startRes.status, startBody));
  const videoId = startBody.video_id;
  const uploadUrl =
    startBody.upload_url ||
    `https://rupload.facebook.com/video-upload/${process.env.FB_GRAPH_API_VERSION || "v21.0"}/${videoId}`;

  // ---------- Phase 2: upload (hosted file_url) ----------
  let uploaded = false;
  const hostedRes = await fetch(uploadUrl, {
    method: "POST",
    headers: { Authorization: `OAuth ${accessToken}`, file_url: videoUrl },
    cache: "no-store",
  });
  const hostedBody = (await readBody(hostedRes)) as { success?: boolean } & MetaError;
  uploaded = hostedRes.ok && hostedBody?.success === true;

  // ---------- Phase 2 (fallback): binary stream ----------
  if (!uploaded) {
    const fileRes = await fetch(videoUrl, { cache: "no-store" });
    if (!fileRes.ok) throw new Error(`ดาวน์โหลดไฟล์ MP4 จาก Storage ไม่สำเร็จ (HTTP ${fileRes.status})`);
    const bytes = await fileRes.arrayBuffer();
    const binRes = await fetch(uploadUrl, {
      method: "POST",
      headers: {
        Authorization: `OAuth ${accessToken}`,
        offset: "0",
        file_size: String(bytes.byteLength),
        "Content-Type": "application/octet-stream",
      },
      body: bytes,
      cache: "no-store",
    });
    const binBody = (await readBody(binRes)) as { success?: boolean } & MetaError;
    if (!binRes.ok || binBody?.success !== true) {
      throw new Error(metaErrorText("upload", binRes.status, binBody ?? hostedBody));
    }
  }

  // ---------- Phase 3: finish + publish / schedule ----------
  const finishParams: Record<string, string> = {
    upload_phase: "finish",
    video_id: videoId,
    video_state: scheduledPublishTimeUnix ? "SCHEDULED" : "PUBLISHED",
    description,
    access_token: accessToken,
  };
  if (scheduledPublishTimeUnix) {
    finishParams.scheduled_publish_time = String(Math.floor(scheduledPublishTimeUnix));
  }
  const finishRes = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(finishParams),
    cache: "no-store",
  });
  const finishBody = (await readBody(finishRes)) as { success?: boolean } & MetaError;
  if (!finishRes.ok || finishBody?.success !== true) {
    throw new Error(metaErrorText("finish", finishRes.status, finishBody));
  }

  // ---------- Permalink (best effort) ----------
  let permalink: string | null = null;
  try {
    const infoRes = await fetch(
      `${graphBase()}/${videoId}?fields=permalink_url&access_token=${encodeURIComponent(accessToken)}`,
      { cache: "no-store" },
    );
    const info = (await readBody(infoRes)) as { permalink_url?: string };
    if (info?.permalink_url) {
      permalink = info.permalink_url.startsWith("http")
        ? info.permalink_url
        : `https://www.facebook.com${info.permalink_url}`;
    }
  } catch {
    // ไม่เป็นไร ใช้ลิงก์สำรอง
  }
  return { videoId, permalink: permalink ?? `https://www.facebook.com/reel/${videoId}` };
}

interface DebugTokenResponse extends MetaError {
  data?: {
    app_id?: string;
    type?: string;
    application?: string;
    expires_at?: number;
    is_valid?: boolean;
    profile_id?: string;
    scopes?: string[];
    error?: { message?: string; code?: number; subcode?: number };
  };
}

interface PageProfileResponse extends MetaError {
  id?: string;
  name?: string;
  picture?: {
    data?: {
      url?: string;
      is_silhouette?: boolean;
    };
  };
}

/**
 * ทดสอบการเชื่อมต่อ Facebook Page + ตรวจสอบอายุ Page Access Token และสิทธิ์ที่จำเป็น
 * เรียก GET https://graph.facebook.com/v21.0/${FB_PAGE_ID}?fields=name,picture&access_token=${FB_PAGE_ACCESS_TOKEN}
 * ควบคู่กับ /debug_token เพื่อตรวจวันหมดอายุและสิทธิ์ pages_manage_posts, pages_read_engagement
 */
export async function verifyFacebookPageConnection(
  pageId: string | null | undefined,
  accessToken: string | null | undefined,
): Promise<FacebookPageCheckResult> {
  const cleanPageId = pageId?.trim() || null;
  const cleanToken = accessToken?.trim() || null;

  const empty: FacebookPageCheckResult = {
    ok: false,
    pageId: cleanPageId,
    pageName: null,
    pictureUrl: null,
    tokenType: null,
    appName: null,
    isNeverExpiring: false,
    expiresAtIso: null,
    expired: false,
    grantedPermissions: [],
    missingPermissions: [...REQUIRED_FB_PERMISSIONS],
    warnings: [],
    errorMessage: null,
  };

  if (!cleanPageId || cleanPageId === "replace_with_your_facebook_page_id") {
    return {
      ...empty,
      errorMessage: "ยังไม่ได้ตั้งค่า FB_PAGE_ID ในไฟล์ .env.local",
    };
  }
  if (!cleanToken || cleanToken.includes("replace_with")) {
    return {
      ...empty,
      errorMessage: "ยังไม่ได้ตั้งค่า FB_PAGE_ACCESS_TOKEN ในไฟล์ .env.local",
    };
  }

  const base = graphBase();
  const pageUrl = `${base}/${encodeURIComponent(cleanPageId)}?fields=name,picture&access_token=${encodeURIComponent(cleanToken)}`;
  const debugUrl = `${base}/debug_token?input_token=${encodeURIComponent(cleanToken)}&access_token=${encodeURIComponent(cleanToken)}`;

  const [pageRes, debugRes] = await Promise.all([
    fetch(pageUrl, { cache: "no-store" }),
    fetch(debugUrl, { cache: "no-store" }),
  ]);

  const [pageBody, debugBody] = (await Promise.all([
    readBody(pageRes),
    readBody(debugRes),
  ])) as [PageProfileResponse | null, DebugTokenResponse | null];

  const warnings: string[] = [];
  const dbg = debugBody?.data;
  const pageErr = pageBody?.error;
  const debugTopErr = debugBody?.error;
  const debugInnerErr = dbg?.error;

  const isExpiredCode =
    pageErr?.code === 190 ||
    debugTopErr?.code === 190 ||
    debugInnerErr?.code === 190 ||
    dbg?.is_valid === false;

  const expiresAtSec = typeof dbg?.expires_at === "number" ? dbg.expires_at : null;
  const isNeverExpiring = expiresAtSec === 0 && dbg?.is_valid === true;
  const expiresAtIso = expiresAtSec && expiresAtSec > 0 ? new Date(expiresAtSec * 1000).toISOString() : null;
  const expiredByTime = expiresAtSec !== null && expiresAtSec > 0 && expiresAtSec * 1000 <= Date.now();
  const expired = Boolean(isExpiredCode || expiredByTime);

  const grantedPermissions = Array.isArray(dbg?.scopes) ? dbg.scopes : [];
  const missingPermissions = REQUIRED_FB_PERMISSIONS.filter((perm) => !grantedPermissions.includes(perm));

  if (!pageRes.ok || pageErr) {
    const rawMsg = pageErr?.message || debugInnerErr?.message || debugTopErr?.message || `HTTP ${pageRes.status}`;
    return {
      ...empty,
      tokenType: dbg?.type ?? null,
      appName: dbg?.application ?? null,
      isNeverExpiring,
      expiresAtIso,
      expired,
      grantedPermissions,
      missingPermissions,
      errorMessage: expired
        ? `Page Access Token หมดอายุหรือไม่ถูกต้องแล้ว (${rawMsg}) กรุณาสร้างโทเค็นใหม่ใน Graph API Explorer`
        : `เชื่อมต่อเพจไม่สำเร็จ: ${rawMsg}`,
    };
  }

  if (dbg?.type && dbg.type !== "PAGE") {
    warnings.push(
      `โทเค็นที่ตั้งค่าไว้เป็นชนิด "${dbg.type}" (ไม่ใช่ PAGE Access Token) จะโพสต์ Reels อัตโนมัติไม่ได้ กรุณาเปลี่ยนเป็นโทเค็นของเพจ`,
    );
  }
  if (dbg?.profile_id && dbg.profile_id !== cleanPageId) {
    warnings.push(
      `Page Access Token นี้ผูกกับเพจ ID ${dbg.profile_id} ซึ่งไม่ตรงกับ FB_PAGE_ID (${cleanPageId})`,
    );
  }
  if (missingPermissions.length > 0) {
    warnings.push(
      `ยังไม่ได้เปิดสิทธิ์ที่จำเป็นสำหรับการโพสต์: ${missingPermissions.join(", ")}`,
    );
  }
  if (expiresAtSec && expiresAtSec > 0) {
    const hoursLeft = Math.round((expiresAtSec * 1000 - Date.now()) / (1000 * 60 * 60));
    if (hoursLeft <= 48 && hoursLeft > 0) {
      warnings.push(
        `Page Access Token นี้เป็นแบบชั่วคราว (เหลืออายุประมาณ ${hoursLeft} ชั่วโมง) แนะนำให้กด Extend Access Token เพื่อเปลี่ยนเป็นโทเค็นถาวร`,
      );
    }
  }

  const ok = !expired && missingPermissions.length === 0 && (!dbg?.type || dbg.type === "PAGE") && (!dbg?.profile_id || dbg.profile_id === cleanPageId);

  return {
    ok,
    pageId: pageBody?.id || cleanPageId,
    pageName: pageBody?.name ?? null,
    pictureUrl: pageBody?.picture?.data?.url ?? null,
    tokenType: dbg?.type ?? null,
    appName: dbg?.application ?? null,
    isNeverExpiring,
    expiresAtIso,
    expired,
    grantedPermissions,
    missingPermissions,
    warnings,
    errorMessage: expired ? "Page Access Token หมดอายุแล้ว กรุณาต่ออายุโทเค็นใหม่" : null,
  };
}
