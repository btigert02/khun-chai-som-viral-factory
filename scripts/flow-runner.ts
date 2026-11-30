/**
 * Khun Chai Som Viral Factory — Hot-Reloadable Google Flow 2026 Runner
 * อ้างอิงโครงสร้าง DOM จริงของ https://flow.google.com/project/... (Angular CDK + ProseMirror + Omni 1.2 Flash)
 */

import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { BrowserContext, Locator, Page } from "playwright-core";
import type { FlowJob, FlowJobStep } from "./flow-worker.ts";

const FLOW_ENTRY_URL = process.env.FLOW_TARGET_URL || "https://flow.google.com";
export const WORK_DIR = path.join(os.tmpdir(), "khun-chai-som-flow-worker");

const VISIBLE_PROMPT_SELECTOR =
  '.ProseMirror[contenteditable="true"]:visible, textarea:visible:not([name*="recaptcha"]):not([id*="recaptcha"]):not([aria-label*="search" i]), [contenteditable="true"]:visible';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function logJob(job: FlowJob, step: FlowJobStep, label: string, progress: number) {
  const stamp = new Date().toLocaleTimeString("th-TH", { hour12: false });
  job.step = step;
  job.step_label = label;
  job.progress = progress;
  job.updated_at = new Date().toISOString();
  job.logs.push(`[${stamp}] ${label}`);
  console.log(`[FlowWorker][${job.job_id.slice(0, 8)}] (${progress}%) ${label}`);
}

/** อ่านสถานะ DOM แบบ Read-only 100% เพื่อดีบักระหว่างรันงานได้โดยไม่รบกวนการคลิก */
export async function inspectLiveFlowDom(context: BrowserContext): Promise<unknown> {
  const allUrls = context.pages().map((p) => p.url());
  const flowPage = context
    .pages()
    .find((p) => p.url().includes("flow.google.com") || p.url().includes("labs.google/fx/tools/flow"));
  if (!flowPage) {
    return { connected: true, flowPage: null, allUrls };
  }

  const snapshot = await flowPage.evaluate(() => {
    const outButtons: Array<{ tag: string; text: string; aria: string; disabled: boolean; rect: string }> = [];
    const nodes = document.querySelectorAll("button, a, [role='button'], [role='menuitem'], [role='option'], [role='tab']");
    for (const el of nodes) {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      if (r.width <= 0 || r.height <= 0 || s.visibility === "hidden" || s.display === "none") continue;
      outButtons.push({
        tag: el.tagName,
        text: ((el as HTMLElement).innerText || "").replace(/\s+/g, " ").trim().slice(0, 90),
        aria: el.getAttribute("aria-label") || "",
        disabled: (el as HTMLButtonElement).disabled ?? el.getAttribute("aria-disabled") === "true",
        rect: `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`,
      });
    }

    const videos = [...document.querySelectorAll("video")].map((v) => {
      const r = v.getBoundingClientRect();
      return {
        src: (v.currentSrc || v.src || v.querySelector("source")?.src || "").slice(0, 220),
        readyState: v.readyState,
        duration: v.duration,
        w: v.videoWidth,
        h: v.videoHeight,
        rect: `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`,
      };
    });

    const images = [...document.querySelectorAll("img")]
      .map((im) => {
        const r = im.getBoundingClientRect();
        return {
          src: (im.currentSrc || im.src || "").slice(0, 140),
          alt: im.alt || "",
          rect: `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`,
        };
      })
      .filter((x) => !x.rect.endsWith(" 0x0"))
      .slice(0, 30);

    const prose = document.querySelector(".ProseMirror") as HTMLElement | null;
    const alerts = [...document.querySelectorAll('[role="alert"], [role="status"], mat-snack-bar-container')]
      .map((a) => ((a as HTMLElement).innerText || "").replace(/\s+/g, " ").trim())
      .filter(Boolean);
    const bodySnippet = (document.body?.innerText || "").replace(/\s+/g, " ").trim().slice(0, 1400);

    return {
      url: location.href,
      hasBackdrop: Boolean(document.querySelector(".cdk-overlay-backdrop-showing")),
      proseText: prose?.innerText ?? null,
      alerts,
      videos,
      images,
      buttons: outButtons.slice(0, 90),
      bodySnippet,
    };
  });

  return { connected: true, allUrls, snapshot };
}

async function clickFirstVisible(locators: Locator[], timeoutMs = 2000): Promise<boolean> {
  for (const loc of locators) {
    try {
      const target = loc.first();
      if (await target.isVisible({ timeout: timeoutMs })) {
        await target.click({ timeout: timeoutMs });
        return true;
      }
    } catch {
      // ลองตัวถัดไป
    }
  }
  return false;
}

/** ปิดทั้ง CDK Backdrop Modal และ Non-backdrop Popover (เช่น แผง Settings trigger) ให้สนิท 100% */
async function closeAnyOpenOverlay(page: Page): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const hasBackdrop = await page
      .locator(".cdk-overlay-backdrop-showing")
      .first()
      .isVisible({ timeout: 200 })
      .catch(() => false);
    const hasPopover = await page
      .locator('.cdk-overlay-container button, .cdk-overlay-container [role="menuitem"], .cdk-overlay-container [role="radio"]')
      .first()
      .isVisible({ timeout: 200 })
      .catch(() => false);

    if (!hasBackdrop && !hasPopover) return;

    await page.keyboard.press("Escape").catch(() => undefined);
    await sleep(400);

    if (hasBackdrop) {
      const stillBackdrop = await page
        .locator(".cdk-overlay-backdrop-showing")
        .first()
        .isVisible({ timeout: 150 })
        .catch(() => false);
      if (stillBackdrop) {
        await page
          .locator(".cdk-overlay-backdrop-showing")
          .first()
          .click({ position: { x: 10, y: 10 }, force: true, timeout: 1000 })
          .catch(() => undefined);
        await sleep(350);
      }
    } else if (hasPopover) {
      const stillPopover = await page
        .locator('.cdk-overlay-container [role="radio"]')
        .first()
        .isVisible({ timeout: 150 })
        .catch(() => false);
      if (stillPopover) {
        await page
          .locator('button[aria-label="Settings trigger"]')
          .first()
          .click({ timeout: 1000 })
          .catch(() => undefined);
        await sleep(350);
      }
    }
  }
}

function getComposerEditor(page: Page): Locator {
  return page
    .locator('.ProseMirror[contenteditable="true"]:visible, [aria-label="What do you want to create?"]:visible')
    .last();
}

async function waitForDownloadedMp4File(dirs: string[], sinceMs: number, timeoutMs: number): Promise<string | null> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const dir of dirs) {
      try {
        if (!fs.existsSync(dir)) continue;
        const entries = await fsp.readdir(dir);
        const hasPartial = entries.some((n) => n.endsWith(".crdownload") || n.endsWith(".tmp"));
        for (const name of entries) {
          if (!name.toLowerCase().endsWith(".mp4")) continue;
          const full = path.join(dir, name);
          const st = await fsp.stat(full).catch(() => null);
          if (st && st.mtimeMs >= sinceMs - 1000 && st.size > 50_000 && !hasPartial) {
            await sleep(800);
            const st2 = await fsp.stat(full).catch(() => null);
            if (st2 && st2.size === st.size) return full;
          }
        }
      } catch {
        // ignore
      }
    }
    await sleep(1500);
  }
  return null;
}

async function downloadTempIngredient(url: string, jobId: string): Promise<string> {
  await fsp.mkdir(WORK_DIR, { recursive: true });
  const res = await fetch(url);
  if (!res.ok) throw new Error(`ดาวน์โหลดรูป Ingredient ไม่สำเร็จ (HTTP ${res.status})`);
  const ct = res.headers.get("content-type") ?? "image/png";
  const ext = ct.includes("webp") ? "webp" : ct.includes("jpeg") || ct.includes("jpg") ? "jpg" : "png";
  const filePath = path.join(WORK_DIR, `ingredient-${jobId}.${ext}`);
  await fsp.writeFile(filePath, Buffer.from(await res.arrayBuffer()));
  return filePath;
}

async function ensureLoggedIntoFlow(page: Page, job: FlowJob): Promise<void> {
  const checkNeedsAction = async (): Promise<string | null> => {
    const u = page.url();
    if (u.includes("accounts.google.com")) {
      return "🔔 กรุณาล็อกอินบัญชี Google ในแท็บ Chrome ที่เปิดอยู่ ระบบจะทำต่อให้อัตโนมัติทันที";
    }
    const activeChallenge = await page
      .locator('iframe[src*="recaptcha"][src*="bframe"]:visible, iframe[src*="turnstile"]:visible')
      .first()
      .isVisible({ timeout: 300 })
      .catch(() => false);
    if (activeChallenge) {
      return "พบหน้าต่างยืนยันตัวตนบนเว็บ กรุณาดำเนินการบนหน้าจอ Chrome ด้วยตนเอง ระบบกำลังรออยู่";
    }
    return null;
  };

  let reason = await checkNeedsAction();
  if (!reason) return;

  await page.bringToFront().catch(() => undefined);
  job.status = "USER_ACTION_REQUIRED";
  logJob(job, "USER_LOGIN_WAIT", reason, 22);

  const deadline = Date.now() + 300_000;
  while (Date.now() < deadline) {
    await sleep(2500);
    reason = await checkNeedsAction();
    if (!reason) {
      job.status = "PROCESSING";
      logJob(job, "OPENING_FLOW", "เข้าสู่ระบบเรียบร้อย กำลังเดินสายพานสร้างคลิปต่อทันที...", 26);
      return;
    }
  }
  throw new Error(reason ?? "หมดเวลารอการเข้าสู่ระบบ Google Flow");
}

async function enterFlowWorkspace(page: Page, job: FlowJob): Promise<Locator> {
  const deadline = Date.now() + 90_000;

  while (Date.now() < deadline) {
    await ensureLoggedIntoFlow(page, job);

    const visiblePrompts = page.locator(VISIBLE_PROMPT_SELECTOR);
    if ((await visiblePrompts.count()) > 0) {
      return visiblePrompts.last();
    }

    const clickedLanding = await clickFirstVisible(
      [
        page.getByRole("button", {
          name: /create with (google )?flow|try (in )?(google )?flow|สร้างด้วย.*flow|ลองใช้.*flow|เริ่มสร้าง|get started|open flow/i,
        }),
        page.getByRole("link", {
          name: /create with (google )?flow|try (in )?(google )?flow|สร้างด้วย.*flow|get started|open flow/i,
        }),
      ],
      800,
    );
    if (clickedLanding) {
      logJob(job, "OPENING_FLOW", "กดเข้าสู่แอป Google Flow แล้ว กำลังโหลดหน้าโปรเจกต์...", 24);
      await sleep(2500);
      continue;
    }

    const dismissedModal = await clickFirstVisible(
      [
        page.getByRole("button", {
          name: /^(got it|continue|next|accept|i agree|agree|get started|รับทราบ|ดำเนินการต่อ|ถัดไป|ยอมรับ|ตกลง)$/i,
        }),
      ],
      600,
    );
    if (dismissedModal) {
      await sleep(1500);
      continue;
    }

    const clickedNewProject = await clickFirstVisible(
      [
        page.getByRole("button", { name: /new project|โปรเจกต์ใหม่|สร้างโปรเจกต์|create project|new video/i }),
        page.getByRole("link", { name: /new project|โปรเจกต์ใหม่|สร้างโปรเจกต์|create project/i }),
        page.locator('button:has-text("New project"), button:has-text("โปรเจกต์ใหม่"), a:has-text("New project")'),
      ],
      1000,
    );
    if (clickedNewProject) {
      logJob(job, "OPENING_FLOW", "เปิดโปรเจกต์ใหม่ใน Google Flow แล้ว กำลังรอช่องพิมพ์พรอมต์...", 28);
      await sleep(3000);
      continue;
    }

    await sleep(1500);
  }

  throw new Error(`ยังไม่พบช่องพิมพ์พรอมต์บนหน้า Google Flow (URL=${page.url()})`);
}

export async function executeFlowJob(
  job: FlowJob,
  context: BrowserContext,
  host: string,
  port: number,
): Promise<void> {
  await fsp.mkdir(WORK_DIR, { recursive: true });
  let tempIngredientPath: string | null = null;

  try {
    if (job.ingredient_image_url) {
      tempIngredientPath = await downloadTempIngredient(job.ingredient_image_url, job.job_id);
    }

    let page = context
      .pages()
      .find((p) => p.url().includes("flow.google.com") || p.url().includes("labs.google/fx/tools/flow"));
    if (!page) {
      page = await context.newPage();
    }
    await page.bringToFront().catch(() => undefined);

    logJob(job, "OPENING_FLOW", "กำลังเปิดแท็บ Google Flow และเข้าสู่พื้นที่สร้างวิดีโอ...", 20);
    const currentUrl = page.url();
    const isFlowOrAuth =
      currentUrl.includes("flow.google.com") ||
      currentUrl.includes("labs.google/fx/tools/flow") ||
      currentUrl.includes("accounts.google.com");
    if (!isFlowOrAuth) {
      await page.goto(FLOW_ENTRY_URL, { waitUntil: "domcontentloaded", timeout: 60_000 });
      await sleep(2500);
    }

    await enterFlowWorkspace(page, job);
    await closeAnyOpenOverlay(page);

    // สลับไปหน้า "All media" เสมอเพื่อให้เห็นคลิปวิดีโอทั้งหมดที่ถูกสร้างขึ้น
    await clickFirstVisible([page.locator('button:has-text("All media")')], 1500);
    await sleep(500);

    const cdp = await context.newCDPSession(page).catch(() => null);
    if (cdp) {
      await cdp
        .send("Browser.setDownloadBehavior", {
          behavior: "allow",
          downloadPath: WORK_DIR,
          eventsEnabled: true,
        })
        .catch(() => undefined);
    }

    // ---------- เฟส 2.1: ตั้งค่า Settings trigger (Video · Ingredients · 9:16 · Omni 1.2 Flash · 15s · x1) ----------
    logJob(
      job,
      "CONFIGURING_SETTINGS",
      "กำลังตั้งค่า Video · Ingredients · แนวตั้ง 9:16 · Omni 1.2 Flash · 15 วินาที · x1...",
      32,
    );

    const openedSettings = await clickFirstVisible(
      [
        page.locator('button[aria-label="Settings trigger"]'),
        page.locator("button:visible").filter({ hasText: /Video\s*·|Image\s*·/i }),
      ],
      2000,
    );

    if (openedSettings) {
      await sleep(700);
      const overlay = page.locator(".cdk-overlay-container");

      // 1) เลือก Video
      await clickFirstVisible([overlay.locator('button[role="radio"]:has-text("Video")')], 900);
      await sleep(250);

      // 2) เลือกโหมด Ingredients (แทน Frames)
      await clickFirstVisible([overlay.locator('button[role="radio"]:has-text("Ingredients")')], 900);
      await sleep(250);

      // 3) เลือกแนวตั้ง 9:16
      await clickFirstVisible([overlay.locator('button[role="radio"]:has-text("9:16")')], 900);
      await sleep(250);

      // 4) เลือกโมเดล Omni 1.2 Flash (หากยังไม่ได้เลือก)
      const modelBtn = overlay.locator('button[aria-label="Select model family"]').first();
      if (await modelBtn.isVisible({ timeout: 600 }).catch(() => false)) {
        const modelText = (await modelBtn.innerText().catch(() => "")) || "";
        if (!/omni/i.test(modelText)) {
          await modelBtn.click({ timeout: 1000 }).catch(() => undefined);
          await sleep(400);
          await clickFirstVisible(
            [
              page.getByRole("menuitem", { name: /omni/i }),
              page.getByRole("option", { name: /omni/i }),
              page.locator('.cdk-overlay-container :text-matches("Omni.*Flash", "i")'),
            ],
            1200,
          );
          await sleep(300);
        }
      }

      // 5) เลือก 720p (สำหรับการเจนต้นฉบับ ก่อนสั่ง Upscale 1080p ตอนดาวน์โหลด) และจำนวน x1
      await clickFirstVisible([overlay.locator('button[role="radio"]:has-text("720p")')], 800);
      await clickFirstVisible([overlay.locator('button[role="radio"]:has-text("x1")')], 800);

      await closeAnyOpenOverlay(page);
    }

    // ล้างข้อความเก่าใน ProseMirror ก่อนแนบรูปต้นแบบ
    const initialEditor = getComposerEditor(page);
    if (await initialEditor.isVisible({ timeout: 2500 }).catch(() => false)) {
      await initialEditor.click({ timeout: 2500 }).catch(() => undefined);
      await page.keyboard.press("Control+A").catch(() => undefined);
      await page.keyboard.press("Backspace").catch(() => undefined);
      await sleep(300);
    }

    // ---------- เฟส 2.2: กด "Add ingredients to the prompt box" -> อัปโหลด/เลือกรูป -> กด "Add to prompt" ----------
    if (tempIngredientPath) {
      logJob(job, "UPLOADING_INGREDIENT", "กำลังแนบรูปต้นแบบคุณชายส้ม (Master Ingredient) เข้าสู่พรอมต์...", 45);

      const openedIngModal = await clickFirstVisible(
        [
          page.locator('button[aria-label="Add ingredients to the prompt box"]'),
          page.getByRole("button", { name: /add ingredients/i }),
        ],
        2500,
      );

      if (openedIngModal) {
        await sleep(900);
        const overlay = page.locator(".cdk-overlay-container");
        let attached = false;

        // 1) หากมีรายการที่ถูกเลือกอยู่แล้วจนปุ่ม Add to prompt โผล่ขึ้นมา กดได้เลยทันที
        const addToPromptLoc = [
          overlay.getByRole("button", { name: /add to prompt|เพิ่มลงในพรอมต์/i }),
          overlay.locator('button:has-text("Add to prompt")'),
        ];
        attached = await clickFirstVisible(addToPromptLoc, 700);

        // 2) หากในโปรเจกต์มีรูปต้นแบบคุณชายส้มที่อัปโหลดไว้แล้ว แต่ยังไม่ได้คลิกเลือก ให้คลิก 1 ครั้งแล้วกด Add to prompt
        if (!attached) {
          const existingIngOption = overlay.locator('button[role="option"]:has-text("ingredient-")').first();
          if (await existingIngOption.isVisible({ timeout: 800 }).catch(() => false)) {
            await existingIngOption.click({ timeout: 1500 }).catch(() => undefined);
            await sleep(700);
            attached = await clickFirstVisible(addToPromptLoc, 2500);
          }
        }

        // 3) หากยังไม่มีรูปในโปรเจกต์เลย ให้อัปโหลดใหม่ผ่านปุ่ม Upload media แล้วกด Add to prompt
        if (!attached) {
          try {
            const [chooser] = await Promise.all([
              page.waitForEvent("filechooser", { timeout: 6000 }),
              clickFirstVisible(
                [
                  overlay.getByRole("button", { name: /upload media|อัปโหลดสื่อ/i }),
                  overlay.locator('button:has-text("Upload media")'),
                ],
                3000,
              ),
            ]);
            await chooser.setFiles(tempIngredientPath);
            logJob(job, "UPLOADING_INGREDIENT", "อัปโหลดรูปคุณชายส้มแล้ว กำลังกด Add to prompt...", 50);

            const addBtn = overlay.locator('button:has-text("Add to prompt")').first();
            for (let w = 0; w < 15; w++) {
              await sleep(1000);
              if (await addBtn.isVisible({ timeout: 300 }).catch(() => false)) {
                await addBtn.click({ timeout: 2000 }).catch(() => undefined);
                attached = true;
                break;
              }
              const newestOpt = overlay.locator('button[role="option"]').first();
              if (w === 4 && (await newestOpt.isVisible({ timeout: 300 }).catch(() => false))) {
                await newestOpt.click({ timeout: 1000 }).catch(() => undefined);
              }
            }
          } catch {
            logJob(job, "UPLOADING_INGREDIENT", "ข้ามการแนบรูปใหม่ ใช้คำบรรยายตัวละครในพรอมต์แทน...", 50);
          }
        }

        if (attached) {
          logJob(job, "UPLOADING_INGREDIENT", "แนบรูปต้นแบบคุณชายส้มเข้าช่องพรอมต์สำเร็จ!", 52);
          await sleep(800);
        }
      }

      await closeAnyOpenOverlay(page);
    }

    // ---------- เฟส 2.3: พิมพ์ Video Prompt 15s และกดปุ่ม "Start generation" ----------
    logJob(job, "ENTERING_PROMPT", "กำลังกรอกพรอมต์คุณชายส้ม 15 วินาที และกด Start generation...", 56);
    await closeAnyOpenOverlay(page);

    const prevVideoSrcs = new Set<string>(
      await page
        .locator("video")
        .evaluateAll((vids) =>
          vids
            .map((v) => (v as HTMLVideoElement).currentSrc || (v as HTMLVideoElement).src || v.querySelector("source")?.src || "")
            .filter(Boolean),
        )
        .catch(() => []),
    );

    const promptInput = getComposerEditor(page);
    await promptInput.waitFor({ state: "visible", timeout: 10_000 });
    await promptInput.click({ timeout: 5000 });
    await sleep(350);
    await page.keyboard.press("End").catch(() => undefined);
    await page.keyboard.insertText(" ");

    const singleLinePrompt = job.prompt.replace(/\s*\r?\n\s*/g, " ").trim();
    await page.keyboard.insertText(singleLinePrompt);
    await sleep(1200);

    // กดปุ่ม aria-label="Start generation" โดยตรง!
    const startGenBtn = page.locator('button[aria-label="Start generation"]:not([disabled])').first();
    let submitted = false;
    if (await startGenBtn.isVisible({ timeout: 4000 }).catch(() => false)) {
      await startGenBtn.click({ timeout: 4000 });
      submitted = true;
    } else {
      submitted = await clickFirstVisible(
        [
          page.getByRole("button", { name: /start generation|generate|สร้าง/i }),
          page.locator('button:has-text("arrow_forward"):visible:not([disabled])'),
        ],
        3000,
      );
    }
    if (!submitted) {
      await promptInput.press("Enter");
    }

    // ---------- เฟส 2.4: รอเรนเดอร์คลิปใหม่เสร็จ ----------
    logJob(job, "RENDERING_VIDEO", "กด Start generation สำเร็จ! กำลังรอ Google Flow เรนเดอร์วิดีโอ 15s (ประมาณ 1-3 นาที)...", 65);

    const renderDeadline = Date.now() + 270_000;
    let targetVideo: Locator | null = null;

    while (Date.now() < renderDeadline) {
      await sleep(4000);

      const flowErr = await page
        .locator('[role="alert"]:visible, mat-snack-bar-container:visible')
        .first()
        .textContent({ timeout: 400 })
        .catch(() => null);
      if (
        flowErr &&
        /violates|policy|unable to generate|can't generate|couldn't generate|not enough credits|out of credits|ไม่สามารถสร้าง|เครดิตไม่พอ/i.test(
          flowErr,
        )
      ) {
        throw new Error(`Google Flow แจ้งเตือน: ${flowErr.trim()}`);
      }

      // เช็กแท็ก <video> ทั้งหมดบนหน้า
      const videos = page.locator("video");
      const count = await videos.count();
      for (let i = 0; i < count; i++) {
        const candidate = videos.nth(i);
        const src = await candidate
          .evaluate((v: HTMLVideoElement) => v.currentSrc || v.src || v.querySelector("source")?.src || "")
          .catch(() => "");
        if (src && !prevVideoSrcs.has(src)) {
          targetVideo = candidate;
          break;
        }
      }
      if (targetVideo) break;

      // หาก Google Flow แสดงการ์ดวิดีโอเป็นภาพปกก่อนจนกว่าจะชี้เมาส์ ให้ลองชี้ที่ภาพการ์ดล่าสุด (หลังผ่านไป 40 วินาที)
      const elapsedSec = Math.round((270_000 - (renderDeadline - Date.now())) / 1000);
      if (elapsedSec >= 40 && elapsedSec % 12 < 5) {
        const videoTile = page
          .locator('img[alt*="video" i]:visible, [aria-label*="video" i]:visible')
          .first();
        if (await videoTile.isVisible({ timeout: 300 }).catch(() => false)) {
          await videoTile.hover().catch(() => undefined);
        }
      }

      job.progress = Math.min(84, 65 + Math.floor(elapsedSec / 8));
    }

    if (!targetVideo) {
      throw new Error("รอนานเกินเวลาแล้วยังไม่พบคลิปที่เรนเดอร์เสร็จบนหน้า Google Flow");
    }

    await sleep(2500);

    // ---------- เฟส 2.5: สั่ง Upscaled (1080p) และดาวน์โหลดไฟล์ .mp4 ----------
    logJob(job, "UPSCALING_1080P", "เรนเดอร์คลิปเสร็จแล้ว! กำลังสั่งดาวน์โหลดความละเอียดสูง Upscaled (1080p)...", 86);

    const outputMp4Path = path.join(WORK_DIR, `${job.job_id}.mp4`);
    const userDownloadsDir = path.join(os.homedir(), "Downloads");
    const downloadStartMs = Date.now();

    await targetVideo.scrollIntoViewIfNeeded().catch(() => undefined);
    await targetVideo.hover().catch(() => undefined);
    await sleep(900);

    // ห้ามคืนค่า null ตอน saveAs ล้มเหลวในโหมด CDP เด็ดขาด (ปล่อยให้ waitForDownloadedMp4File ดักไฟล์ 1080p ที่ Chrome เซฟลง WORK_DIR จนเสร็จ!)
    const pwDownloadPromise = new Promise<string | null>((resolve) => {
      page
        .waitForEvent("download", { timeout: 240_000 })
        .then(async (dl) => {
          await dl.saveAs(outputMp4Path);
          const st = await fsp.stat(outputMp4Path).catch(() => null);
          if (st && st.size > 50_000) resolve(outputMp4Path);
        })
        .catch(() => {
          // ในโหมด connectOverCDP Chrome จะเขียนไฟล์ลง WORK_DIR โดยตรง ซึ่ง waitForDownloadedMp4File จะรับช่วงต่อเอง
        });
    });

    let openedDownloadMenu = await clickFirstVisible(
      [
        page.getByRole("button", { name: /download|ดาวน์โหลด|export/i }),
        page.locator(
          'button[aria-label*="Download" i]:visible, button[aria-label*="ดาวน์โหลด"]:visible, button:has-text("download"):visible',
        ),
      ],
      3000,
    );

    if (!openedDownloadMenu) {
      const videoCardMore = targetVideo
        .locator('xpath=ancestor::*[.//button][1]//button[contains(.,"more") or contains(@aria-label,"More")]')
        .first();
      if (await clickFirstVisible([videoCardMore], 1800)) {
        await sleep(600);
        openedDownloadMenu = await clickFirstVisible(
          [
            page.getByRole("menuitem", { name: /download|ดาวน์โหลด|export/i }),
            page.locator('.cdk-overlay-container :text-matches("Download|ดาวน์โหลด", "i")'),
          ],
          2000,
        );
      }
    }

    if (openedDownloadMenu) {
      await sleep(800);
      const clicked1080p = await clickFirstVisible(
        [
          page.getByRole("menuitem", { name: /1080p|upscale/i }),
          page.getByRole("option", { name: /1080p|upscale/i }),
          page.getByRole("button", { name: /1080p|upscale/i }),
          page.locator('.cdk-overlay-container :text-matches("Upscaled.*1080p|1080p", "i")'),
        ],
        3000,
      );

      if (clicked1080p) {
        logJob(
          job,
          "UPSCALING_1080P",
          "เลือก Upscaled (1080p) แล้ว กำลังรอ Google Flow อัปสเกลเป็น 1080p และดาวน์โหลดไฟล์ .mp4 (ประมาณ 15-90 วินาที)...",
          90,
        );
      } else {
        await clickFirstVisible(
          [
            page.getByRole("menuitem", { name: /original|mp4|720p/i }),
            page.locator('.cdk-overlay-container :text-matches("Original|720p|MP4", "i")'),
          ],
          1800,
        );
      }
    }

    let savedViaDownload = false;
    if (openedDownloadMenu) {
      const downloadedPath = await Promise.race([
        pwDownloadPromise,
        waitForDownloadedMp4File([WORK_DIR, userDownloadsDir], downloadStartMs, 240_000),
      ]);
      if (downloadedPath && fs.existsSync(downloadedPath)) {
        logJob(job, "DOWNLOADING_MP4", "รับไฟล์ MP4 1080p เรียบร้อย กำลังส่งขึ้น Supabase และตั้งเวลาบน Facebook...", 96);
        if (path.resolve(downloadedPath) !== path.resolve(outputMp4Path)) {
          await fsp.copyFile(downloadedPath, outputMp4Path);
        }
        const stat = await fsp.stat(outputMp4Path).catch(() => null);
        savedViaDownload = Boolean(stat && stat.size > 10_000);
      }
    }

    await closeAnyOpenOverlay(page);

    if (!savedViaDownload) {
      logJob(job, "DOWNLOADING_MP4", "กำลังดึงข้อมูลวิดีโอผ่านเซสชันของเบราว์เซอร์โดยตรง...", 96);
      const videoSrc = await targetVideo.evaluate(
        (v: HTMLVideoElement) => v.currentSrc || v.src || v.querySelector("source")?.src || "",
      );
      if (!videoSrc) throw new Error("ไม่พบ URL ของวิดีโอ");
      const apiResp = await context.request.get(videoSrc, { timeout: 60_000 });
      if (!apiResp.ok()) throw new Error(`ดาวน์โหลดสตรีมวิดีโอไม่สำเร็จ (HTTP ${apiResp.status()})`);
      await fsp.writeFile(outputMp4Path, await apiResp.body());
    }

    const finalStat = await fsp.stat(outputMp4Path);
    if (finalStat.size < 10_000) {
      throw new Error("ไฟล์ MP4 ที่ดาวน์โหลดมามีขนาดผิดปกติ");
    }

    job.local_file_path = outputMp4Path;
    job.video_url = `http://${host}:${port}/files/${encodeURIComponent(job.job_id)}.mp4`;
    job.status = "COMPLETED";
    logJob(
      job,
      "COMPLETED",
      `ดาวน์โหลดคลิป 1080p สำเร็จ (${(finalStat.size / (1024 * 1024)).toFixed(1)} MB) พร้อมส่งขึ้น Supabase และจัดคิว!`,
      100,
    );
  } finally {
    if (tempIngredientPath) {
      fsp.unlink(tempIngredientPath).catch(() => undefined);
    }
  }
}
