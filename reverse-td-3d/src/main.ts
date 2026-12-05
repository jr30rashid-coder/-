import "./styles/main.css";
import { AdService } from "./ads/AdService";
import { SoundEngine } from "./audio/SoundEngine";
import type { CameraMode } from "./camera/CameraRig";
import { balanceConfig, SPELL_IDS, type BossId, type GameModeId, type SpellId } from "./config/balance";
import { resolveQuality, type QualityChoice, type QualityLevel } from "./config/scene";
import { Engine, type EngineSnapshot } from "./engine/Engine";
import { FOCUS_PRESETS, MONSTER_ARCHETYPES, type FocusPreset, type MonsterArchetype } from "./entities/poseMath";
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
const TUTORIAL_KEY = "rtd3d.tutorialSeen";
const LONG_PRESS_MS = 350;
const CRITICAL_HP_PERCENT = 35;

type ModalTabId = "campaign" | "upgrades" | "achievements" | "settings";

interface UnitTooltipSubject {
  kind: "unit";
  id: MonsterArchetype;
}

interface SpellTooltipSubject {
  kind: "spell";
  id: SpellId;
}

type TooltipSubject = UnitTooltipSubject | SpellTooltipSubject;

const root = document.documentElement;
const loading = document.querySelector<HTMLElement>("#loading");
const loadingDetail = document.querySelector<HTMLElement>("#loading-detail");
const loadingProgress = document.querySelector<HTMLElement>("#loading-progress");
const errorPanel = document.querySelector<HTMLElement>("#error");
const retryButton = document.querySelector<HTMLButtonElement>("#retry");
const sceneElement = document.querySelector<HTMLElement>("#scene");

const pillGate = document.querySelector<HTMLElement>("#pill-gate");
const hudGateBar = document.querySelector<HTMLElement>("#hud-gate-bar");
const hudGateVal = document.querySelector<HTMLElement>("#hud-gate-val");
const pillCitadel = document.querySelector<HTMLElement>("#pill-citadel");
const hudCitadelBar = document.querySelector<HTMLElement>("#hud-citadel-bar");
const hudCitadelVal = document.querySelector<HTMLElement>("#hud-citadel-val");
const hudManaVal = document.querySelector<HTMLElement>("#hud-mana-val");
const hudTimerVal = document.querySelector<HTMLElement>("#hud-timer-val");
const cameraBtn = document.querySelector<HTMLButtonElement>("#camera-btn");
const cameraStrip = document.querySelector<HTMLElement>("#camera-strip");
const camChips = [...document.querySelectorAll<HTMLButtonElement>(".cam-chip[data-focus]")];
const menuBtn = document.querySelector<HTMLButtonElement>("#menu-btn");

const bossPill = document.querySelector<HTMLElement>("#boss-pill");
const bossName = document.querySelector<HTMLElement>("#boss-name");
const bossHpBar = document.querySelector<HTMLElement>("#boss-hp-bar");
const bossHpVal = document.querySelector<HTMLElement>("#boss-hp-val");

const cardTooltip = document.querySelector<HTMLElement>("#card-tooltip");
const tipTitleAr = document.querySelector<HTMLElement>("#tip-title-ar");
const tipTitleEn = document.querySelector<HTMLElement>("#tip-title-en");
const tipCloseBtn = document.querySelector<HTMLButtonElement>("#tip-close");
const tipCost = document.querySelector<HTMLElement>("#tip-cost");
const tipCd = document.querySelector<HTMLElement>("#tip-cd");
const tipCap = document.querySelector<HTMLElement>("#tip-cap");
const tipRole = document.querySelector<HTMLElement>("#tip-role");
const tipTraits = document.querySelector<HTMLElement>("#tip-traits");
const tipStats = document.querySelector<HTMLElement>("#tip-stats");
const tipCappedNote = document.querySelector<HTMLElement>("#tip-capped-note");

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
const qualityConfirmBox = document.querySelector<HTMLElement>("#quality-confirm-box");
const qualityConfirmApplyBtn = document.querySelector<HTMLButtonElement>("#quality-confirm-apply");
const qualityConfirmCancelBtn = document.querySelector<HTMLButtonElement>("#quality-confirm-cancel");
const langArBtn = document.querySelector<HTMLButtonElement>("#lang-ar");
const langEnBtn = document.querySelector<HTMLButtonElement>("#lang-en");
const restartBtn = document.querySelector<HTMLButtonElement>("#restart-btn");
const cameraReplayBtn = document.querySelector<HTMLButtonElement>("#camera-replay-btn");
const tutorialReplayBtn = document.querySelector<HTMLButtonElement>("#tutorial-replay-btn");

const tutorialModal = document.querySelector<HTMLElement>("#tutorial-modal");
const tutorialSkipBtn = document.querySelector<HTMLButtonElement>("#tutorial-skip");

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
let isDebugMode = false;
let activeSpellForGroundCast: SpellId = "abyssalMeteor";
let activeTab: ModalTabId = "campaign";
let pendingQualityChoice: QualityChoice | null = null;
let activeTooltipSubject: TooltipSubject | null = null;
let pausedBeforeModal = false;
let pausedBeforeTutorial = false;
let pausedBeforeAd = false;
let lastEarnedEssence = 0;
let doubleClaimed = false;
let engine: Engine | null = null;
let debugPanel: HTMLDivElement | null = null;

// حالة اللمس المطول (350ms) واللمس المزدوج لتوجيه التعاويذ
let longPressTimer: number | null = null;
let suppressNextClick = false;
let pressStartX = 0;
let pressStartY = 0;
let sceneDownX = 0;
let sceneDownY = 0;
let sceneDownTime = 0;
let lastSceneTapTime = 0;
let lastSceneTapX = 0;
let lastSceneTapY = 0;
let lastGroundCastMs = 0;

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
    if (
      !pausedBeforeAd &&
      commandModal?.hidden !== false &&
      resultModal?.hidden !== false &&
      tutorialModal?.hidden !== false
    ) {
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

function hasSeenTutorial(): boolean {
  try {
    return storage?.getItem(TUTORIAL_KEY) === "1";
  } catch {
    return false;
  }
}

function markTutorialSeen(): void {
  try {
    storage?.setItem(TUTORIAL_KEY, "1");
  } catch {
    // تجاهل بيئات التصفح المقيدة.
  }
}

function syncStageUrl(): void {
  try {
    const nextSearch = buildStage3Search(window.location.search, {
      mode: currentMode,
      focus: currentFocus,
      bot: currentBot
    });
    const url = new URL(`${window.location.pathname}${nextSearch}`, window.location.origin);
    if (isDebugMode) {
      url.searchParams.set("debug", "1");
    }
    const nextUrl = `${url.pathname}${url.search}${window.location.hash}`;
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

function isFocusPresetValue(value: string | undefined): value is FocusPreset {
  return value !== undefined && (FOCUS_PRESETS as readonly string[]).includes(value);
}

function syncCameraChips(): void {
  for (const chip of camChips) {
    chip.classList.toggle("is-selected", chip.dataset.focus === currentFocus);
  }
}

function setCameraStripOpen(open: boolean): void {
  if (!cameraStrip) return;
  cameraStrip.hidden = !open;
  cameraBtn?.classList.toggle("is-open", open);
  document.body.dataset.camstrip = open ? "open" : "closed";
}

function createStatChip(text: string): HTMLSpanElement {
  const chip = document.createElement("span");
  chip.className = "tip-chip";
  chip.textContent = text;
  return chip;
}

function renderCardTooltip(subject: TooltipSubject): void {
  if (!cardTooltip) return;
  const mods = saveStore.modifiers;
  const c = engine?.snapshot.combat;

  if (subject.kind === "unit") {
    const id = subject.id;
    const spec = balanceConfig.monsters[id];
    const curCount = c?.unitCounts[id] ?? 0;
    const totalCount = c?.activeMonsters ?? 0;
    const atCap = curCount >= spec.poolCap || totalCount >= balanceConfig.simulation.maxMonstersActive;

    if (tipTitleAr) tipTitleAr.textContent = translate("ar", `unit.${id}`);
    if (tipTitleEn) tipTitleEn.textContent = translate("en", `unit.${id}`);
    if (tipCost) tipCost.textContent = translate(locale, "tip.mana", { cost: spec.manaCost });
    if (tipCd) tipCd.textContent = translate(locale, "tip.cooldown", { sec: spec.cooldownSeconds.toFixed(1) });
    if (tipCap) {
      tipCap.hidden = false;
      tipCap.textContent = translate(locale, "tip.cap", { cur: curCount, max: spec.poolCap });
    }
    if (tipRole) tipRole.textContent = translate(locale, `unit.${id}.role`);
    if (tipTraits) tipTraits.textContent = translate(locale, `unit.${id}.traits`);

    if (tipStats) {
      const hp = Math.round(spec.maxHp * mods.monsterHpMultiplier);
      const armor = Math.round((spec.armor + mods.monsterArmorBonus) * 10) / 10;
      const dmg = Math.round(spec.damage * mods.monsterDamageMultiplier);
      tipStats.replaceChildren(
        createStatChip(translate(locale, "tip.hp", { hp })),
        createStatChip(translate(locale, "tip.armor", { armor })),
        createStatChip(translate(locale, "tip.damage", { dmg }))
      );
    }

    if (tipCappedNote) {
      tipCappedNote.hidden = !atCap;
      if (atCap) {
        tipCappedNote.textContent = translate(locale, "tip.capped", { max: spec.poolCap });
      }
    }
  } else {
    const id = subject.id;
    activeSpellForGroundCast = id;
    const spec = balanceConfig.spells[id];
    const effCd = Math.max(0.5, spec.cooldownSeconds * mods.spellCooldownMultiplier);

    if (tipTitleAr) tipTitleAr.textContent = translate("ar", `spell.${id}`);
    if (tipTitleEn) tipTitleEn.textContent = translate("en", `spell.${id}`);
    if (tipCost) tipCost.textContent = translate(locale, "tip.mana", { cost: spec.manaCost });
    if (tipCd) tipCd.textContent = translate(locale, "tip.cooldown", { sec: effCd.toFixed(1) });
    if (tipCap) tipCap.hidden = true;
    if (tipRole) tipRole.textContent = translate(locale, `spell.${id}.role`);
    if (tipTraits) tipTraits.textContent = translate(locale, `spell.${id}.traits`);

    if (tipStats) {
      const chips: HTMLSpanElement[] = [];
      if (spec.damage > 0) {
        const dmg = Math.round(spec.damage * mods.spellPowerMultiplier);
        chips.push(createStatChip(translate(locale, "tip.damage", { dmg })));
      }
      chips.push(createStatChip(translate(locale, "tip.radius", { r: spec.radius })));
      chips.push(createStatChip(translate(locale, "tip.duration", { sec: spec.durationSeconds.toFixed(1) })));
      tipStats.replaceChildren(...chips);
    }

    if (tipCappedNote) {
      tipCappedNote.hidden = true;
    }
  }
}

function openCardTooltip(subject: TooltipSubject): void {
  activeTooltipSubject = subject;
  renderCardTooltip(subject);
  if (cardTooltip) {
    cardTooltip.hidden = false;
  }
}

function closeCardTooltip(): void {
  activeTooltipSubject = null;
  if (cardTooltip) {
    cardTooltip.hidden = true;
  }
}

function updateHud(snapshot: EngineSnapshot): void {
  const c = snapshot.combat;
  document.body.dataset.mode = String(c.mode);
  document.body.dataset.outcome = c.outcome;

  // فصل مؤشر صحة البوابة عن مؤشر صحة القلعة مع التنبيه البصري عند الانخفاض
  const gatePct = Math.max(0, Math.min(100, Math.round((Math.max(0, c.gateHp) / Math.max(1, c.gateMaxHp)) * 100)));
  if (hudGateBar) hudGateBar.style.width = `${gatePct}%`;
  if (hudGateVal) hudGateVal.textContent = `${gatePct}%`;
  if (pillGate) {
    pillGate.classList.toggle("is-breached", c.gateHp <= 0);
    pillGate.classList.toggle("is-critical", c.gateHp > 0 && gatePct <= CRITICAL_HP_PERCENT);
  }

  const keepPct = Math.max(0, Math.min(100, Math.round((Math.max(0, c.keepHp) / Math.max(1, c.keepMaxHp)) * 100)));
  if (hudCitadelBar) hudCitadelBar.style.width = `${keepPct}%`;
  if (hudCitadelVal) hudCitadelVal.textContent = `${keepPct}%`;
  if (pillCitadel) {
    pillCitadel.classList.toggle("is-critical", c.keepHp > 0 && keepPct <= CRITICAL_HP_PERCENT);
  }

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

  // تحديث بطاقات الوحوش (العدادات 2/3 + حالة بلوغ السقف + التبريد الدائري)
  const poolFull = c.activeMonsters >= balanceConfig.simulation.maxMonstersActive;
  for (const card of unitCards) {
    const arch = card.dataset.unit;
    if (!isMonsterArchetypeValue(arch)) continue;
    const spec = balanceConfig.monsters[arch];
    const cost = spec.manaCost;
    const curCount = c.unitCounts[arch];
    const atCap = curCount >= spec.poolCap || poolFull;
    const cd = c.unitCooldowns[arch];
    const ratio = c.unitCooldownRatios[arch];
    const ready = c.outcome === "playing" && !atCap && c.mana >= cost && cd <= 0.02;

    card.style.setProperty("--cd", ratio.toFixed(3));
    card.classList.toggle("is-ready", ready);
    card.classList.toggle("is-capped", atCap);
    card.classList.toggle("is-locked", !ready && !atCap);
    card.setAttribute("aria-disabled", String(!ready));

    const capBadge = card.querySelector<HTMLElement>(".cap-badge");
    if (capBadge) {
      capBadge.textContent = `${curCount}/${spec.poolCap}`;
      capBadge.classList.toggle("is-full", atCap);
    }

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
    card.setAttribute("aria-disabled", String(!ready));
    const cdText = card.querySelector<HTMLElement>(".cd-text");
    if (cdText) {
      cdText.textContent = cd > 0.08 ? cd.toFixed(1) : "";
    }
  }

  if (activeTooltipSubject && cardTooltip && !cardTooltip.hidden) {
    renderCardTooltip(activeTooltipSubject);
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

  const displayedQuality = pendingQualityChoice ?? readQualityChoice();
  for (const btn of qualityButtons) {
    btn.classList.toggle("is-selected", btn.dataset.quality === displayedQuality);
  }
  if (qualityConfirmBox) {
    qualityConfirmBox.hidden = pendingQualityChoice === null;
  }

  langArBtn?.classList.toggle("is-selected", locale === "ar");
  langEnBtn?.classList.toggle("is-selected", locale === "en");
}

function switchTab(tab: ModalTabId): void {
  activeTab = tab;
  if (tab !== "settings") {
    pendingQualityChoice = null;
  }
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
  closeCardTooltip();
  if (resultModal) resultModal.hidden = true;
  if (tutorialModal) tutorialModal.hidden = true;
  pendingQualityChoice = null;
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
  pendingQualityChoice = null;
  if (qualityConfirmBox) qualityConfirmBox.hidden = true;
  commandModal.hidden = true;
  if (!pausedBeforeModal) {
    engine?.setPaused(false);
    document.body.dataset.paused = "false";
  }
}

function openTutorialModal(): void {
  if (!tutorialModal) return;
  closeCardTooltip();
  const inheritedPause = commandModal && !commandModal.hidden ? pausedBeforeModal : (engine?.snapshot.paused ?? false);
  if (commandModal && !commandModal.hidden) {
    commandModal.hidden = true;
  }
  if (tutorialModal.hidden) {
    pausedBeforeTutorial = inheritedPause;
    engine?.setPaused(true);
    document.body.dataset.paused = "true";
  }
  tutorialModal.hidden = false;
}

function closeTutorialModal(): void {
  if (!tutorialModal || tutorialModal.hidden) return;
  markTutorialSeen();
  tutorialModal.hidden = true;
  if (!pausedBeforeTutorial && commandModal?.hidden !== false && resultModal?.hidden !== false) {
    engine?.setPaused(false);
    document.body.dataset.paused = "false";
  }
}

function handleMatchEnd(snapshot: EngineSnapshot): void {
  const c = snapshot.combat;
  closeCardTooltip();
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
  if (activeTooltipSubject && cardTooltip && !cardTooltip.hidden) {
    renderCardTooltip(activeTooltipSubject);
  }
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
    `Gate ${c.gateHp}/${c.gateMaxHp} · Keep ${c.keepHp}/${c.keepMaxHp}`,
    `Mana ${c.mana} · Essence ${saveStore.state.darkEssence}`,
    `Camera ${snapshot.cameraMode} (${snapshot.focus})${snapshot.paused ? " · paused" : ""}`
  ];
  debugPanel.textContent = lines.join("\n");
}

function updateCameraState(mode: CameraMode): void {
  document.body.dataset.camera = mode;
}

function selectFocus(focus: FocusPreset): void {
  currentFocus = focus;
  document.body.dataset.focus = focus;
  syncCameraChips();
  syncStageUrl();
  engine?.setFocus(focus);
  if (window.__RTD3D__) updateDebug(window.__RTD3D__);
}

function selectMode(mode: GameModeId): void {
  currentMode = mode;
  closeCardTooltip();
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

function castGroundSpellAt(clientX: number, clientY: number): void {
  const now = performance.now();
  if (now - lastGroundCastMs < 120) return;
  lastGroundCastMs = now;
  soundEngine.unlock();
  closeCardTooltip();
  engine?.castSpellAtClientPoint(activeSpellForGroundCast, clientX, clientY);
}

function bindCardInteractions(card: HTMLButtonElement, subject: TooltipSubject, onTap: () => void): void {
  const clearHold = (): void => {
    if (longPressTimer !== null) {
      window.clearTimeout(longPressTimer);
      longPressTimer = null;
    }
  };

  card.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    clearHold();
    suppressNextClick = false;
    pressStartX = event.clientX;
    pressStartY = event.clientY;
    longPressTimer = window.setTimeout(() => {
      longPressTimer = null;
      suppressNextClick = true;
      soundEngine.unlock();
      soundEngine.play("uiTap");
      openCardTooltip(subject);
    }, LONG_PRESS_MS);
  });

  card.addEventListener("pointermove", (event) => {
    if (longPressTimer === null) return;
    if (Math.hypot(event.clientX - pressStartX, event.clientY - pressStartY) > 12) {
      clearHold();
    }
  });

  card.addEventListener("pointerup", clearHold);
  card.addEventListener("pointercancel", () => {
    clearHold();
    suppressNextClick = false;
  });
  card.addEventListener("pointerleave", clearHold);

  card.addEventListener("contextmenu", (event) => {
    event.preventDefault();
  });

  card.addEventListener("click", (event) => {
    if (suppressNextClick) {
      suppressNextClick = false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    closeCardTooltip();
    onTap();
  });
}

async function bootstrap(): Promise<void> {
  if (!sceneElement) throw new Error("عنصر المشهد ثلاثي الأبعاد غير موجود");
  applyTokens();
  const choice = readQualityChoice();
  const urlParams = new URL(window.location.href).searchParams;
  const initialQuery = parseStage3Query(window.location.search);
  currentMode = initialQuery.mode;
  currentFocus = initialQuery.focus;
  currentBot = initialQuery.bot;
  isDebugMode = urlParams.get("debug") === "1";

  document.body.dataset.focus = currentFocus;
  document.body.dataset.camstrip = "closed";
  syncCameraChips();
  updateLocale(locale);

  const quality: QualityLevel = resolveQuality(choice, {
    hardwareConcurrency: navigator.hardwareConcurrency,
    deviceMemory: (navigator as Navigator & { deviceMemory?: number }).deviceMemory
  });
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches || initialQuery.skipIntro;

  if (isDebugMode) {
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

  const forceTutorial = urlParams.get("tutorial") === "1";
  if (urlParams.get("menu") === "1") {
    openCommandModal("campaign");
  } else if (forceTutorial || (!initialQuery.skipIntro && !hasSeenTutorial())) {
    openTutorialModal();
  }
}

// تفعيل محرك الصوت المحلي عند أول تفاعل من اللاعب
window.addEventListener("pointerdown", () => soundEngine.unlock(), { passive: true });

// إخفاء بطاقة التلميح عند النقر خارجها وخارج شريط البطاقات
document.addEventListener("pointerdown", (event) => {
  if (!cardTooltip || cardTooltip.hidden) return;
  const target = event.target as Node | null;
  if (!target) return;
  if (cardTooltip.contains(target)) return;
  if (target instanceof Element && target.closest(".action-card")) return;
  closeCardTooltip();
});

tipCloseBtn?.addEventListener("click", () => {
  soundEngine.play("uiTap");
  closeCardTooltip();
});

// الاستدعاء الفوري بلمسة واحدة + تلميح الضغط المطول (350ms) لبطاقات الوحوش
for (const card of unitCards) {
  const arch = card.dataset.unit;
  if (!isMonsterArchetypeValue(arch)) continue;
  bindCardInteractions(card, { kind: "unit", id: arch }, () => {
    soundEngine.unlock();
    if (!engine) return;
    if (engine.snapshot.combat.outcome !== "playing") {
      if (resultModal) resultModal.hidden = true;
      engine.restartMode();
      return;
    }
    engine.summonMonster(arch);
  });
}

// الإلقاء الفوري بلمسة واحدة + تلميح الضغط المطول (350ms) لبطاقات التعاويذ
for (const card of spellCards) {
  const sp = card.dataset.spell;
  if (!isSpellIdValue(sp)) continue;
  bindCardInteractions(card, { kind: "spell", id: sp }, () => {
    soundEngine.unlock();
    if (!engine) return;
    activeSpellForGroundCast = sp;
    engine.castSpell(sp);
  });
}

// توجيه التعويذة لموقع محدد على الأرض عبر النقر المزدوج (حاسوب) أو اللمس المزدوج (هاتف)
sceneElement?.addEventListener("dblclick", (event) => {
  castGroundSpellAt(event.clientX, event.clientY);
});

sceneElement?.addEventListener("pointerdown", (event) => {
  if (event.pointerType === "mouse") return;
  sceneDownX = event.clientX;
  sceneDownY = event.clientY;
  sceneDownTime = performance.now();
});

sceneElement?.addEventListener("pointerup", (event) => {
  if (event.pointerType === "mouse") return;
  const now = performance.now();
  const pressDuration = now - sceneDownTime;
  const dragDist = Math.hypot(event.clientX - sceneDownX, event.clientY - sceneDownY);
  if (pressDuration > 320 || dragDist > 16) return;

  if (now - lastSceneTapTime <= 380 && Math.hypot(event.clientX - lastSceneTapX, event.clientY - lastSceneTapY) <= 32) {
    lastSceneTapTime = 0;
    castGroundSpellAt(event.clientX, event.clientY);
    return;
  }
  lastSceneTapTime = now;
  lastSceneTapX = event.clientX;
  lastSceneTapY = event.clientY;
});

// زر الكاميرا المخصص للهاتف والحاسوب للتبديل بين الزوايا الست
cameraBtn?.addEventListener("click", () => {
  soundEngine.unlock();
  soundEngine.play("uiTap");
  const isOpen = cameraStrip?.hidden === false;
  setCameraStripOpen(!isOpen);
});

for (const chip of camChips) {
  chip.addEventListener("click", () => {
    const preset = chip.dataset.focus;
    if (!isFocusPresetValue(preset)) return;
    soundEngine.unlock();
    soundEngine.play("uiTap");
    selectFocus(preset);
  });
}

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

tutorialSkipBtn?.addEventListener("click", () => {
  soundEngine.unlock();
  soundEngine.play("uiTap");
  closeTutorialModal();
});

tutorialModal?.addEventListener("click", (event) => {
  if (event.target === tutorialModal) {
    closeTutorialModal();
  }
});

tutorialReplayBtn?.addEventListener("click", () => {
  soundEngine.play("uiTap");
  openTutorialModal();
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

// تغيير جودة الرسوم مع رسالة تأكيد واضحة قبل إعادة تشغيل المرحلة
for (const btn of qualityButtons) {
  btn.addEventListener("click", () => {
    const q = btn.dataset.quality;
    if (q !== "auto" && q !== "low" && q !== "medium" && q !== "high") return;
    soundEngine.play("uiTap");
    const currentChoice = readQualityChoice();
    pendingQualityChoice = q === currentChoice ? null : q;
    renderModalContents();
  });
}

qualityConfirmApplyBtn?.addEventListener("click", () => {
  if (!pendingQualityChoice) return;
  soundEngine.play("uiTap");
  persistQuality(pendingQualityChoice);
  // إزالة معامل quality من الرابط إن وُجد لكي يُعتمد اختيار اللاعب الجديد
  try {
    const url = new URL(window.location.href);
    url.searchParams.delete("quality");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // تجاهل بيئات التصفح المقيدة.
  }
  syncStageUrl();
  window.location.reload();
});

qualityConfirmCancelBtn?.addEventListener("click", () => {
  soundEngine.play("uiTap");
  pendingQualityChoice = null;
  renderModalContents();
});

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
  syncCameraChips();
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
    if (cardTooltip?.hidden === false) {
      closeCardTooltip();
      return;
    }
    if (tutorialModal?.hidden === false) {
      closeTutorialModal();
      return;
    }
    if (commandModal?.hidden === false) {
      closeCommandModal();
    } else {
      openCommandModal("campaign");
    }
    return;
  }

  if (commandModal?.hidden === false || resultModal?.hidden === false || tutorialModal?.hidden === false) return;

  if (event.code.startsWith("Digit")) {
    const index = Number(event.code.slice(5)) - 1;
    const archetype = MONSTER_ARCHETYPES[index];
    if (archetype && engine) {
      event.preventDefault();
      closeCardTooltip();
      engine.summonMonster(archetype);
    }
    return;
  }

  if (event.code === "KeyQ" && engine) {
    event.preventDefault();
    closeCardTooltip();
    activeSpellForGroundCast = "abyssalMeteor";
    engine.castSpell("abyssalMeteor");
  } else if (event.code === "KeyW" && engine) {
    event.preventDefault();
    closeCardTooltip();
    activeSpellForGroundCast = "darkHaste";
    engine.castSpell("darkHaste");
  } else if (event.code === "KeyE" && engine) {
    event.preventDefault();
    closeCardTooltip();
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
    syncCameraChips();
    syncStageUrl();
    engine.replayCamera();
  } else if (event.code === "KeyB") {
    event.preventDefault();
    setBot(!currentBot);
  } else if (event.code === "KeyN") {
    // حصر اختصار تجاوز المرحلة في وضع المطور فقط (?debug=1)
    if (!isDebugMode) return;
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
