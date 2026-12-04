import "./styles/main.css";
import type { CameraMode } from "./camera/CameraRig";
import { SPELL_IDS, type BossId, type GameModeId, type SpellId } from "./config/balance";
import { resolveQuality, type QualityChoice, type QualityLevel } from "./config/scene";
import { Engine, type EngineSnapshot } from "./engine/Engine";
import { MONSTER_ARCHETYPES, type FocusPreset, type MonsterArchetype } from "./entities/poseMath";
import {
  applyTranslations,
  readStoredLocale,
  storeLocale,
  translate,
  type Locale,
  type TranslationKey
} from "./i18n/translations";
import {
  buildStage3Search,
  cycleFocusPreset,
  cycleGameMode,
  parseGameModeParam,
  parseStage3Query
} from "./ui/showcaseUrl";
import { applyTokens } from "./ui/tokens";

const VERSION = "3.0.0-stage3";
const QUALITY_KEY = "rtd3d.quality";
const root = document.documentElement;
const loading = document.querySelector<HTMLElement>("#loading");
const loadingDetail = document.querySelector<HTMLElement>("#loading-detail");
const loadingProgress = document.querySelector<HTMLElement>("#loading-progress");
const errorPanel = document.querySelector<HTMLElement>("#error");
const qualitySelect = document.querySelector<HTMLSelectElement>("#quality");
const botButton = document.querySelector<HTMLButtonElement>("#bot-toggle");
const languageButton = document.querySelector<HTMLButtonElement>("#language");
const retryButton = document.querySelector<HTMLButtonElement>("#retry");
const modeSelect = document.querySelector<HTMLSelectElement>("#mode-select");
const unitSelect = document.querySelector<HTMLSelectElement>("#unit-select");
const summonButton = document.querySelector<HTMLButtonElement>("#summon-btn");
const spellSelect = document.querySelector<HTMLSelectElement>("#spell-select");
const castButton = document.querySelector<HTMLButtonElement>("#cast-btn");
const sceneEyebrow = document.querySelector<HTMLElement>("#scene-eyebrow");
const sceneHeading = document.querySelector<HTMLElement>("#scene-heading");
const hudManaVal = document.querySelector<HTMLElement>("#hud-mana-val");
const hudManaBar = document.querySelector<HTMLElement>("#hud-mana-bar");
const hudTimerLabel = document.querySelector<HTMLElement>("#hud-timer-label");
const hudTimerVal = document.querySelector<HTMLElement>("#hud-timer-val");
const hudTimerBar = document.querySelector<HTMLElement>("#hud-timer-bar");
const hudGateVal = document.querySelector<HTMLElement>("#hud-gate-val");
const hudGateBar = document.querySelector<HTMLElement>("#hud-gate-bar");
const hudKeepVal = document.querySelector<HTMLElement>("#hud-keep-val");
const hudKeepBar = document.querySelector<HTMLElement>("#hud-keep-bar");
const bossBanner = document.querySelector<HTMLElement>("#boss-banner");
const bossName = document.querySelector<HTMLElement>("#boss-name");
const bossHpVal = document.querySelector<HTMLElement>("#boss-hp-val");
const bossHpBar = document.querySelector<HTMLElement>("#boss-hp-bar");
const sceneElement = document.querySelector<HTMLElement>("#scene");
const stageChip = document.querySelector<HTMLElement>(".stage-chip");

let locale: Locale = readStoredLocale(safeStorage());
let currentMode: GameModeId = 1;
let currentFocus: FocusPreset = "overview";
let currentBot = true;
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

function syncStage3Url(): void {
  try {
    const nextSearch = buildStage3Search(window.location.search, {
      mode: currentMode,
      focus: currentFocus,
      bot: currentBot
    });
    const nextUrl = `${window.location.pathname}${nextSearch}${window.location.hash}`;
    window.history.replaceState(null, "", nextUrl);
  } catch {
    // تجاهل بيئات العرض المقيدة التي لا تسمح بتعديل سجل التصفح.
  }
}

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = String(Math.floor(safe / 60)).padStart(2, "0");
  const secs = String(safe % 60).padStart(2, "0");
  return `${mins}:${secs}`;
}

function modeTranslationKey(mode: GameModeId): TranslationKey {
  return `mode.${String(mode)}` as TranslationKey;
}

function bossTranslationKey(bossId: BossId): TranslationKey {
  return `boss.${bossId}`;
}

function updateBotButton(): void {
  if (!botButton) return;
  botButton.classList.toggle("is-active", currentBot);
  botButton.textContent = translate(locale, currentBot ? "bot.on" : "bot.off");
}

function updateHud(snapshot: EngineSnapshot): void {
  const c = snapshot.combat;
  document.body.dataset.mode = String(c.mode);
  document.body.dataset.outcome = c.outcome;

  if (hudManaVal) hudManaVal.textContent = `${c.mana} / ${c.maxMana}`;
  if (hudManaBar) hudManaBar.style.width = `${Math.min(100, Math.round((c.mana / c.maxMana) * 100))}%`;

  if (c.mode === "endless") {
    if (hudTimerLabel) hudTimerLabel.textContent = translate(locale, "hud.wave");
    if (hudTimerVal) hudTimerVal.textContent = `#${c.endlessWave} · ${c.score.toLocaleString("en-US")}`;
    if (hudTimerBar) hudTimerBar.style.width = "100%";
  } else {
    if (hudTimerLabel) hudTimerLabel.textContent = translate(locale, "hud.timer");
    if (hudTimerVal) hudTimerVal.textContent = formatClock(c.remainingSeconds);
    const ratio = c.timeLimitSeconds > 0 ? (c.remainingSeconds / c.timeLimitSeconds) * 100 : 0;
    if (hudTimerBar) hudTimerBar.style.width = `${Math.max(0, Math.min(100, Math.round(ratio)))}%`;
  }

  const gateRatio = c.gateMaxHp > 0 ? Math.round((c.gateHp / c.gateMaxHp) * 100) : 0;
  if (hudGateVal) hudGateVal.textContent = `${c.gateHp}`;
  if (hudGateBar) hudGateBar.style.width = `${Math.max(0, Math.min(100, gateRatio))}%`;

  const keepRatio = c.keepMaxHp > 0 ? Math.round((c.keepHp / c.keepMaxHp) * 100) : 0;
  if (hudKeepVal) hudKeepVal.textContent = `${c.keepHp}`;
  if (hudKeepBar) hudKeepBar.style.width = `${Math.max(0, Math.min(100, keepRatio))}%`;

  if (bossBanner) {
    if (c.activeBossId && c.bossMaxHp > 0) {
      bossBanner.hidden = false;
      if (bossName) bossName.textContent = `★ ${translate(locale, bossTranslationKey(c.activeBossId))}`;
      if (bossHpVal) bossHpVal.textContent = `${c.bossHp} / ${c.bossMaxHp}`;
      if (bossHpBar) {
        bossHpBar.style.width = `${Math.max(0, Math.min(100, Math.round((c.bossHp / c.bossMaxHp) * 100)))}%`;
      }
    } else {
      bossBanner.hidden = true;
    }
  }

  if (sceneEyebrow) {
    delete sceneEyebrow.dataset.i18n;
    sceneEyebrow.textContent = translate(locale, modeTranslationKey(c.mode));
  }

  if (sceneHeading) {
    delete sceneHeading.dataset.i18n;
    if (c.outcome === "victory") {
      const starsText = "★".repeat(c.stars) + "☆".repeat(3 - c.stars);
      sceneHeading.textContent = `${starsText} ${translate(locale, "outcome.victory")}`;
    } else if (c.outcome === "defeat") {
      sceneHeading.textContent = translate(locale, "outcome.defeat");
    } else {
      sceneHeading.textContent = translate(locale, "scene.name");
    }
  }

  if (summonButton) {
    delete summonButton.dataset.i18n;
    summonButton.textContent = translate(locale, c.outcome === "playing" ? "action.summon" : "action.replay");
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
  if (modeSelect) modeSelect.value = String(currentMode);
  updateBotButton();
  if (window.__RTD3D__) {
    updateHud(window.__RTD3D__);
    updateDebug(window.__RTD3D__);
  }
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
  const c = snapshot.combat;
  const lines = [
    `${translate(locale, "debug.title")} · ${snapshot.quality}`,
    `FPS ${snapshot.fps} · ${snapshot.frameMs.toFixed(1)} ms`,
    `Draw calls ${snapshot.drawCalls} · Tris ${snapshot.triangles.toLocaleString("en-US")}`,
    `Textures ${snapshot.textureCount} · Shadow ${snapshot.shadowMapSize}`,
    `Mode ${String(c.mode)} · ${c.outcome} · Stars ${c.stars}`,
    `Units M:${c.activeMonsters} D:${c.activeDefenders} T:${c.activeTowers}`,
    `Mana ${c.mana} · Gate ${c.gateHp} · Keep ${c.keepHp}`,
    `Camera ${snapshot.cameraMode}${snapshot.paused ? " · paused" : ""}`
  ];
  debugPanel.textContent = lines.join("\n");
}

function updateCameraState(mode: CameraMode): void {
  document.body.dataset.camera = mode;
  if (!stageChip) return;
  const key: TranslationKey = mode === "cinematic" ? "status.cinematic" : "status.orbit";
  stageChip.textContent = translate(locale, key);
}

function selectFocus(focus: FocusPreset): void {
  currentFocus = focus;
  document.body.dataset.focus = focus;
  syncStage3Url();
  engine?.setFocus(focus);
  if (window.__RTD3D__) updateDebug(window.__RTD3D__);
}

function selectMode(mode: GameModeId): void {
  currentMode = mode;
  if (modeSelect) modeSelect.value = String(mode);
  syncStage3Url();
  engine?.selectMode(mode);
  if (window.__RTD3D__) updateDebug(window.__RTD3D__);
}

function setBot(enabled: boolean): void {
  currentBot = enabled;
  updateBotButton();
  syncStage3Url();
  engine?.setBotEnabled(enabled);
  if (window.__RTD3D__) updateDebug(window.__RTD3D__);
}

function toggleFullscreen(): void {
  if (document.fullscreenElement) {
    void document.exitFullscreen();
  } else {
    void document.documentElement.requestFullscreen().catch(() => undefined);
  }
}

function isMonsterArchetypeValue(value: string): value is MonsterArchetype {
  return (MONSTER_ARCHETYPES as readonly string[]).includes(value);
}

function isSpellIdValue(value: string): value is SpellId {
  return (SPELL_IDS as readonly string[]).includes(value);
}

async function bootstrap(): Promise<void> {
  if (!sceneElement || !qualitySelect) throw new Error("عناصر واجهة المرحلة الثالثة غير مكتملة");
  applyTokens();
  const choice = readQualityChoice();
  const initialQuery = parseStage3Query(window.location.search);
  currentMode = initialQuery.mode;
  currentFocus = initialQuery.focus;
  currentBot = initialQuery.bot;

  qualitySelect.value = choice;
  if (modeSelect) modeSelect.value = String(currentMode);
  document.body.dataset.focus = currentFocus;
  updateLocale(locale);

  const quality: QualityLevel = resolveQuality(choice, {
    hardwareConcurrency: navigator.hardwareConcurrency,
    deviceMemory: (navigator as Navigator & { deviceMemory?: number }).deviceMemory
  });
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches || initialQuery.skipIntro;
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
    initialMode: currentMode,
    initialFocus: currentFocus,
    initialBotEnabled: currentBot,
    onProgress: updateLoading,
    onReady: (snapshot) => {
      window.__RTD3D__ = snapshot;
      document.body.dataset.ready = "true";
      document.body.dataset.quality = quality;
      hideLoading();
      updateHud(snapshot);
      updateDebug(snapshot);
    },
    onCameraMode: updateCameraState,
    onStats: updateDebug,
    onHudTick: updateHud,
    onContextLost: showError
  });
  window.__RTD3D__ = engine.snapshot;
  window.__RTD3D_CAPTURE__ = () => engine?.captureFrame() ?? "";
  window.__RTD3D_STAGE3__ = {
    advance: (seconds: number) => engine?.advanceSimulation(seconds),
    selectMode: (mode: GameModeId) => selectMode(mode),
    setBot: (enabled: boolean) => setBot(enabled),
    summon: (archetype: MonsterArchetype) => engine?.summonMonster(archetype) ?? false,
    cast: (spellId: SpellId, worldX?: number, worldZ?: number) => engine?.castSpell(spellId, worldX, worldZ) ?? false
  };
  await engine.finishStartup();
  engine.start();
}

qualitySelect?.addEventListener("change", () => {
  const choice = qualitySelect.value as QualityChoice;
  persistQuality(choice);
  window.location.reload();
});

modeSelect?.addEventListener("change", () => {
  selectMode(parseGameModeParam(modeSelect.value));
});

botButton?.addEventListener("click", () => {
  setBot(!currentBot);
});

summonButton?.addEventListener("click", () => {
  if (!engine) return;
  if (engine.snapshot.combat.outcome !== "playing") {
    engine.restartMode();
    return;
  }
  const archetype = unitSelect && isMonsterArchetypeValue(unitSelect.value) ? unitSelect.value : "imp";
  engine.summonMonster(archetype);
});

castButton?.addEventListener("click", () => {
  if (!engine) return;
  const spellId = spellSelect && isSpellIdValue(spellSelect.value) ? spellSelect.value : "abyssalMeteor";
  engine.castSpell(spellId);
});

sceneElement?.addEventListener("dblclick", (event) => {
  if (!engine) return;
  const spellId = spellSelect && isSpellIdValue(spellSelect.value) ? spellSelect.value : "abyssalMeteor";
  engine.castSpellAtClientPoint(spellId, event.clientX, event.clientY);
});

languageButton?.addEventListener("click", () => {
  const next: Locale = locale === "ar" ? "en" : "ar";
  storeLocale(safeStorage(), next);
  updateLocale(next);
});

retryButton?.addEventListener("click", () => window.location.reload());

window.addEventListener("keydown", (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const target = event.target as HTMLElement | null;
  if (target?.matches("input, textarea, select")) return;

  const summonOrder: readonly MonsterArchetype[] = ["imp", "gargoyle", "juggernaut", "necromancer", "behemoth"];
  if (event.code.startsWith("Digit")) {
    const index = Number(event.code.slice(5)) - 1;
    const archetype = summonOrder[index];
    if (archetype && engine) {
      event.preventDefault();
      if (unitSelect) unitSelect.value = archetype;
      engine.summonMonster(archetype);
    }
    return;
  }

  if (event.code === "KeyQ" && engine) {
    event.preventDefault();
    if (spellSelect) spellSelect.value = "abyssalMeteor";
    engine.castSpell("abyssalMeteor");
  } else if (event.code === "KeyW" && engine) {
    event.preventDefault();
    if (spellSelect) spellSelect.value = "darkHaste";
    engine.castSpell("darkHaste");
  } else if (event.code === "KeyE" && engine) {
    event.preventDefault();
    if (spellSelect) spellSelect.value = "necroticNova";
    engine.castSpell("necroticNova");
  } else if (event.code === "BracketRight") {
    event.preventDefault();
    selectFocus(cycleFocusPreset(currentFocus, 1));
  } else if (event.code === "BracketLeft") {
    event.preventDefault();
    selectFocus(cycleFocusPreset(currentFocus, -1));
  } else if (event.code === "Space" && engine) {
    event.preventDefault();
    currentFocus = "overview";
    document.body.dataset.focus = "overview";
    syncStage3Url();
    engine.replayCamera();
  } else if (event.code === "KeyB") {
    event.preventDefault();
    setBot(!currentBot);
  } else if (event.code === "KeyN") {
    event.preventDefault();
    selectMode(cycleGameMode(currentMode, 1));
  } else if (event.code === "KeyR" && engine) {
    event.preventDefault();
    engine.restartMode();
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
