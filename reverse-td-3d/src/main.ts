import "./styles/main.css";
import { AdService } from "./ads/AdService";
import { SoundEngine } from "./audio/SoundEngine";
import type { CameraMode } from "./camera/CameraRig";
import { balanceConfig, SPELL_IDS, type BossId, type GameModeId, type SpellId } from "./config/balance";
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
import { evaluateAchievements, getUpgradeCost, MAX_UPGRADE_TIER, SaveStore, UPGRADE_TRACK_IDS } from "./save/SaveStore";
import { buildStage3Search, cycleFocusPreset, cycleGameMode, parseStage3Query } from "./ui/showcaseUrl";
import { applyTokens } from "./ui/tokens";

const VERSION = "4.0.0-stage4";
const QUALITY_KEY = "rtd3d.quality";

type ModalTabId = "campaign" | "upgrades" | "achievements" | "settings";

const root = document.documentElement;
const loading = document.querySelector<HTMLElement>("#loading");
const loadingDetail = document.querySelector<HTMLElement>("#loading-detail");
const loadingProgress = document.querySelector<HTMLElement>("#loading-progress");
const errorPanel = document.querySelector<HTMLElement>("#error");
const retryButton = document.querySelector<HTMLButtonElement>("#retry");
const sceneElement = document.querySelector<HTMLElement>("#scene");

const hudCitadelBar = document.querySelector<HTMLElement>("#hud-citadel-bar");
const hudCitadelVal = document.querySelector<HTMLElement>("#hud-citadel-val");
const hudManaVal = document.querySelector<HTMLElement>("#hud-mana-val");
const hudTimerVal = document.querySelector<HTMLElement>("#hud-timer-val");
const menuBtn = document.querySelector<HTMLButtonElement>("#menu-btn");

const bossPill = document.querySelector<HTMLElement>("#boss-pill");
const bossName = document.querySelector<HTMLElement>("#boss-name");
const bossHpBar = document.querySelector<HTMLElement>("#boss-hp-bar");
const bossHpVal = document.querySelector<HTMLElement>("#boss-hp-val");

const unitCards = [...document.querySelectorAll<HTMLButtonElement>(".action-card[data-unit]")];
const spellCards = [...document.querySelectorAll<HTMLButtonElement>(".action-card[data-spell]")];

const commandModal = document.querySelector<HTMLElement>("#command-modal");
const modalCloseBtn = document.querySelector<HTMLButtonElement>("#modal-close");
const essenceCountEl = document.querySelector<HTMLElement>("#essence-count");
const tabButtons = [...document.querySelectorAll<HTMLButtonElement>(".tab-btn[data-tab]")];
const panelCampaign = document.querySelector<HTMLElement>("#panel-campaign");
const panelUpgrades = document.querySelector<HTMLElement>("#panel-upgrades");
const panelAchievements = document.querySelector<HTMLElement>("#panel-achievements");
const panelSettings = document.querySelector<HTMLElement>("#panel-settings");
const campaignGrid = document.querySelector<HTMLElement>("#campaign-grid");
const endlessCard = document.querySelector<HTMLButtonElement>("#endless-card");
const endlessBestLabel = document.querySelector<HTMLElement>("#endless-best-label");
const upgradesList = document.querySelector<HTMLElement>("#upgrades-list");
const achievementsList = document.querySelector<HTMLElement>("#achievements-list");

const botToggleBtn = document.querySelector<HTMLButtonElement>("#bot-toggle");
const audioToggleBtn = document.querySelector<HTMLButtonElement>("#audio-toggle");
const qualityButtons = [...document.querySelectorAll<HTMLButtonElement>("#quality-group .seg-btn")];
const langArBtn = document.querySelector<HTMLButtonElement>("#lang-ar");
const langEnBtn = document.querySelector<HTMLButtonElement>("#lang-en");
const restartBtn = document.querySelector<HTMLButtonElement>("#restart-btn");
const cameraReplayBtn = document.querySelector<HTMLButtonElement>("#camera-replay-btn");

const resultModal = document.querySelector<HTMLElement>("#result-modal");
const resultStars = document.querySelector<HTMLElement>("#result-stars");
const resultHeading = document.querySelector<HTMLElement>("#result-heading");
const resultEssence = document.querySelector<HTMLElement>("#result-essence");
const resultDoubleBtn = document.querySelector<HTMLButtonElement>("#result-double");
const resultNextBtn = document.querySelector<HTMLButtonElement>("#result-next");
const resultReplayBtn = document.querySelector<HTMLButtonElement>("#result-replay");
const resultLevelsBtn = document.querySelector<HTMLButtonElement>("#result-levels");

function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const storage = safeStorage();
const saveStore = new SaveStore(storage);
const soundEngine = new SoundEngine(saveStore.state.settings.muted, saveStore.state.settings.volume);

let locale: Locale = readStoredLocale(storage);
let currentMode: GameModeId = 1;
let currentFocus: FocusPreset = "overview";
let currentBot = true;
let activeSpellForGroundCast: SpellId = "abyssalMeteor";
let activeTab: ModalTabId = "campaign";
let pausedBeforeModal = false;
let pausedBeforeAd = false;
let lastEarnedEssence = 0;
let doubleClaimed = false;
let engine: Engine | null = null;
let debugPanel: HTMLDivElement | null = null;

const rawAdProvider: unknown = import.meta.env.VITE_AD_PROVIDER;
const adProviderEnv = typeof rawAdProvider === "string" ? rawAdProvider : undefined;
const adService = new AdService(adProviderEnv, {
  onBeforeAd: () => {
    pausedBeforeAd = engine?.snapshot.paused ?? false;
    engine?.setPaused(true);
    soundEngine.setAdSuspended(true);
  },
  onAfterAd: () => {
    soundEngine.setAdSuspended(false);
    if (!pausedBeforeAd && commandModal?.hidden !== false && resultModal?.hidden !== false) {
      engine?.setPaused(false);
    }
  }
});

function readQualityChoice(): QualityChoice {
  const url = new URL(window.location.href);
  const query = url.searchParams.get("quality");
  if (query === "low" || query === "medium" || query === "high" || query === "auto") return query;
  try {
    const stored = storage?.getItem(QUALITY_KEY);
    if (stored === "low" || stored === "medium" || stored === "high" || stored === "auto") return stored;
  } catch {
    return "auto";
  }
  return "auto";
}

function persistQuality(choice: QualityChoice): void {
  try {
    storage?.setItem(QUALITY_KEY, choice);
  } catch {
    // يبقى الاختيار للجلسة الحالية فقط.
  }
}

function syncStageUrl(): void {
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

function bossTranslationKey(bossId: BossId): TranslationKey {
  return `boss.${bossId}`;
}

function isMonsterArchetypeValue(value: string | undefined): value is MonsterArchetype {
  return value !== undefined && (MONSTER_ARCHETYPES as readonly string[]).includes(value);
}

function isSpellIdValue(value: string | undefined): value is SpellId {
  return value !== undefined && (SPELL_IDS as readonly string[]).includes(value);
}

function updateHud(snapshot: EngineSnapshot): void {
  const c = snapshot.combat;
  document.body.dataset.mode = String(c.mode);
  document.body.dataset.outcome = c.outcome;

  const totalHp = Math.max(0, c.gateHp + c.keepHp);
  const totalMaxHp = Math.max(1, c.gateMaxHp + c.keepMaxHp);
  const citadelPct = Math.max(0, Math.min(100, Math.round((totalHp / totalMaxHp) * 100)));
  if (hudCitadelBar) hudCitadelBar.style.width = `${citadelPct}%`;
  if (hudCitadelVal) hudCitadelVal.textContent = `${citadelPct}%`;

  if (hudManaVal) hudManaVal.textContent = String(c.mana);

  if (hudTimerVal) {
    hudTimerVal.textContent = c.mode === "endless" ? `W${c.endlessWave}` : formatClock(c.remainingSeconds);
  }

  if (bossPill) {
    if (c.activeBossId && c.bossMaxHp > 0) {
      bossPill.hidden = false;
      if (bossName) bossName.textContent = `★ ${translate(locale, bossTranslationKey(c.activeBossId))}`;
      if (bossHpVal) bossHpVal.textContent = String(c.bossHp);
      if (bossHpBar) {
        bossHpBar.style.width = `${Math.max(0, Math.min(100, Math.round((c.bossHp / c.bossMaxHp) * 100)))}%`;
      }
    } else {
      bossPill.hidden = true;
    }
  }

  // تحديث بطاقات الاستدعاء بلمسة واحدة (الوهج + التبريد الدائري)
  for (const card of unitCards) {
    const arch = card.dataset.unit;
    if (!isMonsterArchetypeValue(arch)) continue;
    const cost = balanceConfig.monsters[arch].manaCost;
    const cd = c.unitCooldowns[arch];
    const ratio = c.unitCooldownRatios[arch];
    const ready = c.outcome === "playing" && c.mana >= cost && cd <= 0.02;
    card.style.setProperty("--cd", ratio.toFixed(3));
    card.classList.toggle("is-ready", ready);
    card.classList.toggle("is-locked", !ready);
    const cdText = card.querySelector<HTMLElement>(".cd-text");
    if (cdText) {
      cdText.textContent = cd > 0.08 ? cd.toFixed(1) : "";
    }
  }

  // تحديث بطاقات التعاويذ بلمسة واحدة
  for (const card of spellCards) {
    const sp = card.dataset.spell;
    if (!isSpellIdValue(sp)) continue;
    const cost = balanceConfig.spells[sp].manaCost;
    const cd = c.spellCooldowns[sp];
    const ratio = c.spellCooldownRatios[sp];
    const ready = c.outcome === "playing" && c.mana >= cost && cd <= 0.02;
    card.style.setProperty("--cd", ratio.toFixed(3));
    card.classList.toggle("is-ready", ready);
    card.classList.toggle("is-locked", !ready);
    const cdText = card.querySelector<HTMLElement>(".cd-text");
    if (cdText) {
      cdText.textContent = cd > 0.08 ? cd.toFixed(1) : "";
    }
  }
}

function renderModalContents(): void {
  const save = saveStore.state;
  if (essenceCountEl) essenceCountEl.textContent = String(save.darkEssence);

  if (campaignGrid) {
    campaignGrid.replaceChildren();
    for (let lvl = 1; lvl <= 10; lvl++) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `level-card${currentMode === lvl ? " is-current" : ""}`;
      btn.dataset.level = String(lvl);

      const titleSpan = document.createElement("span");
      titleSpan.className = "level-title";
      titleSpan.textContent = translate(locale, `mode.${lvl}` as TranslationKey);

      const starsCount = save.levelStars[String(lvl)] ?? 0;
      const starsSpan = document.createElement("span");
      starsSpan.className = "level-stars";
      starsSpan.textContent = "★".repeat(starsCount) + "☆".repeat(3 - starsCount);

      btn.append(titleSpan, starsSpan);
      btn.addEventListener("click", () => {
        soundEngine.play("uiTap");
        selectMode(lvl as GameModeId);
        closeCommandModal();
      });
      campaignGrid.append(btn);
    }
  }

  if (endlessCard) {
    endlessCard.classList.toggle("is-current", currentMode === "endless");
  }
  if (endlessBestLabel) {
    endlessBestLabel.textContent = translate(locale, "endless.best", {
      wave: save.bestEndlessWave,
      score: save.bestEndlessScore.toLocaleString("en-US")
    });
  }

  if (upgradesList) {
    upgradesList.replaceChildren();
    for (const track of UPGRADE_TRACK_IDS) {
      const tier = save.upgrades[track];
      const cost = getUpgradeCost(tier);
      const row = document.createElement("div");
      row.className = "upgrade-row";

      const info = document.createElement("div");
      info.className = "upgrade-info";
      const title = document.createElement("strong");
      title.textContent = translate(locale, `upg.${track}.title`);
      const desc = document.createElement("small");
      desc.textContent = translate(locale, `upg.${track}.desc`);
      const pips = document.createElement("div");
      pips.className = "tier-pips";
      for (let i = 0; i < MAX_UPGRADE_TIER; i++) {
        const pip = document.createElement("span");
        pip.className = `tier-pip${i < tier ? " is-filled" : ""}`;
        pips.append(pip);
      }
      info.append(title, desc, pips);

      const buyBtn = document.createElement("button");
      buyBtn.type = "button";
      buyBtn.dataset.upgrade = track;
      const maxed = tier >= MAX_UPGRADE_TIER;
      const affordable = !maxed && save.darkEssence >= cost;
      buyBtn.className = `setting-pill${affordable ? " is-active" : ""}`;
      buyBtn.disabled = maxed || !affordable;
      buyBtn.textContent = maxed ? translate(locale, "upg.max") : translate(locale, "upg.buy", { cost });
      buyBtn.addEventListener("click", () => {
        if (saveStore.purchaseUpgrade(track)) {
          soundEngine.play("uiTap");
          engine?.setUpgradeModifiers(saveStore.modifiers);
          renderModalContents();
        }
      });

      row.append(info, buyBtn);
      upgradesList.append(row);
    }
  }

  if (achievementsList) {
    achievementsList.replaceChildren();
    const list = evaluateAchievements(save);
    for (const item of list) {
      const row = document.createElement("div");
      row.className = `ach-row${item.unlocked ? " is-unlocked" : ""}`;
      const info = document.createElement("div");
      info.className = "ach-info";
      const title = document.createElement("strong");
      title.textContent = translate(locale, `ach.${item.id}`);
      info.append(title);

      const badge = document.createElement("span");
      badge.className = "ach-badge";
      badge.textContent = item.unlocked ? "✓" : `${item.current}/${item.target}`;
      row.append(info, badge);
      achievementsList.append(row);
    }
  }

  if (botToggleBtn) {
    botToggleBtn.classList.toggle("is-active", currentBot);
    botToggleBtn.textContent = translate(locale, currentBot ? "bot.on" : "bot.off");
  }
  if (audioToggleBtn) {
    const unmuted = !save.settings.muted;
    audioToggleBtn.classList.toggle("is-active", unmuted);
    audioToggleBtn.textContent = translate(locale, unmuted ? "audio.on" : "audio.off");
  }

  const activeQuality = readQualityChoice();
  for (const btn of qualityButtons) {
    btn.classList.toggle("is-selected", btn.dataset.quality === activeQuality);
  }
  langArBtn?.classList.toggle("is-selected", locale === "ar");
  langEnBtn?.classList.toggle("is-selected", locale === "en");
}

function switchTab(tab: ModalTabId): void {
  activeTab = tab;
  for (const btn of tabButtons) {
    const selected = btn.dataset.tab === tab;
    btn.classList.toggle("is-selected", selected);
    btn.setAttribute("aria-selected", String(selected));
  }
  if (panelCampaign) panelCampaign.hidden = tab !== "campaign";
  if (panelUpgrades) panelUpgrades.hidden = tab !== "upgrades";
  if (panelAchievements) panelAchievements.hidden = tab !== "achievements";
  if (panelSettings) panelSettings.hidden = tab !== "settings";
  renderModalContents();
}

function openCommandModal(tab: ModalTabId = activeTab): void {
  if (!commandModal) return;
  if (resultModal) resultModal.hidden = true;
  if (commandModal.hidden) {
    pausedBeforeModal = engine?.snapshot.paused ?? false;
    engine?.setPaused(true);
    document.body.dataset.paused = "true";
  }
  commandModal.hidden = false;
  switchTab(tab);
}

function closeCommandModal(): void {
  if (!commandModal || commandModal.hidden) return;
  commandModal.hidden = true;
  if (!pausedBeforeModal) {
    engine?.setPaused(false);
    document.body.dataset.paused = "false";
  }
}

function handleMatchEnd(snapshot: EngineSnapshot): void {
  const c = snapshot.combat;
  const { earnedEssence } = saveStore.recordMatch({
    mode: c.mode,
    victory: c.outcome === "victory",
    stars: c.stars,
    endlessWave: c.endlessWave,
    score: c.score,
    towersDestroyed: c.towersDestroyed,
    bossesDefeated: c.bossesDefeated,
    spellsCast: c.spellsCast,
    monstersSummoned: c.totalSummoned
  });
  lastEarnedEssence = earnedEssence;
  doubleClaimed = false;

  if (!resultModal) return;
  // في حال إيقاف المحرك أثناء الفحص الحتمي السريع، نحدّث عناصر النتيجة مع إبقائها متاحة
  if (resultStars) {
    resultStars.textContent = c.outcome === "victory" ? "★".repeat(c.stars) + "☆".repeat(3 - c.stars) : "☆☆☆";
  }
  if (resultHeading) {
    resultHeading.textContent = translate(locale, c.outcome === "victory" ? "outcome.victory" : "outcome.defeat");
  }
  if (resultEssence) {
    resultEssence.textContent = translate(locale, "result.essence", { amount: earnedEssence });
  }
  if (resultDoubleBtn) {
    resultDoubleBtn.hidden = !adService.isAvailable;
  }
  if (resultNextBtn) {
    resultNextBtn.hidden = c.outcome !== "victory" || c.mode === "endless";
  }
  if (!engine?.snapshot.paused) {
    resultModal.hidden = false;
  }
}

function updateLocale(next: Locale): void {
  locale = next;
  root.lang = next;
  root.dir = next === "ar" ? "rtl" : "ltr";
  document.title = translate(next, "app.title");
  applyTranslations(document, next);
  renderModalContents();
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
  }, 380);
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
    `Mana ${c.mana} · Essence ${saveStore.state.darkEssence}`,
    `Camera ${snapshot.cameraMode}${snapshot.paused ? " · paused" : ""}`
  ];
  debugPanel.textContent = lines.join("\n");
}

function updateCameraState(mode: CameraMode): void {
  document.body.dataset.camera = mode;
}

function selectFocus(focus: FocusPreset): void {
  currentFocus = focus;
  document.body.dataset.focus = focus;
  syncStageUrl();
  engine?.setFocus(focus);
  if (window.__RTD3D__) updateDebug(window.__RTD3D__);
}

function selectMode(mode: GameModeId): void {
  currentMode = mode;
  if (resultModal) resultModal.hidden = true;
  syncStageUrl();
  engine?.selectMode(mode);
  renderModalContents();
  if (window.__RTD3D__) updateDebug(window.__RTD3D__);
}

function setBot(enabled: boolean): void {
  currentBot = enabled;
  syncStageUrl();
  engine?.setBotEnabled(enabled);
  renderModalContents();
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
  if (!sceneElement) throw new Error("عنصر المشهد ثلاثي الأبعاد غير موجود");
  applyTokens();
  const choice = readQualityChoice();
  const initialQuery = parseStage3Query(window.location.search);
  currentMode = initialQuery.mode;
  currentFocus = initialQuery.focus;
  currentBot = initialQuery.bot;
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
    initialUpgrades: saveStore.modifiers,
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
    onSoundCue: (cue, pan) => soundEngine.play(cue, pan),
    onMatchEnd: handleMatchEnd,
    onContextLost: showError
  });

  const harness = {
    advance: (seconds: number) => engine?.advanceSimulation(seconds),
    selectMode: (mode: GameModeId) => selectMode(mode),
    setBot: (enabled: boolean) => setBot(enabled),
    summon: (archetype: MonsterArchetype) => engine?.summonMonster(archetype) ?? false,
    cast: (spellId: SpellId, worldX?: number, worldZ?: number) => engine?.castSpell(spellId, worldX, worldZ) ?? false,
    render: () => engine?.renderFrame(),
    getSave: () => saveStore.state
  };

  window.__RTD3D__ = engine.snapshot;
  window.__RTD3D_CAPTURE__ = () => engine?.captureFrame() ?? "";
  window.__RTD3D_STAGE3__ = harness;
  window.__RTD3D_STAGE4__ = harness;

  await engine.finishStartup();
  engine.start();

  if (new URL(window.location.href).searchParams.get("menu") === "1") {
    openCommandModal("campaign");
  }
}

// تفعيل محرك الصوت المحلي عند أول تفاعل من اللاعب
window.addEventListener("pointerdown", () => soundEngine.unlock(), { passive: true });

// الاستدعاء الفوري بلمسة واحدة من شريط البطاقات السفلي
for (const card of unitCards) {
  card.addEventListener("click", () => {
    soundEngine.unlock();
    if (!engine) return;
    if (engine.snapshot.combat.outcome !== "playing") {
      if (resultModal) resultModal.hidden = true;
      engine.restartMode();
      return;
    }
    const arch = card.dataset.unit;
    if (isMonsterArchetypeValue(arch)) {
      engine.summonMonster(arch);
    }
  });
}

// إلقاء التعاويذ الفوري بلمسة واحدة من شريط البطاقات السفلي
for (const card of spellCards) {
  card.addEventListener("click", () => {
    soundEngine.unlock();
    if (!engine) return;
    const sp = card.dataset.spell;
    if (isSpellIdValue(sp)) {
      activeSpellForGroundCast = sp;
      engine.castSpell(sp);
    }
  });
}

// النقر المزدوج على الميدان لإسقاط التعويذة على نقطة محددة ثلاثية الأبعاد
sceneElement?.addEventListener("dblclick", (event) => {
  soundEngine.unlock();
  engine?.castSpellAtClientPoint(activeSpellForGroundCast, event.clientX, event.clientY);
});

menuBtn?.addEventListener("click", () => {
  soundEngine.unlock();
  soundEngine.play("uiTap");
  if (commandModal?.hidden === false) {
    closeCommandModal();
  } else {
    openCommandModal(activeTab);
  }
});

modalCloseBtn?.addEventListener("click", () => {
  soundEngine.play("uiTap");
  closeCommandModal();
});

commandModal?.addEventListener("click", (event) => {
  if (event.target === commandModal) {
    closeCommandModal();
  }
});

for (const btn of tabButtons) {
  btn.addEventListener("click", () => {
    soundEngine.play("uiTap");
    const tab = btn.dataset.tab as ModalTabId | undefined;
    if (tab === "campaign" || tab === "upgrades" || tab === "achievements" || tab === "settings") {
      switchTab(tab);
    }
  });
}

endlessCard?.addEventListener("click", () => {
  soundEngine.play("uiTap");
  selectMode("endless");
  closeCommandModal();
});

botToggleBtn?.addEventListener("click", () => {
  soundEngine.play("uiTap");
  setBot(!currentBot);
});

audioToggleBtn?.addEventListener("click", () => {
  const nextMuted = !saveStore.state.settings.muted;
  saveStore.setMuted(nextMuted);
  soundEngine.setMuted(nextMuted);
  if (!nextMuted) {
    soundEngine.unlock();
    soundEngine.play("uiTap");
  }
  renderModalContents();
});

for (const btn of qualityButtons) {
  btn.addEventListener("click", () => {
    const q = btn.dataset.quality;
    if (q === "auto" || q === "low" || q === "medium" || q === "high") {
      persistQuality(q);
      window.location.reload();
    }
  });
}

langArBtn?.addEventListener("click", () => {
  soundEngine.play("uiTap");
  storeLocale(storage, "ar");
  updateLocale("ar");
});

langEnBtn?.addEventListener("click", () => {
  soundEngine.play("uiTap");
  storeLocale(storage, "en");
  updateLocale("en");
});

restartBtn?.addEventListener("click", () => {
  soundEngine.play("uiTap");
  engine?.restartMode();
  closeCommandModal();
});

cameraReplayBtn?.addEventListener("click", () => {
  soundEngine.play("uiTap");
  currentFocus = "overview";
  document.body.dataset.focus = "overview";
  syncStageUrl();
  closeCommandModal();
  engine?.replayCamera();
});

resultDoubleBtn?.addEventListener("click", () => {
  if (doubleClaimed || lastEarnedEssence <= 0) return;
  void adService.showRewarded().then((res) => {
    if (res.rewarded) {
      doubleClaimed = true;
      saveStore.grantBonusEssence(lastEarnedEssence);
      if (resultEssence) {
        resultEssence.textContent = translate(locale, "result.essence", {
          amount: lastEarnedEssence * 2
        });
      }
      resultDoubleBtn.hidden = true;
      renderModalContents();
    }
  });
});

resultNextBtn?.addEventListener("click", () => {
  soundEngine.play("uiTap");
  if (resultModal) resultModal.hidden = true;
  selectMode(cycleGameMode(currentMode, 1));
});

resultReplayBtn?.addEventListener("click", () => {
  soundEngine.play("uiTap");
  if (resultModal) resultModal.hidden = true;
  engine?.restartMode();
});

resultLevelsBtn?.addEventListener("click", () => {
  soundEngine.play("uiTap");
  openCommandModal("campaign");
});

retryButton?.addEventListener("click", () => window.location.reload());

window.addEventListener("keydown", (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  soundEngine.unlock();

  if (event.code === "Escape") {
    event.preventDefault();
    if (commandModal?.hidden === false) {
      closeCommandModal();
    } else {
      openCommandModal("campaign");
    }
    return;
  }

  if (commandModal?.hidden === false || resultModal?.hidden === false) return;

  if (event.code.startsWith("Digit")) {
    const index = Number(event.code.slice(5)) - 1;
    const archetype = MONSTER_ARCHETYPES[index];
    if (archetype && engine) {
      event.preventDefault();
      engine.summonMonster(archetype);
    }
    return;
  }

  if (event.code === "KeyQ" && engine) {
    event.preventDefault();
    activeSpellForGroundCast = "abyssalMeteor";
    engine.castSpell("abyssalMeteor");
  } else if (event.code === "KeyW" && engine) {
    event.preventDefault();
    activeSpellForGroundCast = "darkHaste";
    engine.castSpell("darkHaste");
  } else if (event.code === "KeyE" && engine) {
    event.preventDefault();
    activeSpellForGroundCast = "necroticNova";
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
    syncStageUrl();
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
  }
});

window.addEventListener("pagehide", () => {
  soundEngine.destroy();
  engine?.destroy();
  engine = null;
});

bootstrap().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  const snapshot = window.__RTD3D__;
  if (snapshot) snapshot.errors.push(message);
  showError();
});
