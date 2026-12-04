import "./styles/main.css";
import type { CameraMode } from "./camera/CameraRig";
import { resolveQuality, type QualityChoice, type QualityLevel } from "./config/scene";
import { Engine, type EngineSnapshot } from "./engine/Engine";
import {
  FOCUS_PRESETS,
  isAnimSelection,
  isDamageSelection,
  isFocusPreset,
  type AnimSelection,
  type DamageSelection,
  type FocusPreset
} from "./entities/poseMath";
import {
  applyTranslations,
  readStoredLocale,
  storeLocale,
  translate,
  type Locale,
  type TranslationKey
} from "./i18n/translations";
import {
  buildShowcaseSearch,
  cycleAnimSelection,
  cycleDamageSelection,
  cycleFocusPreset,
  parseShowcaseQuery
} from "./ui/showcaseUrl";
import { applyTokens } from "./ui/tokens";

const VERSION = "2.0.0-stage2";
const QUALITY_KEY = "rtd3d.quality";
const root = document.documentElement;
const loading = document.querySelector<HTMLElement>("#loading");
const loadingDetail = document.querySelector<HTMLElement>("#loading-detail");
const loadingProgress = document.querySelector<HTMLElement>("#loading-progress");
const errorPanel = document.querySelector<HTMLElement>("#error");
const qualitySelect = document.querySelector<HTMLSelectElement>("#quality");
const languageButton = document.querySelector<HTMLButtonElement>("#language");
const replayButton = document.querySelector<HTMLButtonElement>("#replay");
const retryButton = document.querySelector<HTMLButtonElement>("#retry");
const focusSelect = document.querySelector<HTMLSelectElement>("#focus-select");
const animSelect = document.querySelector<HTMLSelectElement>("#anim-select");
const damageSelect = document.querySelector<HTMLSelectElement>("#damage-select");
const sceneHeading = document.querySelector<HTMLElement>("#scene-heading");
const sceneBody = document.querySelector<HTMLElement>("#scene-body");
const sceneElement = document.querySelector<HTMLElement>("#scene");
const stageChip = document.querySelector<HTMLElement>(".stage-chip");

let locale: Locale = readStoredLocale(safeStorage());
let currentFocus: FocusPreset = "overview";
let currentAnim: AnimSelection = "march";
let currentDamage: DamageSelection = "intact";
let engine: Engine | null = null;
let debugPanel: HTMLDivElement | null = null;

function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function readQualityChoice(): QualityChoice {
  const url = new URL(window.location.href);
  const query = url.searchParams.get("quality");
  if (query === "low" || query === "medium" || query === "high" || query === "auto") return query;
  try {
    const stored = safeStorage()?.getItem(QUALITY_KEY);
    if (stored === "low" || stored === "medium" || stored === "high" || stored === "auto") return stored;
  } catch {
    return "auto";
  }
  return "auto";
}

function persistQuality(choice: QualityChoice): void {
  try {
    safeStorage()?.setItem(QUALITY_KEY, choice);
  } catch {
    // يبقى الاختيار للجلسة الحالية فقط.
  }
}

function syncShowcaseUrl(): void {
  try {
    const nextSearch = buildShowcaseSearch(window.location.search, {
      focus: currentFocus,
      anim: currentAnim,
      damage: currentDamage
    });
    const nextUrl = `${window.location.pathname}${nextSearch}${window.location.hash}`;
    window.history.replaceState(null, "", nextUrl);
  } catch {
    // تجاهل بيئات العرض المقيدة التي لا تسمح بتعديل سجل التصفح.
  }
}

function updateFocusCard(focus: FocusPreset): void {
  const titleKey: Record<FocusPreset, TranslationKey> = {
    overview: "focus.overview.title",
    portal: "focus.portal.title",
    monsters: "focus.monsters.title",
    towers: "focus.towers.title",
    paladins: "focus.paladins.title",
    castle: "focus.castle.title"
  };
  const bodyKey: Record<FocusPreset, TranslationKey> = {
    overview: "focus.overview.body",
    portal: "focus.portal.body",
    monsters: "focus.monsters.body",
    towers: "focus.towers.body",
    paladins: "focus.paladins.body",
    castle: "focus.castle.body"
  };
  if (sceneHeading) {
    delete sceneHeading.dataset.i18n;
    sceneHeading.textContent = translate(locale, titleKey[focus]);
  }
  if (sceneBody) {
    delete sceneBody.dataset.i18n;
    sceneBody.textContent = translate(locale, bodyKey[focus]);
  }
}

function updateLocale(next: Locale): void {
  locale = next;
  root.lang = next;
  root.dir = next === "ar" ? "rtl" : "ltr";
  document.title = translate(next, "app.title");
  applyTranslations(document, next);
  if (languageButton) languageButton.textContent = translate(next, "language.code");
  if (qualitySelect) qualitySelect.value = readQualityChoice();
  updateFocusCard(currentFocus);
}

function updateLoading(completed: number, total: number, materialId: string): void {
  const percentage = Math.max(4, Math.round((completed / total) * 100));
  if (loadingProgress) loadingProgress.style.width = `${percentage}%`;
  if (loadingDetail) {
    loadingDetail.textContent = `${translate(locale, "loading.progress", { current: completed, total })} · ${materialId}`;
  }
}

function showError(): void {
  if (loading) loading.hidden = true;
  if (errorPanel) errorPanel.hidden = false;
  document.body.dataset.ready = "false";
}

function hideLoading(): void {
  if (!loading) return;
  loading.classList.add("is-complete");
  window.setTimeout(() => {
    loading.hidden = true;
  }, 420);
}

function updateDebug(snapshot: EngineSnapshot): void {
  if (!debugPanel) return;
  const lines = [
    `${translate(locale, "debug.title")} · ${snapshot.quality}`,
    `FPS ${snapshot.fps} · ${snapshot.frameMs.toFixed(1)} ms`,
    `Draw calls ${snapshot.drawCalls} · Tris ${snapshot.triangles.toLocaleString("en-US")}`,
    `Textures ${snapshot.textureCount} · Shadow ${snapshot.shadowMapSize}`,
    `Focus ${snapshot.focus} · Anim ${snapshot.activeAnimState}`,
    `Damage ${snapshot.activeDamageState} · Portal ${snapshot.portalState}`,
    `Camera ${snapshot.cameraMode}${snapshot.paused ? " · paused" : ""}`
  ];
  debugPanel.textContent = lines.join("\n");
}

function updateCameraState(mode: CameraMode): void {
  document.body.dataset.camera = mode;
  if (!stageChip) return;
  const key: TranslationKey =
    mode === "cinematic" ? "status.cinematic" : mode === "reduced-motion" ? "status.orbit" : "status.orbit";
  stageChip.textContent = translate(locale, key);
}

function selectFocus(focus: FocusPreset): void {
  currentFocus = focus;
  if (focusSelect) focusSelect.value = focus;
  document.body.dataset.focus = focus;
  updateFocusCard(focus);
  syncShowcaseUrl();
  engine?.setFocus(focus);
  if (window.__RTD3D__) updateDebug(window.__RTD3D__);
}

function selectAnim(anim: AnimSelection): void {
  currentAnim = anim;
  if (animSelect) animSelect.value = anim;
  syncShowcaseUrl();
  engine?.setAnimSelection(anim);
  if (window.__RTD3D__) updateDebug(window.__RTD3D__);
}

function selectDamage(damage: DamageSelection): void {
  currentDamage = damage;
  if (damageSelect) damageSelect.value = damage;
  syncShowcaseUrl();
  engine?.setDamageSelection(damage);
  if (window.__RTD3D__) updateDebug(window.__RTD3D__);
}

function toggleFullscreen(): void {
  if (document.fullscreenElement) {
    void document.exitFullscreen();
  } else {
    void document.documentElement.requestFullscreen().catch(() => undefined);
  }
}

async function bootstrap(): Promise<void> {
  if (!sceneElement || !qualitySelect) throw new Error("عناصر واجهة المرحلة الثانية غير مكتملة");
  applyTokens();
  const choice = readQualityChoice();
  const initialQuery = parseShowcaseQuery(window.location.search);
  currentFocus = initialQuery.focus;
  currentAnim = initialQuery.anim;
  currentDamage = initialQuery.damage;

  qualitySelect.value = choice;
  if (focusSelect) focusSelect.value = currentFocus;
  if (animSelect) animSelect.value = currentAnim;
  if (damageSelect) damageSelect.value = currentDamage;
  document.body.dataset.focus = currentFocus;
  updateLocale(locale);

  const quality: QualityLevel = resolveQuality(choice, {
    hardwareConcurrency: navigator.hardwareConcurrency,
    deviceMemory: (navigator as Navigator & { deviceMemory?: number }).deviceMemory
  });
  const reducedMotion =
    window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
    new URL(window.location.href).searchParams.get("skipIntro") === "1";
  const debug = new URL(window.location.href).searchParams.get("debug") === "1";

  if (debug) {
    debugPanel = document.createElement("div");
    debugPanel.className = "debug-panel";
    debugPanel.setAttribute("aria-hidden", "true");
    document.body.append(debugPanel);
  }

  engine = await Engine.create({
    container: sceneElement,
    quality,
    version: VERSION,
    reducedMotion,
    initialFocus: currentFocus,
    initialAnim: currentAnim,
    initialDamage: currentDamage,
    onProgress: updateLoading,
    onReady: (snapshot) => {
      window.__RTD3D__ = snapshot;
      document.body.dataset.ready = "true";
      document.body.dataset.quality = quality;
      hideLoading();
      updateDebug(snapshot);
    },
    onCameraMode: updateCameraState,
    onStats: updateDebug,
    onContextLost: showError
  });
  window.__RTD3D__ = engine.snapshot;
  window.__RTD3D_CAPTURE__ = () => engine?.captureFrame() ?? "";
  await engine.finishStartup();
  engine.start();
}

qualitySelect?.addEventListener("change", () => {
  const choice = qualitySelect.value as QualityChoice;
  persistQuality(choice);
  window.location.reload();
});

focusSelect?.addEventListener("change", () => {
  if (isFocusPreset(focusSelect.value)) {
    selectFocus(focusSelect.value);
  }
});

animSelect?.addEventListener("change", () => {
  if (isAnimSelection(animSelect.value)) {
    selectAnim(animSelect.value);
  }
});

damageSelect?.addEventListener("change", () => {
  if (isDamageSelection(damageSelect.value)) {
    selectDamage(damageSelect.value);
  }
});

languageButton?.addEventListener("click", () => {
  const next: Locale = locale === "ar" ? "en" : "ar";
  storeLocale(safeStorage(), next);
  updateLocale(next);
  if (window.__RTD3D__) updateDebug(window.__RTD3D__);
});

replayButton?.addEventListener("click", () => {
  currentFocus = "overview";
  if (focusSelect) focusSelect.value = "overview";
  document.body.dataset.focus = "overview";
  updateFocusCard("overview");
  syncShowcaseUrl();
  engine?.replayCamera();
});

retryButton?.addEventListener("click", () => window.location.reload());

window.addEventListener("keydown", (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const target = event.target as HTMLElement | null;
  if (target?.matches("input, textarea, select")) return;

  if (event.code.startsWith("Digit")) {
    const index = Number(event.code.slice(5)) - 1;
    const preset = FOCUS_PRESETS[index];
    if (preset) {
      event.preventDefault();
      selectFocus(preset);
    }
    return;
  }

  if (event.code === "BracketRight") {
    event.preventDefault();
    selectFocus(cycleFocusPreset(currentFocus, 1));
  } else if (event.code === "BracketLeft") {
    event.preventDefault();
    selectFocus(cycleFocusPreset(currentFocus, -1));
  } else if (event.code === "KeyM") {
    event.preventDefault();
    selectAnim(cycleAnimSelection(currentAnim));
  } else if (event.code === "KeyB") {
    event.preventDefault();
    selectDamage(cycleDamageSelection(currentDamage));
  } else if (event.code === "KeyF") {
    event.preventDefault();
    toggleFullscreen();
  } else if (event.code === "KeyP" && engine) {
    event.preventDefault();
    const paused = engine.togglePause();
    document.body.dataset.paused = String(paused);
    if (stageChip) {
      stageChip.textContent = paused ? translate(locale, "status.paused") : translate(locale, "status.orbit");
    }
  }
});

window.addEventListener("pagehide", () => {
  engine?.destroy();
  engine = null;
});

bootstrap().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  const snapshot = window.__RTD3D__;
  if (snapshot) snapshot.errors.push(message);
  showError();
});
