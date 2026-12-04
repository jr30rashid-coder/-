import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";

const screenshotDir = join(process.cwd(), "docs", "screenshots");
const reportDir = join(process.cwd(), "docs", "reports");

interface ConsoleEntry {
  type: string;
  text: string;
}

function observe(page: Page): { errors: string[]; requests: string[]; consoles: ConsoleEntry[] } {
  const errors: string[] = [];
  const requests: string[] = [];
  const consoles: ConsoleEntry[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    consoles.push({ type: message.type(), text: message.text() });
    if (message.type() === "error" || message.type() === "warning") {
      errors.push(`${message.type()}: ${message.text()}`);
    }
  });
  page.on("request", (request) => requests.push(request.url()));
  page.on("requestfailed", (request) =>
    errors.push(`requestfailed: ${request.url()} ${request.failure()?.errorText ?? ""}`)
  );
  return { errors, requests, consoles };
}

async function waitForReady(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__RTD3D__?.ready === true, undefined, { timeout: 75_000 });
}

function validatePng(
  buffer: Buffer,
  expectedWidth: number,
  expectedHeight: number
): { uniqueColors: number; luminanceRange: number } {
  const png = PNG.sync.read(buffer);
  expect(png.width).toBe(expectedWidth);
  expect(png.height).toBe(expectedHeight);
  const colors = new Set<string>();
  let minimum = 255;
  let maximum = 0;
  for (let offset = 0; offset < png.data.length; offset += 4 * 997) {
    const r = png.data[offset] ?? 0;
    const g = png.data[offset + 1] ?? 0;
    const b = png.data[offset + 2] ?? 0;
    const a = png.data[offset + 3] ?? 0;
    if (a === 0) continue;
    colors.add(`${r >> 3}-${g >> 3}-${b >> 3}`);
    const luminance = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
    minimum = Math.min(minimum, luminance);
    maximum = Math.max(maximum, luminance);
  }
  expect(colors.size).toBeGreaterThan(20);
  expect(maximum - minimum).toBeGreaterThan(50);
  return { uniqueColors: colors.size, luminanceRange: maximum - minimum };
}

test("stage 3 runs deterministic A* combat, manual summoning/spells, boss encounters, level victory, and endless waves", async ({
  page
}, testInfo) => {
  const observed = observe(page);
  const mobile = testInfo.project.name.includes("mobile");
  const quality = mobile ? "medium" : "high";
  const started = Date.now();
  await page.goto(`/?quality=${quality}&skipIntro=1&bot=0`, { waitUntil: "domcontentloaded" });
  await waitForReady(page);
  const loadMs = Date.now() - started;
  await page.waitForFunction(() => (window.__RTD3D__?.frameMs ?? 0) > 0, undefined, { timeout: 20_000 });

  // إيقاف حلقة الرسم المستمرة أثناء خطوات المحاكاة الحتمية والتقاط اللقطات لتفادي اختناق SwiftShader البرمجي
  await page.keyboard.press("KeyP");
  await expect.poll(() => page.evaluate(() => window.__RTD3D__?.paused)).toBe(true);

  const initialSnapshot = await page.evaluate(() => window.__RTD3D__);
  expect(initialSnapshot).toBeDefined();
  expect(initialSnapshot?.ready).toBe(true);
  expect(initialSnapshot?.stage).toBe(3);
  expect(initialSnapshot?.version).toBe("3.0.0-stage3");
  expect(initialSnapshot?.balanceValid).toBe(true);
  expect(initialSnapshot?.webgl).toBe(true);
  expect(initialSnapshot?.renderer).toBe("WebGL2");
  expect(initialSnapshot?.textureCount).toBe(27);
  expect(initialSnapshot?.shadowMapSize).toBe(2048);
  expect(initialSnapshot?.cinematicDuration).toBe(5);
  expect(initialSnapshot?.counts).toEqual({
    monstersPool: 22,
    defendersPool: 14,
    towers: 4,
    tacticalProps: 26,
    portalShards: 12
  });
  expect(initialSnapshot?.triangles).toBeGreaterThan(15_000);
  expect(initialSnapshot?.drawCalls).toBeGreaterThan(15);
  expect(initialSnapshot?.errors).toEqual([]);

  await expect(page).toHaveTitle(/الهجوم المعاكس/);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await expect(page.locator("#scene canvas")).toBeVisible();
  await expect(page.locator("#scene")).toHaveAttribute("role", "img");
  await expect(page.locator("#loading")).toBeHidden();
  expect(await page.evaluate(() => document.fonts.check('16px "Cairo"'))).toBe(true);

  // التحقق من حد عناصر التحكم التفاعلية (<= 8) وأبعاد اللمس (>= 44px) وعدم التداخل
  const controlSelectors = [
    "#quality",
    "#bot-toggle",
    "#language",
    "#mode-select",
    "#unit-select",
    "#summon-btn",
    "#spell-select",
    "#cast-btn"
  ];
  const visibleInteractiveCount = await page
    .locator("button:visible, select:visible, input:visible, a:visible")
    .count();
  expect(visibleInteractiveCount).toBeLessThanOrEqual(8);
  expect(visibleInteractiveCount).toBe(8);

  const boxes: { id: string; x: number; y: number; width: number; height: number }[] = [];
  for (const selector of controlSelectors) {
    const box = await page.locator(selector).boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
      boxes.push({ id: selector, ...box });
    }
  }
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      if (!a || !b) continue;
      const overlaps =
        a.x < b.x + b.width - 1 && a.x + a.width - 1 > b.x && a.y < b.y + b.height - 1 && a.y + a.height - 1 > b.y;
      expect(overlaps, `overlap between ${a.id} and ${b.id}`).toBe(false);
    }
  }

  const origins = new Set(observed.requests.filter((url) => url.startsWith("http")).map((url) => new URL(url).origin));
  expect([...origins]).toEqual([new URL(page.url()).origin]);
  expect(observed.errors).toEqual([]);

  // فحص الاستدعاء اليدوي واقتصاد المانا وإلقاء التعاويذ
  const manaBeforeSummon = initialSnapshot?.combat.mana ?? 0;
  expect(initialSnapshot?.combat.botEnabled).toBe(false);
  expect(initialSnapshot?.combat.activeMonsters).toBe(0);

  await page.locator("#unit-select").selectOption("behemoth");
  await page.locator("#summon-btn").click();
  await page.keyboard.press("Digit1");

  const afterSummon = await page.evaluate(() => window.__RTD3D__?.combat);
  expect(afterSummon?.activeMonsters).toBe(2);
  expect(afterSummon?.totalSummoned).toBe(2);
  expect(afterSummon?.mana).toBe(manaBeforeSummon - 82 - 24);

  await page.locator("#spell-select").selectOption("abyssalMeteor");
  await page.locator("#cast-btn").click();
  const afterSpell = await page.evaluate(() => window.__RTD3D__?.combat);
  expect(afterSpell?.spellsCast).toBe(1);
  expect(afterSpell?.mana).toBe((afterSummon?.mana ?? 0) - 62);

  // فحص التبديل اللغوي الكامل RTL <-> LTR
  await page.locator("#language").click();
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page).toHaveTitle("Reverse Assault: Lords of Darkness");
  await page.locator("#language").click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");

  const canvasSize = await page.evaluate(() => {
    const canvas = document.querySelector("canvas");
    return { width: canvas?.width ?? 0, height: canvas?.height ?? 0 };
  });

  // تفعيل القائد الآلي ومحاكاة حصار المستوى الأول حتى الاشتباك ثم الانتصار بثلاث نجوم
  await page.locator("#bot-toggle").click();
  await expect.poll(() => page.evaluate(() => window.__RTD3D__?.combat.botEnabled)).toBe(true);
  await page.evaluate(() => window.__RTD3D_STAGE3__?.advance(15));

  const midSiege = await page.evaluate(() => window.__RTD3D__?.combat);
  expect(midSiege?.activeMonsters).toBeGreaterThan(2);

  const siegeDataUrl = await page.evaluate(() => window.__RTD3D_CAPTURE__?.() ?? "");
  expect(siegeDataUrl.startsWith("data:image/png;base64,")).toBe(true);
  const siegeBuffer = Buffer.from(siegeDataUrl.split(",")[1] ?? "", "base64");
  expect(siegeBuffer.length).toBeGreaterThan(50_000);
  const siegeStats = validatePng(siegeBuffer, canvasSize.width, canvasSize.height);

  mkdirSync(screenshotDir, { recursive: true });
  mkdirSync(reportDir, { recursive: true });
  writeFileSync(join(screenshotDir, mobile ? "stage-3-mobile.png" : "stage-3-scene.png"), siegeBuffer);

  await page.evaluate(() => window.__RTD3D_STAGE3__?.advance(22));
  const level1Victory = await page.evaluate(() => window.__RTD3D__?.combat);
  expect(level1Victory?.outcome).toBe("victory");
  expect(level1Victory?.keepHp).toBe(0);
  expect(level1Victory?.stars).toBe(3);
  await expect(page.locator("#scene-heading")).toContainText("★★★");

  // اختبار الزعيم الأعلى أوريليوس في المستوى العاشر
  await page.locator("#mode-select").selectOption("10");
  await page.evaluate(() => window.__RTD3D_STAGE3__?.advance(16));
  const bossCombat = await page.evaluate(() => window.__RTD3D__?.combat);
  expect(bossCombat?.mode).toBe(10);
  expect(bossCombat?.activeBossId).toBe("highKingAurelius");
  expect(bossCombat?.bossHp).toBeGreaterThan(0);
  await expect(page.locator("#boss-banner")).toBeVisible();
  await expect(page.locator("#boss-name")).toContainText("أوريليوس");

  if (!mobile) {
    const bossDataUrl = await page.evaluate(() => window.__RTD3D_CAPTURE__?.() ?? "");
    const bossBuffer = Buffer.from(bossDataUrl.split(",")[1] ?? "", "base64");
    validatePng(bossBuffer, canvasSize.width, canvasSize.height);
    writeFileSync(join(screenshotDir, "stage-3-boss-aurelius.png"), bossBuffer);
  }

  // اختبار الطور اللانهائي وتصاعد الموجات والنقاط
  await page.locator("#mode-select").selectOption("endless");
  await page.evaluate(() => window.__RTD3D_STAGE3__?.advance(45));
  const endlessCombat = await page.evaluate(() => window.__RTD3D__?.combat);
  expect(endlessCombat?.mode).toBe("endless");
  expect(endlessCombat?.endlessWave).toBeGreaterThanOrEqual(2);
  expect(endlessCombat?.score).toBeGreaterThan(5_000);

  if (!mobile) {
    const endlessDataUrl = await page.evaluate(() => window.__RTD3D_CAPTURE__?.() ?? "");
    const endlessBuffer = Buffer.from(endlessDataUrl.split(",")[1] ?? "", "base64");
    validatePng(endlessBuffer, canvasSize.width, canvasSize.height);
    writeFileSync(join(screenshotDir, "stage-3-endless.png"), endlessBuffer);
  }

  const finalSnapshot = await page.evaluate(() => window.__RTD3D__);
  const viewport = page.viewportSize();
  const metrics = {
    stage: 3,
    version: finalSnapshot?.version,
    project: testInfo.project.name,
    capturedAt: new Date().toISOString(),
    loadMs,
    quality,
    viewport,
    webgl: finalSnapshot?.renderer,
    fps: initialSnapshot?.fps,
    frameMs: initialSnapshot?.frameMs,
    drawCalls: finalSnapshot?.drawCalls,
    triangles: finalSnapshot?.triangles,
    proceduralTextures: finalSnapshot?.textureCount,
    shadowMapSize: finalSnapshot?.shadowMapSize,
    counts: finalSnapshot?.counts,
    level1Outcome: {
      outcome: level1Victory?.outcome,
      stars: level1Victory?.stars,
      towersDestroyed: level1Victory?.towersDestroyed
    },
    level10Boss: {
      bossId: bossCombat?.activeBossId,
      bossHp: bossCombat?.bossHp,
      bossMaxHp: bossCombat?.bossMaxHp
    },
    endlessSample: {
      wave: endlessCombat?.endlessWave,
      score: endlessCombat?.score
    },
    image: { bytes: siegeBuffer.length, ...siegeStats },
    consoleErrors: observed.errors,
    note: "SwiftShader/CI software rendering is not real-device performance evidence."
  };
  const metricsName = mobile ? "stage-3-metrics-mobile.json" : "stage-3-metrics.json";
  writeFileSync(join(reportDir, metricsName), `${JSON.stringify(metrics, null, 2)}\n`);
  expect(observed.errors).toEqual([]);
});

test("stage 3 cinematic camera hands over to bounded orbit, replays via Space, and pauses cleanly", async ({
  page
}, testInfo) => {
  const observed = observe(page);
  await page.goto("/?quality=low", { waitUntil: "domcontentloaded" });
  await waitForReady(page);
  const snapshot = await page.evaluate(() => window.__RTD3D__);
  expect(snapshot?.stage).toBe(3);
  expect(snapshot?.cinematicDuration).toBe(5);

  const started = Date.now();
  await page.waitForFunction(() => window.__RTD3D__?.cameraMode === "orbit", undefined, { timeout: 15_000 });
  const cinematicMs = Date.now() - started;
  expect(cinematicMs).toBeGreaterThan(2_500);
  expect(cinematicMs).toBeLessThan(9_500);
  expect(observed.errors).toEqual([]);

  await page.keyboard.press("Space");
  await expect.poll(() => page.evaluate(() => window.__RTD3D__?.cameraMode)).toBe("cinematic");
  await page.waitForFunction(() => window.__RTD3D__?.cameraMode === "orbit", undefined, { timeout: 15_000 });

  await page.keyboard.press("KeyP");
  await expect.poll(() => page.evaluate(() => window.__RTD3D__?.paused)).toBe(true);
  await expect(page.locator("body")).toHaveAttribute("data-paused", "true");
  await page.keyboard.press("KeyP");
  await expect.poll(() => page.evaluate(() => window.__RTD3D__?.paused)).toBe(false);
  expect(observed.errors).toEqual([]);

  mkdirSync(reportDir, { recursive: true });
  const metricsPath = join(reportDir, `stage-3-cinematic-${testInfo.project.name}.json`);
  writeFileSync(
    metricsPath,
    `${JSON.stringify({ project: testInfo.project.name, cinematicWallClockMs: cinematicMs, targetSeconds: 5, note: "Measured under software WebGL; frame quantization can exceed the target." }, null, 2)}\n`
  );
});
