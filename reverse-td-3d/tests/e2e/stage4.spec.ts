import { expect, test, type Locator, type Page } from "@playwright/test";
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

async function triggerLongPress(locator: Locator, page: Page, holdMs = 410): Promise<void> {
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  if (!box) return;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await locator.dispatchEvent("pointerdown", {
    button: 0,
    buttons: 1,
    clientX: cx,
    clientY: cy,
    pointerId: 1,
    pointerType: "touch",
    isPrimary: true
  });
  await page.waitForTimeout(holdMs);
  await locator.dispatchEvent("pointerup", {
    button: 0,
    buttons: 0,
    clientX: cx,
    clientY: cy,
    pointerId: 1,
    pointerType: "touch",
    isPrimary: true
  });
  // المتصفح يطلق حدث click بعد pointerup على نفس العنصر؛ نتحقق من ابتلاعه وعدم استدعاء الوحدة
  await locator.dispatchEvent("click", {
    button: 0,
    clientX: cx,
    clientY: cy
  });
}

async function dispatchTouchDoubleTap(locator: Locator, page: Page, clientX: number, clientY: number): Promise<void> {
  for (let tap = 0; tap < 2; tap++) {
    await locator.dispatchEvent("pointerdown", {
      button: 0,
      buttons: 1,
      clientX,
      clientY,
      pointerId: 7,
      pointerType: "touch",
      isPrimary: true
    });
    await page.waitForTimeout(30);
    await locator.dispatchEvent("pointerup", {
      button: 0,
      buttons: 0,
      clientX,
      clientY,
      pointerId: 7,
      pointerType: "touch",
      isPrimary: true
    });
    if (tap === 0) {
      await page.waitForTimeout(80);
    }
  }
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

test("stage 4 UX completion: 8 cards, 350ms long-press, unit caps, 6 camera views, independent gate/citadel HP, touch spell aim, and responsive HUD", async ({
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
  expect(initialSnapshot?.errors).toEqual([]);

  // عدم ظهور لوحة المطور في الوضع العادي وعدم تفعيل اختصار KeyN خارج وضع المطور
  await expect(page.locator(".debug-panel")).toHaveCount(0);
  await page.keyboard.press("KeyN");
  expect(await page.evaluate(() => window.__RTD3D__?.combat.mode)).toBe(1);

  await expect(page).toHaveTitle(/الهجوم المعاكس/);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await expect(page.locator("#scene canvas")).toBeVisible();
  await expect(page.locator("#loading")).toBeHidden();
  await expect(page.locator("#command-modal")).toBeHidden();
  await expect(page.locator("#result-modal")).toBeHidden();
  await expect(page.locator("#card-tooltip")).toBeHidden();
  expect(await page.evaluate(() => document.fonts.check('16px "Cairo"'))).toBe(true);

  // 1) صفر قوائم منسدلة (<select>) والتحقق من الشريط العلوي والأزرار العشر (الكاميرا + القائمة + البطاقات الثماني)
  await expect(page.locator("select")).toHaveCount(0);
  await expect(page.locator("#pill-gate")).toBeVisible();
  await expect(page.locator("#pill-citadel")).toBeVisible();
  await expect(page.locator("#hud-gate-val")).toHaveText("100%");
  await expect(page.locator("#hud-citadel-val")).toHaveText("100%");

  const topPillBox = await page.locator(".top-pill").boundingBox();
  const cameraBtnBox = await page.locator("#camera-btn").boundingBox();
  const menuBtnBox = await page.locator("#menu-btn").boundingBox();
  const dockBox = await page.locator(".action-dock").boundingBox();
  const viewport = page.viewportSize() ?? { width: 1440, height: 900 };

  expect(topPillBox).not.toBeNull();
  expect(cameraBtnBox).not.toBeNull();
  expect(menuBtnBox).not.toBeNull();
  expect(dockBox).not.toBeNull();
  if (topPillBox && cameraBtnBox && menuBtnBox && dockBox) {
    expect(topPillBox.height).toBeLessThanOrEqual(38);
    expect(cameraBtnBox.width).toBeGreaterThanOrEqual(44);
    expect(cameraBtnBox.height).toBeGreaterThanOrEqual(44);
    expect(menuBtnBox.width).toBeGreaterThanOrEqual(44);
    expect(menuBtnBox.height).toBeGreaterThanOrEqual(44);

    const hudArea =
      topPillBox.width * topPillBox.height +
      cameraBtnBox.width * cameraBtnBox.height +
      menuBtnBox.width * menuBtnBox.height +
      dockBox.width * dockBox.height;
    const viewportArea = viewport.width * viewport.height;
    const openViewportRatio = 1 - hudArea / viewportArea;
    expect(openViewportRatio).toBeGreaterThan(0.85);
  }

  // التحقق من أبعاد وعدم تداخل جميع عناصر التفاعل القتالية (10 عناصر: زر الكاميرا + زر القائمة + 8 بطاقات)
  const combatButtons = [
    "#camera-btn",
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

  // 2 & 3) اختبار الضغط المطول (350ms+) على بطاقة وحش وبطاقة تعويذة دون استدعاء أو خصم مانا
  const manaBeforeHold = (await page.evaluate(() => window.__RTD3D__?.combat.mana)) ?? 0;
  const behemothCard = page.locator('.action-card[data-unit="behemoth"]');
  await triggerLongPress(behemothCard, page, 410);
  await expect(page.locator("#card-tooltip")).toBeVisible();
  await expect(page.locator("#tip-title-ar")).toHaveText("بهيموث الحصار");
  await expect(page.locator("#tip-title-en")).toHaveText("Siege Behemoth");
  await expect(page.locator("#tip-cost")).toContainText("82");
  await expect(page.locator("#tip-cap")).toContainText("0/3");
  await expect(page.locator("#tip-role")).toContainText("حصون");
  await expect(page.locator("#tip-stats")).toContainText("980");
  await expect(page.locator("#tip-stats")).toContainText("112");

  // التأكد القاطع من عدم استدعاء الوحش وعدم خصم نقطة مانا واحدة أثناء الضغط المطول
  const afterUnitHold = await page.evaluate(() => window.__RTD3D__?.combat);
  expect(afterUnitHold?.activeMonsters).toBe(0);
  expect(afterUnitHold?.mana).toBe(manaBeforeHold);

  mkdirSync(screenshotDir, { recursive: true });
  mkdirSync(reportDir, { recursive: true });

  if (!mobile) {
    const unitTooltipShot = await page.screenshot({ type: "png" });
    validatePng(unitTooltipShot, viewport.width, viewport.height);
    writeFileSync(join(screenshotDir, "stage-4-after-unit-tooltip-desktop.png"), unitTooltipShot);
  }

  // الضغط المطول على بطاقة تعويذة موجة الفساد (يحددها أيضاً كتعويذة نشطة للتوجيه اللمسي دون إلقائها)
  const novaCard = page.locator('.action-card[data-spell="necroticNova"]');
  await triggerLongPress(novaCard, page, 410);
  await expect(page.locator("#tip-title-ar")).toHaveText("موجة الفساد");
  await expect(page.locator("#tip-title-en")).toHaveText("Necrotic Nova");
  expect(await page.evaluate(() => window.__RTD3D__?.combat.spellsCast)).toBe(0);
  expect(await page.evaluate(() => window.__RTD3D__?.combat.mana)).toBe(manaBeforeHold);

  if (mobile) {
    const tooltipShot = await page.screenshot({ type: "png" });
    validatePng(tooltipShot, viewport.width, viewport.height);
    writeFileSync(join(screenshotDir, "stage-4-after-tooltip-mobile.png"), tooltipShot);
  }
  await page.locator("#tip-close").click();
  await expect(page.locator("#card-tooltip")).toBeHidden();

  // 8) اختبار توجيه التعاويذ باللمس المزدوج على أرض الميدان (Touch Double-Tap Ground Cast)
  const manaBeforeTouchCast = (await page.evaluate(() => window.__RTD3D__?.combat.mana)) ?? 0;
  await dispatchTouchDoubleTap(page.locator("#scene"), page, viewport.width * 0.55, viewport.height * 0.48);
  const afterTouchCast = await page.evaluate(() => window.__RTD3D__?.combat);
  expect(afterTouchCast?.spellsCast).toBe(1);
  expect(afterTouchCast?.mana).toBe(manaBeforeTouchCast - 54);

  // 4 & 5) اختبار عدادات سقف الوحدات (0/3 -> 3/3) وعدم جاهزية البطاقة وعدم خصم المانا عند الفشل
  await expect(behemothCard.locator(".cap-badge")).toHaveText("0/3");
  for (let count = 1; count <= 3; count++) {
    // شحن المانا وإنهاء التبريد بدون بوت
    await page.evaluate(() => {
      window.__RTD3D_STAGE4__?.advance(5.5);
    });
    await behemothCard.click();
    await expect(behemothCard.locator(".cap-badge")).toHaveText(`${count}/3`);
  }

  // تقدم إضافي لشحن المانا بالكامل وانتهاء زمن التبريد مع بقاء البهيموث عند السقف 3/3
  await page.evaluate(() => {
    window.__RTD3D_STAGE4__?.advance(4.0);
  });
  await expect(behemothCard.locator(".cap-badge")).toHaveText("3/3");
  await expect(behemothCard).toHaveClass(/is-capped/);
  await expect(behemothCard).not.toHaveClass(/is-ready/);
  await expect(behemothCard).toHaveAttribute("aria-disabled", "true");

  const manaAtCap = (await page.evaluate(() => window.__RTD3D__?.combat.mana)) ?? 0;
  expect(manaAtCap).toBeGreaterThanOrEqual(82);
  await behemothCard.click({ force: true });
  await page.keyboard.press("Digit5");
  const afterCappedClick = await page.evaluate(() => window.__RTD3D__?.combat);
  expect(afterCappedClick?.unitCounts.behemoth).toBe(3);
  expect(afterCappedClick?.mana).toBe(manaAtCap);

  // اختبار استدعاء بقية البطاقات المتاحة (imp, gargoyle, juggernaut, necromancer + التعاويذ)
  await page.locator('.action-card[data-unit="imp"]').click();
  await page.locator('.action-card[data-unit="gargoyle"]').click();
  await page.locator('.action-card[data-spell="darkHaste"]').click();
  expect(await page.evaluate(() => window.__RTD3D__?.combat.unitCounts.imp)).toBe(1);
  expect(await page.evaluate(() => window.__RTD3D__?.combat.unitCounts.gargoyle)).toBe(1);
  expect(await page.evaluate(() => window.__RTD3D__?.combat.spellsCast)).toBe(2);

  // 6) اختبار زر الكاميرا المخصص للهاتف والتنقل بين الزوايا الست جميعاً + اختصارات لوحة المفاتيح
  await page.locator("#camera-btn").click();
  await expect(page.locator("#camera-strip")).toBeVisible();
  const sixPresets = ["portal", "monsters", "towers", "paladins", "castle", "overview"] as const;
  for (const preset of sixPresets) {
    const chip = page.locator(`.cam-chip[data-focus="${preset}"]`);
    await chip.scrollIntoViewIfNeeded();
    await chip.click();
    expect(await page.evaluate(() => window.__RTD3D__?.focus)).toBe(preset);
    await expect(chip).toHaveClass(/is-selected/);
  }
  await page.keyboard.press("BracketRight");
  expect(await page.evaluate(() => window.__RTD3D__?.focus)).toBe("portal");
  await page.keyboard.press("BracketLeft");
  expect(await page.evaluate(() => window.__RTD3D__?.focus)).toBe("overview");
  if (mobile) {
    const camStripBuffer = await page.screenshot({ type: "png" });
    validatePng(camStripBuffer, viewport.width, viewport.height);
    writeFileSync(join(screenshotDir, "stage-4-after-camera-strip-mobile.png"), camStripBuffer);
  }
  await page.locator("#camera-btn").click();
  await expect(page.locator("#camera-strip")).toBeHidden();

  // 7) اختبار فصل صحة البوابة عن صحة القلعة والتنبيه البصري عند الانخفاض والاختراق
  await page.evaluate(() => {
    window.__RTD3D_STAGE4__?.selectMode(1);
    window.__RTD3D_STAGE4__?.setBot(true);
    window.__RTD3D_STAGE4__?.render();
  });

  // التقدم تدريجياً داخل evaluate واحد سريع لرصد لحظة كسر البوابة (gateHp === 0) بينما القلعة صامدة (keepHp > 0)
  const breachObservation = await page.evaluate(() => {
    let sawIndependentGateBreach = false;
    let sawCriticalAlert = false;
    const gatePill = document.getElementById("pill-gate");
    const citadelPill = document.getElementById("pill-citadel");
    for (let step = 0; step < 160; step++) {
      window.__RTD3D_STAGE4__?.advance(0.2);
      if (gatePill?.classList.contains("is-critical") || citadelPill?.classList.contains("is-critical")) {
        sawCriticalAlert = true;
      }
      const c = window.__RTD3D__?.combat;
      if (c && c.gateHp <= 0 && c.keepHp > 0) {
        sawIndependentGateBreach = true;
        break;
      }
    }
    return { sawIndependentGateBreach, sawCriticalAlert };
  });
  expect(breachObservation.sawIndependentGateBreach).toBe(true);
  await expect(page.locator("#hud-gate-val")).toHaveText("0%");
  await expect(page.locator("#pill-gate")).toHaveClass(/is-breached/);
  expect(await page.locator("#hud-citadel-val").textContent()).not.toBe("0%");

  await page.evaluate(() => {
    window.__RTD3D_STAGE4__?.render();
  });

  const hudShotName = mobile ? "stage-4-mobile-portrait-hud.png" : "stage-4-desktop-hud.png";
  const hudShotBuffer = await page.screenshot({ type: "png" });
  const hudShotStats = validatePng(hudShotBuffer, viewport.width, viewport.height);
  writeFileSync(join(screenshotDir, hudShotName), hudShotBuffer);

  // متابعة الحصار داخل evaluate واحد لرصد التنبيه الأحمر الحرج للقلعة (1%..35%) ثم النصر الكامل وحفظ التقدم
  const sawCriticalAlert = await page.evaluate((alreadySaw) => {
    let saw = alreadySaw;
    const gatePill = document.getElementById("pill-gate");
    const citadelPill = document.getElementById("pill-citadel");
    for (let step = 0; step < 160; step++) {
      window.__RTD3D_STAGE4__?.advance(0.15);
      if (gatePill?.classList.contains("is-critical") || citadelPill?.classList.contains("is-critical")) {
        saw = true;
      }
      if (window.__RTD3D__?.combat.outcome === "victory") {
        break;
      }
    }
    return saw;
  }, breachObservation.sawCriticalAlert);
  expect(sawCriticalAlert).toBe(true);

  const victoryCombat = await page.evaluate(() => window.__RTD3D__?.combat);
  expect(victoryCombat?.outcome).toBe("victory");
  expect(victoryCombat?.stars).toBe(3);

  const saveAfterWin = await page.evaluate(() => window.__RTD3D_STAGE4__?.getSave());
  expect(saveAfterWin?.levelStars["1"]).toBe(3);
  expect(saveAfterWin?.darkEssence).toBeGreaterThan(180);
  expect(saveAfterWin?.achievements).toContain("first_breach");

  // فتح نافذة القيادة وشراء ترقية دائمة والتحقق من ثباتها
  await page.locator("#menu-btn").click();
  await expect(page.locator("#command-modal")).toBeVisible();
  await expect(page.locator("#campaign-grid .level-card")).toHaveCount(10);

  if (mobile) {
    const campaignModalBuffer = await page.screenshot({ type: "png" });
    validatePng(campaignModalBuffer, viewport.width, viewport.height);
    writeFileSync(join(screenshotDir, "stage-4-campaign-modal.png"), campaignModalBuffer);
  }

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

  // 11) فحص الوضع الأفقي والعمودي وتبديل اللغة
  await page.locator('.tab-btn[data-tab="settings"]').click();
  await page.locator("#lang-en").click();
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");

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

    await page.setViewportSize({ width: 412, height: 915 });
    await page.locator("#menu-btn").click();
    await page.locator('.tab-btn[data-tab="settings"]').click();
  }

  await page.locator("#lang-ar").click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");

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
      cameraPresetsVerified: 6,
      separateGateAndCitadelHp: true,
      minTouchTargetPx: 44
    },
    persistenceSample: {
      level1Stars: saveAfterUpgrade?.levelStars["1"],
      darkEssenceAfterUpgrade: saveAfterUpgrade?.darkEssence,
      powerUpgradeTier: saveAfterUpgrade?.upgrades.power,
      unlockedAchievements: saveAfterUpgrade?.achievements
    },
    image: { bytes: hudShotBuffer.length, ...hudShotStats },
    consoleErrors: observed.errors,
    note: "SwiftShader/CI software rendering is not real-device performance evidence."
  };
  const metricsName = mobile ? "stage-4-metrics-mobile.json" : "stage-4-metrics.json";
  writeFileSync(join(reportDir, metricsName), `${JSON.stringify(metrics, null, 2)}\n`);
});

test("stage 4 onboarding tutorial, developer KeyN guard, quality confirmation warning, and save persistence across reload", async ({
  page
}, testInfo) => {
  const observed = observe(page);
  const mobile = testInfo.project.name.includes("mobile");

  // 6) فتح اللعبة لأول مرة بدون skipIntro: ظهور التعليم الأولي تلقائياً وقابلية التخطي والإعادة من الإعدادات
  await page.goto("/?quality=low&bot=0", { waitUntil: "domcontentloaded" });
  await waitForReady(page);
  await page.keyboard.press("KeyP");
  await expect.poll(() => page.evaluate(() => window.__RTD3D__?.paused)).toBe(true);

  await expect(page.locator("#loading")).toBeHidden();
  await expect(page.locator("#tutorial-modal")).toBeVisible();
  await expect(page.locator(".tutorial-card")).toHaveCount(4);

  if (!mobile) {
    mkdirSync(screenshotDir, { recursive: true });
    const tutorialBuffer = await page.screenshot({ type: "png" });
    const viewport = page.viewportSize() ?? { width: 1440, height: 900 };
    validatePng(tutorialBuffer, viewport.width, viewport.height);
    writeFileSync(join(screenshotDir, "stage-4-after-tutorial.png"), tutorialBuffer);
  }

  await page.locator("#tutorial-skip").click();
  await expect(page.locator("#tutorial-modal")).toBeHidden();
  expect(await page.evaluate(() => window.localStorage.getItem("rtd3d.tutorialSeen"))).toBe("1");

  // إعادة عرض التعليمات من تبويب الإعدادات
  await page.locator("#menu-btn").click();
  await page.locator('.tab-btn[data-tab="settings"]').click();
  await page.locator("#tutorial-replay-btn").click();
  await expect(page.locator("#tutorial-modal")).toBeVisible();
  await page.locator("#tutorial-skip").click();
  await expect(page.locator("#tutorial-modal")).toBeHidden();

  // الفوز بالمرحلة 1 لشحن جوهر الظلام ثم شراء ترقية دائمة للتحقق من ثبات الحفظ بعد إعادة التحميل وتغيير الجودة
  await page.evaluate(() => {
    window.__RTD3D_STAGE4__?.setBot(true);
    window.__RTD3D_STAGE4__?.advance(26);
  });
  expect(await page.evaluate(() => window.__RTD3D__?.combat.outcome)).toBe("victory");
  await page.locator("#result-levels").click();
  await expect(page.locator("#command-modal")).toBeVisible();
  await page.locator('.tab-btn[data-tab="upgrades"]').click();
  await page.locator('button[data-upgrade="mana"]').click();
  expect((await page.evaluate(() => window.__RTD3D_STAGE4__?.getSave()))?.upgrades.mana).toBe(1);

  // 10) تغيير جودة الرسوم: لا يعيد التحميل فوراً، بل يعرض تنبيه تأكيد واضح مع خيار الإلغاء أو التأكيد
  await page.locator('.tab-btn[data-tab="settings"]').click();
  await expect(page.locator("#quality-confirm-box")).toBeHidden();
  await page.locator('#quality-group .seg-btn[data-quality="medium"]').click();
  await expect(page.locator("#quality-confirm-box")).toBeVisible();

  // إلغاء التغيير يحافظ على الجلسة دون إعادة تحميل
  await page.locator("#quality-confirm-cancel").click();
  await expect(page.locator("#quality-confirm-box")).toBeHidden();
  expect(await page.evaluate(() => window.__RTD3D__?.quality)).toBe("low");

  // تأكيد التغيير يعيد تحميل المشهد بالجودة الجديدة مع ثبات تقدم اللاعب وعدم ظهور التعليم الأولي مجدداً
  await page.locator('#quality-group .seg-btn[data-quality="medium"]').click();
  await expect(page.locator("#quality-confirm-box")).toBeVisible();
  await Promise.all([page.waitForEvent("domcontentloaded"), page.locator("#quality-confirm-apply").click()]);
  await waitForReady(page);
  await page.keyboard.press("KeyP");
  await expect(page.locator("#tutorial-modal")).toBeHidden();
  expect(await page.evaluate(() => window.__RTD3D__?.quality)).toBe("medium");
  const persistedSave = await page.evaluate(() => window.__RTD3D_STAGE4__?.getSave());
  expect(persistedSave?.upgrades.mana).toBe(1);
  expect(persistedSave?.levelStars["1"]).toBe(3);

  // 9) التحقق من عمل اختصار المطور KeyN حصرياً عند تفعيل وضع المطور (?debug=1)
  await page.goto("/?quality=low&skipIntro=1&bot=0&debug=1", { waitUntil: "domcontentloaded" });
  await waitForReady(page);
  await page.keyboard.press("KeyP");
  await expect(page.locator(".debug-panel")).toBeVisible();
  expect(await page.evaluate(() => window.__RTD3D__?.combat.mode)).toBe(1);
  await page.keyboard.press("KeyN");
  expect(await page.evaluate(() => window.__RTD3D__?.combat.mode)).toBe(2);

  expect(observed.errors).toEqual([]);
});
