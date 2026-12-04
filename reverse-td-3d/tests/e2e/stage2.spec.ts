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

test("stage 2 renders articulated models, destructible towers, portal, castle and visual state showcase", async ({
  page
}, testInfo) => {
  const observed = observe(page);
  const mobile = testInfo.project.name.includes("mobile");
  const quality = mobile ? "medium" : "high";
  const started = Date.now();
  await page.goto(`/?quality=${quality}&skipIntro=1`, { waitUntil: "domcontentloaded" });
  await waitForReady(page);
  const loadMs = Date.now() - started;
  await page.waitForFunction(() => (window.__RTD3D__?.frameMs ?? 0) > 0, undefined, { timeout: 20_000 });

  const snapshot = await page.evaluate(() => window.__RTD3D__);
  // إيقاف حلقة الرسم الخلفية مؤقتًا أثناء التقاط اللقطات المتعددة لتفادي اختناق SwiftShader البرمجي
  await page.keyboard.press("KeyP");
  await expect.poll(() => page.evaluate(() => window.__RTD3D__?.paused)).toBe(true);
  expect(snapshot).toBeDefined();
  expect(snapshot?.ready).toBe(true);
  expect(snapshot?.stage).toBe(2);
  expect(snapshot?.version).toBe("2.0.0-stage2");
  expect(snapshot?.webgl).toBe(true);
  expect(snapshot?.renderer).toBe("WebGL2");
  expect(snapshot?.textureCount).toBe(27);
  expect(snapshot?.shadowMapSize).toBe(2048);
  expect(snapshot?.cinematicDuration).toBe(5);
  expect(snapshot?.counts).toEqual({
    monsters: 5,
    paladins: 6,
    towers: 4,
    tacticalProps: 26,
    portalShards: 12
  });
  expect(snapshot?.triangles).toBeGreaterThan(15_000);
  expect(snapshot?.drawCalls).toBeGreaterThan(15);
  expect(snapshot?.errors).toEqual([]);

  await expect(page).toHaveTitle(/الهجوم المعاكس/);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await expect(page.locator("#scene canvas")).toBeVisible();
  await expect(page.locator("#scene")).toHaveAttribute("role", "img");
  await expect(page.locator("#loading")).toBeHidden();
  expect(await page.evaluate(() => document.fonts.check('16px "Cairo"'))).toBe(true);

  const visibleInteractiveCount = await page
    .locator("button:visible, select:visible, input:visible, a:visible")
    .count();
  expect(visibleInteractiveCount).toBeLessThanOrEqual(8);
  expect(visibleInteractiveCount).toBe(6);

  for (const selector of ["#language", "#replay", "#quality", "#focus-select", "#anim-select", "#damage-select"]) {
    const box = await page.locator(selector).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }

  const origins = new Set(observed.requests.filter((url) => url.startsWith("http")).map((url) => new URL(url).origin));
  expect([...origins]).toEqual([new URL(page.url()).origin]);
  expect(observed.errors).toEqual([]);

  // فحص التبديل اللغوي الكامل RTL <-> LTR
  await page.locator("#language").click();
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page).toHaveTitle("Reverse Assault: Lords of Darkness");
  expect(await page.evaluate(() => localStorage.getItem("rtd3d.locale"))).toBe("en");
  await page.locator("#language").click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");

  const canvasSize = await page.evaluate(() => {
    const canvas = document.querySelector("canvas");
    return { width: canvas?.width ?? 0, height: canvas?.height ?? 0 };
  });

  // لقطة الميدان الكامل للمرحلة الثانية
  const overviewDataUrl = await page.evaluate(() => window.__RTD3D_CAPTURE__?.() ?? "");
  expect(overviewDataUrl.startsWith("data:image/png;base64,")).toBe(true);
  const overviewBuffer = Buffer.from(overviewDataUrl.split(",")[1] ?? "", "base64");
  expect(overviewBuffer.length).toBeGreaterThan(50_000);
  const overviewStats = validatePng(overviewBuffer, canvasSize.width, canvasSize.height);

  mkdirSync(screenshotDir, { recursive: true });
  mkdirSync(reportDir, { recursive: true });
  writeFileSync(join(screenshotDir, mobile ? "stage-2-mobile.png" : "stage-2-scene.png"), overviewBuffer);

  // اختبار معرض الحالات البصرية التفاعلي (الوحوش في حالة الهجوم، ثم الأبراج في حالة التدمير)
  await page.locator("#focus-select").selectOption("monsters");
  await page.locator("#anim-select").selectOption("attack");
  await expect.poll(() => page.evaluate(() => window.__RTD3D__?.focus)).toBe("monsters");
  await expect.poll(() => page.evaluate(() => window.__RTD3D__?.activeAnimState)).toBe("attack");

  if (!mobile) {
    const monstersDataUrl = await page.evaluate(() => window.__RTD3D_CAPTURE__?.() ?? "");
    const monstersBuffer = Buffer.from(monstersDataUrl.split(",")[1] ?? "", "base64");
    validatePng(monstersBuffer, canvasSize.width, canvasSize.height);
    writeFileSync(join(screenshotDir, "stage-2-monsters.png"), monstersBuffer);
  }

  await page.locator("#focus-select").selectOption("towers");
  await page.locator("#damage-select").selectOption("destroyed");
  await expect.poll(() => page.evaluate(() => window.__RTD3D__?.focus)).toBe("towers");
  await expect.poll(() => page.evaluate(() => window.__RTD3D__?.activeDamageState)).toBe("destroyed");
  await expect.poll(() => page.evaluate(() => window.__RTD3D__?.portalState)).toBe("dormant");

  if (!mobile) {
    const towersDataUrl = await page.evaluate(() => window.__RTD3D_CAPTURE__?.() ?? "");
    const towersBuffer = Buffer.from(towersDataUrl.split(",")[1] ?? "", "base64");
    validatePng(towersBuffer, canvasSize.width, canvasSize.height);
    writeFileSync(join(screenshotDir, "stage-2-towers-destroyed.png"), towersBuffer);
  }

  // التحقق من اختصارات لوحة المفاتيح وتزامن عنوان URL مع الحالة البصرية
  await page.keyboard.press("Digit2");
  await expect.poll(() => page.evaluate(() => window.__RTD3D__?.focus)).toBe("portal");
  expect(await page.evaluate(() => window.location.search)).toContain("focus=portal");
  expect(await page.evaluate(() => window.location.search)).toContain("damage=destroyed");
  await page.keyboard.press("BracketRight");
  await expect.poll(() => page.evaluate(() => window.__RTD3D__?.focus)).toBe("monsters");
  await page.keyboard.press("KeyM");
  await expect.poll(() => page.evaluate(() => window.__RTD3D__?.animSelection)).toBe("hit");

  const viewport = page.viewportSize();
  const metrics = {
    stage: 2,
    version: snapshot?.version,
    project: testInfo.project.name,
    capturedAt: new Date().toISOString(),
    loadMs,
    quality,
    viewport,
    webgl: snapshot?.renderer,
    fps: snapshot?.fps,
    frameMs: snapshot?.frameMs,
    drawCalls: snapshot?.drawCalls,
    triangles: snapshot?.triangles,
    proceduralTextures: snapshot?.textureCount,
    shadowMapSize: snapshot?.shadowMapSize,
    counts: snapshot?.counts,
    cinematicSeconds: snapshot?.cinematicDuration,
    image: { bytes: overviewBuffer.length, ...overviewStats },
    consoleErrors: observed.errors,
    note: "SwiftShader/CI software rendering is not real-device performance evidence."
  };
  const metricsName = mobile ? "stage-2-metrics-mobile.json" : "stage-2-metrics.json";
  writeFileSync(join(reportDir, metricsName), `${JSON.stringify(metrics, null, 2)}\n`);
  expect(observed.errors).toEqual([]);
});

test("stage 2 cinematic hands over to bounded orbit and pause works", async ({ page }, testInfo) => {
  const observed = observe(page);
  await page.goto("/?quality=low", { waitUntil: "domcontentloaded" });
  await waitForReady(page);
  const snapshot = await page.evaluate(() => window.__RTD3D__);
  expect(snapshot?.stage).toBe(2);
  expect(snapshot?.cinematicDuration).toBe(5);

  const started = Date.now();
  await page.waitForFunction(() => window.__RTD3D__?.cameraMode === "orbit", undefined, { timeout: 15_000 });
  const cinematicMs = Date.now() - started;
  expect(cinematicMs).toBeGreaterThan(2_500);
  expect(cinematicMs).toBeLessThan(9_500);
  expect(observed.errors).toEqual([]);

  await page.locator("#replay").click();
  await expect.poll(() => page.evaluate(() => window.__RTD3D__?.cameraMode)).toBe("cinematic");
  await page.waitForFunction(() => window.__RTD3D__?.cameraMode === "orbit", undefined, { timeout: 15_000 });

  await page.keyboard.press("KeyP");
  await expect.poll(() => page.evaluate(() => window.__RTD3D__?.paused)).toBe(true);
  await expect(page.locator("body")).toHaveAttribute("data-paused", "true");
  await page.keyboard.press("KeyP");
  await expect.poll(() => page.evaluate(() => window.__RTD3D__?.paused)).toBe(false);
  expect(observed.errors).toEqual([]);

  mkdirSync(reportDir, { recursive: true });
  const metricsPath = join(reportDir, `stage-2-cinematic-${testInfo.project.name}.json`);
  writeFileSync(
    metricsPath,
    `${JSON.stringify({ project: testInfo.project.name, cinematicWallClockMs: cinematicMs, targetSeconds: 5, note: "Measured under software WebGL; frame quantization can exceed the target." }, null, 2)}\n`
  );
});
