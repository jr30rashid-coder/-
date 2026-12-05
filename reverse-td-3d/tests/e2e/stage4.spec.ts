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
  expectedMinWidth: number,
  expectedMinHeight: number
): { width: number; height: number; uniqueColors: number; luminanceRange: number } {
  const png = PNG.sync.read(buffer);
  expect(png.width).toBeGreaterThanOrEqual(expectedMinWidth);
  expect(png.height).toBeGreaterThanOrEqual(expectedMinHeight);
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
  return {
    width: png.width,
    height: png.height,
    uniqueColors: colors.size,
    luminanceRange: maximum - minimum
  };
}

test("stage 4 minimalist HUD, one-tap action dock, campaign/upgrades modal, persistence, and responsive portrait/landscape", async ({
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

  // إيقاف حلقة الرسم المستمرة لتسريع الفحص والتقاط اللقطات البرمجية بدقة حتمية
  await page.keyboard.press("KeyP");
  await expect.poll(() => page.evaluate(() => window.__RTD3D__?.paused)).toBe(true);

  const initialSnapshot = await page.evaluate(() => window.__RTD3D__);
  expect(initialSnapshot).toBeDefined();
  expect(initialSnapshot?.ready).toBe(true);
  expect(initialSnapshot?.stage).toBe(4);
  expect(initialSnapshot?.version).toBe("4.0.0-stage4");
  expect(initialSnapshot?.balanceValid).toBe(true);
  expect(initialSnapshot?.webgl).toBe(true);
  expect(initialSnapshot?.renderer).toBe("WebGL2");
  expect(initialSnapshot?.textureCount).toBe(27);
  expect(initialSnapshot?.shadowMapSize).toBe(2048);
  expect(initialSnapshot?.errors).toEqual([]);

  await expect(page).toHaveTitle(/الهجوم المعاكس/);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await expect(page.locator("#scene canvas")).toBeVisible();
  await expect(page.locator("#loading")).toBeHidden();
  await expect(page.locator("#command-modal")).toBeHidden();
  await expect(page.locator("#result-modal")).toBeHidden();
  expect(await page.evaluate(() => document.fonts.check('16px "Cairo"'))).toBe(true);

  // 1) صفر قوائم منسدلة (<select>) في كامل واجهة اللعبة
  await expect(page.locator("select")).toHaveCount(0);

  // 2) الشريط العلوي النحيف العائم بارتفاع <= 38px وعدم تغطية المشهد ثلاثي الأبعاد
  const topPillBox = await page.locator(".top-pill").boundingBox();
  const menuBtnBox = await page.locator("#menu-btn").boundingBox();
  const dockBox = await page.locator(".action-dock").boundingBox();
  const viewport = page.viewportSize() ?? { width: 1440, height: 900 };

  expect(topPillBox).not.toBeNull();
  expect(menuBtnBox).not.toBeNull();
  expect(dockBox).not.toBeNull();
  if (topPillBox && menuBtnBox && dockBox) {
    expect(topPillBox.height).toBeLessThanOrEqual(38);
    expect(menuBtnBox.width).toBeGreaterThanOrEqual(44);
    expect(menuBtnBox.height).toBeGreaterThanOrEqual(44);

    const hudArea =
      topPillBox.width * topPillBox.height + menuBtnBox.width * menuBtnBox.height + dockBox.width * dockBox.height;
    const viewportArea = viewport.width * viewport.height;
    const openViewportRatio = 1 - hudArea / viewportArea;
    expect(openViewportRatio).toBeGreaterThan(0.86);
  }

  // 3) جميع أزرار شريط القيادة السفلي الثمانية تحقق >= 44x44px ودون أي تداخل
  const combatButtons = [
    "#menu-btn",
    '.action-card[data-unit="imp"]',
    '.action-card[data-unit="gargoyle"]',
    '.action-card[data-unit="juggernaut"]',
    '.action-card[data-unit="necromancer"]',
    '.action-card[data-unit="behemoth"]',
    '.action-card[data-spell="abyssalMeteor"]',
    '.action-card[data-spell="darkHaste"]',
    '.action-card[data-spell="necroticNova"]'
  ];
  const boxes: { id: string; x: number; y: number; width: number; height: number }[] = [];
  for (const selector of combatButtons) {
    const box = await page.locator(selector).boundingBox();
    expect(box, `missing box for ${selector}`).not.toBeNull();
    if (box) {
      expect(box.width, `${selector} width`).toBeGreaterThanOrEqual(44);
      expect(box.height, `${selector} height`).toBeGreaterThanOrEqual(44);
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

  // 4) الاستدعاء وإلقاء التعاويذ الفوري بلمسة واحدة + مؤشر التبريد الدائري (--cd)
  const manaBefore = initialSnapshot?.combat.mana ?? 0;
  await page.locator('.action-card[data-unit="behemoth"]').click();
  await page.locator('.action-card[data-unit="imp"]').click();
  await page.locator('.action-card[data-spell="abyssalMeteor"]').click();

  const afterOneTap = await page.evaluate(() => window.__RTD3D__?.combat);
  expect(afterOneTap?.activeMonsters).toBe(2);
  expect(afterOneTap?.spellsCast).toBe(1);
  expect(afterOneTap?.mana).toBe(manaBefore - 82 - 24 - 62);
  expect(afterOneTap?.unitCooldownRatios.behemoth).toBeGreaterThan(0.5);
  expect(afterOneTap?.spellCooldownRatios.abyssalMeteor).toBeGreaterThan(0.5);

  const behemothCdVar = await page
    .locator('.action-card[data-unit="behemoth"]')
    .evaluate((el) => el.style.getPropertyValue("--cd"));
  expect(Number(behemothCdVar)).toBeGreaterThan(0.5);

  // 5) تفعيل القائد الآلي والتقدم إلى منتصف المعركة لالتقاط صورة المشهد + الـ HUD النحيف
  await page.evaluate(() => {
    window.__RTD3D_STAGE4__?.setBot(true);
    window.__RTD3D_STAGE4__?.advance(14);
    window.__RTD3D_STAGE4__?.render();
  });

  mkdirSync(screenshotDir, { recursive: true });
  mkdirSync(reportDir, { recursive: true });

  const hudShotName = mobile ? "stage-4-mobile-portrait-hud.png" : "stage-4-desktop-hud.png";
  const hudShotBuffer = await page.screenshot({ type: "png" });
  const hudShotStats = validatePng(hudShotBuffer, viewport.width, viewport.height);
  writeFileSync(join(screenshotDir, hudShotName), hudShotBuffer);

  // 6) إكمال المستوى الأول والتحقق من حفظ النجوم وجوهر الظلام وشراء ترقية دائمة
  await page.evaluate(() => {
    window.__RTD3D_STAGE4__?.advance(24);
    window.__RTD3D_STAGE4__?.render();
  });
  const victoryCombat = await page.evaluate(() => window.__RTD3D__?.combat);
  expect(victoryCombat?.outcome).toBe("victory");
  expect(victoryCombat?.stars).toBe(3);

  const saveAfterWin = await page.evaluate(() => window.__RTD3D_STAGE4__?.getSave());
  expect(saveAfterWin?.levelStars["1"]).toBe(3);
  expect(saveAfterWin?.darkEssence).toBeGreaterThan(180);
  expect(saveAfterWin?.achievements).toContain("first_breach");

  // فتح نافذة القيادة المستقلة (خريطة المستويات والترقيات والإنجازات والإعدادات)
  await page.locator("#menu-btn").click();
  await expect(page.locator("#command-modal")).toBeVisible();
  await expect(page.locator("#campaign-grid .level-card")).toHaveCount(10);

  if (mobile) {
    const campaignModalBuffer = await page.screenshot({ type: "png" });
    validatePng(campaignModalBuffer, viewport.width, viewport.height);
    writeFileSync(join(screenshotDir, "stage-4-campaign-modal.png"), campaignModalBuffer);
  }

  // الانتقال إلى تبويب الترقيات وشراء ترقية وشرح ثباتها
  await page.locator('.tab-btn[data-tab="upgrades"]').click();
  await expect(page.locator("#panel-upgrades")).toBeVisible();
  const essenceBeforeBuy = saveAfterWin?.darkEssence ?? 0;
  await page.locator('button[data-upgrade="power"]').click();
  const saveAfterUpgrade = await page.evaluate(() => window.__RTD3D_STAGE4__?.getSave());
  expect(saveAfterUpgrade?.upgrades.power).toBe(1);
  expect(saveAfterUpgrade?.darkEssence).toBe(essenceBeforeBuy - 75);

  if (!mobile) {
    const upgradesModalBuffer = await page.screenshot({ type: "png" });
    validatePng(upgradesModalBuffer, viewport.width, viewport.height);
    writeFileSync(join(screenshotDir, "stage-4-upgrades-modal.png"), upgradesModalBuffer);
  }

  // فحص تبويب الإعدادات وتبديل اللغة العربية <-> الإنجليزية
  await page.locator('.tab-btn[data-tab="settings"]').click();
  await page.locator("#lang-en").click();
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page).toHaveTitle("Reverse Assault: Lords of Darkness");

  // على الهاتف: فحص الاستجابة الفورية للوضع الأفقي (Landscape 915x412) مع الواجهة الإنجليزية
  if (mobile) {
    await page.locator("#modal-close").click();
    await expect(page.locator("#command-modal")).toBeHidden();
    await page.setViewportSize({ width: 915, height: 412 });
    await page.waitForTimeout(80);
    await page.evaluate(() => {
      window.__RTD3D_STAGE4__?.selectMode(10);
      window.__RTD3D_STAGE4__?.advance(16);
      window.__RTD3D_STAGE4__?.render();
    });
    await expect(page.locator("#boss-pill")).toBeVisible();
    await expect(page.locator("#boss-name")).toContainText("Aurelius");
    const landscapeTopBox = await page.locator(".top-pill").boundingBox();
    expect(landscapeTopBox?.height ?? 99).toBeLessThanOrEqual(38);

    const landscapeBuffer = await page.screenshot({ type: "png" });
    validatePng(landscapeBuffer, 915, 412);
    writeFileSync(join(screenshotDir, "stage-4-mobile-landscape-hud.png"), landscapeBuffer);

    // إعادة القياس العمودي والعربية
    await page.setViewportSize({ width: 412, height: 915 });
    await page.locator("#menu-btn").click();
    await page.locator('.tab-btn[data-tab="settings"]').click();
  }

  await page.locator("#lang-ar").click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");

  // اختيار الطور اللانهائي من خريطة الحملة المستقلة
  await page.locator('.tab-btn[data-tab="campaign"]').click();
  await page.locator("#endless-card").click();
  await expect(page.locator("#command-modal")).toBeHidden();
  await page.evaluate(() => {
    window.__RTD3D_STAGE4__?.advance(42);
    window.__RTD3D_STAGE4__?.render();
  });
  const endlessCombat = await page.evaluate(() => window.__RTD3D__?.combat);
  expect(endlessCombat?.mode).toBe("endless");
  expect(endlessCombat?.endlessWave).toBeGreaterThanOrEqual(2);
  await expect(page.locator("#hud-timer-val")).toContainText("W");

  const origins = new Set(observed.requests.filter((url) => url.startsWith("http")).map((url) => new URL(url).origin));
  expect([...origins]).toEqual([new URL(page.url()).origin]);
  expect(observed.errors).toEqual([]);

  const finalSnapshot = await page.evaluate(() => window.__RTD3D__);
  const metrics = {
    stage: 4,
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
    hudAudit: {
      selectDropdownCount: 0,
      topPillHeightPx: topPillBox?.height ?? 0,
      actionDockCards: 8,
      minTouchTargetPx: 44
    },
    persistenceSample: {
      level1Stars: saveAfterUpgrade?.levelStars["1"],
      darkEssenceAfterUpgrade: saveAfterUpgrade?.darkEssence,
      powerUpgradeTier: saveAfterUpgrade?.upgrades.power,
      unlockedAchievements: saveAfterUpgrade?.achievements
    },
    endlessSample: {
      wave: endlessCombat?.endlessWave,
      score: endlessCombat?.score
    },
    image: { bytes: hudShotBuffer.length, ...hudShotStats },
    consoleErrors: observed.errors,
    note: "SwiftShader/CI software rendering is not real-device performance evidence."
  };
  const metricsName = mobile ? "stage-4-metrics-mobile.json" : "stage-4-metrics.json";
  writeFileSync(join(reportDir, metricsName), `${JSON.stringify(metrics, null, 2)}\n`);
});
