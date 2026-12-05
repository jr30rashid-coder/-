export const SAVE_STORAGE_KEY = "rtd3d.save";
export const CURRENT_SAVE_VERSION = 2;
export const MAX_UPGRADE_TIER = 5;

export type UpgradeTrackId = "mana" | "vitality" | "power" | "sorcery";

export const UPGRADE_TRACK_IDS: readonly UpgradeTrackId[] = ["mana", "vitality", "power", "sorcery"];

export type AchievementId =
  | "first_breach"
  | "tower_crusher"
  | "boss_slayer"
  | "three_star_tactician"
  | "legion_master"
  | "arch_sorcerer"
  | "citadel_conqueror"
  | "endless_vanguard";

export const ACHIEVEMENT_IDS: readonly AchievementId[] = [
  "first_breach",
  "tower_crusher",
  "boss_slayer",
  "three_star_tactician",
  "legion_master",
  "arch_sorcerer",
  "citadel_conqueror",
  "endless_vanguard"
];

export interface UpgradeTiers {
  mana: number;
  vitality: number;
  power: number;
  sorcery: number;
}

export interface UpgradeModifiers {
  startingManaBonus: number;
  manaRegenMultiplier: number;
  monsterHpMultiplier: number;
  monsterArmorBonus: number;
  monsterDamageMultiplier: number;
  spellPowerMultiplier: number;
  spellCooldownMultiplier: number;
}

export interface LifetimeStats {
  victories: number;
  towersDestroyed: number;
  bossesDefeated: number;
  spellsCast: number;
  monstersSummoned: number;
}

export interface PlayerSettings {
  muted: boolean;
  volume: number;
}

export interface SaveDataV2 {
  version: 2;
  unlockedLevel: number;
  levelStars: Record<string, 0 | 1 | 2 | 3>;
  bestEndlessWave: number;
  bestEndlessScore: number;
  darkEssence: number;
  upgrades: UpgradeTiers;
  stats: LifetimeStats;
  achievements: AchievementId[];
  settings: PlayerSettings;
}

export interface AchievementProgress {
  id: AchievementId;
  unlocked: boolean;
  current: number;
  target: number;
}

export interface MatchCompletionReport {
  mode: number | "endless";
  victory: boolean;
  stars: 0 | 1 | 2 | 3;
  endlessWave: number;
  score: number;
  towersDestroyed: number;
  bossesDefeated: number;
  spellsCast: number;
  monstersSummoned: number;
}

export const DEFAULT_UPGRADE_MODIFIERS: UpgradeModifiers = {
  startingManaBonus: 0,
  manaRegenMultiplier: 1,
  monsterHpMultiplier: 1,
  monsterArmorBonus: 0,
  monsterDamageMultiplier: 1,
  spellPowerMultiplier: 1,
  spellCooldownMultiplier: 1
};

export function createDefaultSave(): SaveDataV2 {
  const levelStars: Record<string, 0 | 1 | 2 | 3> = {};
  for (let level = 1; level <= 10; level++) {
    levelStars[String(level)] = 0;
  }
  return {
    version: CURRENT_SAVE_VERSION,
    unlockedLevel: 1,
    levelStars,
    bestEndlessWave: 0,
    bestEndlessScore: 0,
    darkEssence: 120,
    upgrades: {
      mana: 0,
      vitality: 0,
      power: 0,
      sorcery: 0
    },
    stats: {
      victories: 0,
      towersDestroyed: 0,
      bossesDefeated: 0,
      spellsCast: 0,
      monstersSummoned: 0
    },
    achievements: [],
    settings: {
      muted: false,
      volume: 0.75
    }
  };
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

function sanitizeStars(value: unknown): 0 | 1 | 2 | 3 {
  const n = clampInt(value, 0, 3, 0);
  return n as 0 | 1 | 2 | 3;
}

export function migrateSaveData(raw: unknown): SaveDataV2 {
  const base = createDefaultSave();
  if (typeof raw !== "object" || raw === null) return base;
  const record = raw as Record<string, unknown>;

  // دعم الترقية من مخطط v1 القديم (حيث كانت العملة تسمى essence والنجوم مصفوفة أو كائنًا جزئيًا)
  const rawVersion = record.version;
  if (rawVersion !== 1 && rawVersion !== 2) {
    return base;
  }

  base.unlockedLevel = clampInt(record.unlockedLevel, 1, 10, 1);
  base.bestEndlessWave = clampInt(record.bestEndlessWave, 0, 9999, 0);
  base.bestEndlessScore = clampInt(record.bestEndlessScore, 0, 999_999_999, 0);

  const essenceSource = rawVersion === 1 ? (record.essence ?? record.darkEssence) : record.darkEssence;
  base.darkEssence = clampInt(essenceSource, 0, 9_999_999, base.darkEssence);

  if (Array.isArray(record.levelStars)) {
    for (let i = 0; i < Math.min(10, record.levelStars.length); i++) {
      base.levelStars[String(i + 1)] = sanitizeStars(record.levelStars[i]);
    }
  } else if (typeof record.levelStars === "object" && record.levelStars !== null) {
    const starsObj = record.levelStars as Record<string, unknown>;
    for (let level = 1; level <= 10; level++) {
      base.levelStars[String(level)] = sanitizeStars(starsObj[String(level)]);
    }
  }

  if (typeof record.upgrades === "object" && record.upgrades !== null) {
    const upg = record.upgrades as Record<string, unknown>;
    base.upgrades = {
      mana: clampInt(upg.mana, 0, MAX_UPGRADE_TIER, 0),
      vitality: clampInt(upg.vitality, 0, MAX_UPGRADE_TIER, 0),
      power: clampInt(upg.power, 0, MAX_UPGRADE_TIER, 0),
      sorcery: clampInt(upg.sorcery, 0, MAX_UPGRADE_TIER, 0)
    };
  }

  if (typeof record.stats === "object" && record.stats !== null) {
    const st = record.stats as Record<string, unknown>;
    base.stats = {
      victories: clampInt(st.victories, 0, 9_999_999, 0),
      towersDestroyed: clampInt(st.towersDestroyed, 0, 9_999_999, 0),
      bossesDefeated: clampInt(st.bossesDefeated, 0, 9_999_999, 0),
      spellsCast: clampInt(st.spellsCast, 0, 9_999_999, 0),
      monstersSummoned: clampInt(st.monstersSummoned, 0, 9_999_999, 0)
    };
  }

  if (Array.isArray(record.achievements)) {
    const valid = new Set<string>(ACHIEVEMENT_IDS);
    const unique = new Set<AchievementId>();
    for (const item of record.achievements) {
      if (typeof item === "string" && valid.has(item)) {
        unique.add(item as AchievementId);
      }
    }
    base.achievements = [...unique];
  }

  if (typeof record.settings === "object" && record.settings !== null) {
    const cfg = record.settings as Record<string, unknown>;
    base.settings = {
      muted: Boolean(cfg.muted),
      volume:
        typeof cfg.volume === "number" && Number.isFinite(cfg.volume) ? Math.max(0, Math.min(1, cfg.volume)) : 0.75
    };
  }

  return base;
}

export function getUpgradeCost(currentTier: number): number {
  if (currentTier >= MAX_UPGRADE_TIER) return 0;
  return 75 + currentTier * 65;
}

export function computeUpgradeModifiers(tiers: UpgradeTiers): UpgradeModifiers {
  return {
    startingManaBonus: tiers.mana * 18,
    manaRegenMultiplier: 1 + tiers.mana * 0.07,
    monsterHpMultiplier: 1 + tiers.vitality * 0.08,
    monsterArmorBonus: tiers.vitality * 1.5,
    monsterDamageMultiplier: 1 + tiers.power * 0.08,
    spellPowerMultiplier: 1 + tiers.sorcery * 0.1,
    spellCooldownMultiplier: Math.max(0.68, 1 - tiers.sorcery * 0.05)
  };
}

export function computeEssenceReward(report: MatchCompletionReport): number {
  if (report.mode === "endless") {
    return Math.max(15, report.endlessWave * 28 + report.towersDestroyed * 6 + report.bossesDefeated * 35);
  }
  const base = report.victory ? 55 + report.mode * 12 + report.stars * 22 : 16 + report.towersDestroyed * 5;
  return base + report.bossesDefeated * 30;
}

export function evaluateAchievements(data: SaveDataV2): AchievementProgress[] {
  let threeStarCount = 0;
  for (let level = 1; level <= 10; level++) {
    if ((data.levelStars[String(level)] ?? 0) === 3) threeStarCount++;
  }
  const level10Cleared = (data.levelStars["10"] ?? 0) > 0 ? 1 : 0;
  const unlockedSet = new Set<AchievementId>(data.achievements);

  const checks: { id: AchievementId; current: number; target: number }[] = [
    { id: "first_breach", current: data.stats.victories, target: 1 },
    { id: "tower_crusher", current: data.stats.towersDestroyed, target: 10 },
    { id: "boss_slayer", current: data.stats.bossesDefeated, target: 1 },
    { id: "three_star_tactician", current: threeStarCount, target: 3 },
    { id: "legion_master", current: data.stats.monstersSummoned, target: 50 },
    { id: "arch_sorcerer", current: data.stats.spellsCast, target: 15 },
    { id: "citadel_conqueror", current: level10Cleared, target: 1 },
    { id: "endless_vanguard", current: data.bestEndlessWave, target: 3 }
  ];

  return checks.map((entry) => ({
    id: entry.id,
    unlocked: unlockedSet.has(entry.id) || entry.current >= entry.target,
    current: Math.min(entry.current, entry.target),
    target: entry.target
  }));
}

export class SaveStore {
  private data: SaveDataV2;
  private readonly storage: Pick<Storage, "getItem" | "setItem"> | null;

  constructor(storage: Pick<Storage, "getItem" | "setItem"> | null) {
    this.storage = storage;
    this.data = this.load();
  }

  get state(): Readonly<SaveDataV2> {
    return this.data;
  }

  get modifiers(): UpgradeModifiers {
    return computeUpgradeModifiers(this.data.upgrades);
  }

  purchaseUpgrade(track: UpgradeTrackId): boolean {
    const tier = this.data.upgrades[track];
    if (tier >= MAX_UPGRADE_TIER) return false;
    const cost = getUpgradeCost(tier);
    if (this.data.darkEssence < cost) return false;
    this.data.darkEssence -= cost;
    this.data.upgrades[track] = tier + 1;
    this.persist();
    return true;
  }

  grantBonusEssence(amount: number): void {
    if (amount <= 0 || !Number.isFinite(amount)) return;
    this.data.darkEssence = Math.min(9_999_999, this.data.darkEssence + Math.floor(amount));
    this.persist();
  }

  setMuted(muted: boolean): void {
    this.data.settings.muted = muted;
    this.persist();
  }

  setVolume(volume: number): void {
    this.data.settings.volume = Math.max(0, Math.min(1, volume));
    this.persist();
  }

  recordMatch(report: MatchCompletionReport): { earnedEssence: number; newlyUnlocked: AchievementId[] } {
    const earnedEssence = computeEssenceReward(report);
    this.data.darkEssence = Math.min(9_999_999, this.data.darkEssence + earnedEssence);

    this.data.stats.towersDestroyed += Math.max(0, report.towersDestroyed);
    this.data.stats.bossesDefeated += Math.max(0, report.bossesDefeated);
    this.data.stats.spellsCast += Math.max(0, report.spellsCast);
    this.data.stats.monstersSummoned += Math.max(0, report.monstersSummoned);

    if (report.mode === "endless") {
      if (report.endlessWave > this.data.bestEndlessWave) {
        this.data.bestEndlessWave = report.endlessWave;
      }
      if (report.score > this.data.bestEndlessScore) {
        this.data.bestEndlessScore = report.score;
      }
    } else if (report.victory) {
      this.data.stats.victories += 1;
      const key = String(report.mode);
      const prevStars = this.data.levelStars[key] ?? 0;
      if (report.stars > prevStars) {
        this.data.levelStars[key] = report.stars;
      }
      if (report.mode >= this.data.unlockedLevel && report.mode < 10) {
        this.data.unlockedLevel = report.mode + 1;
      }
    }

    const before = new Set<AchievementId>(this.data.achievements);
    const evaluated = evaluateAchievements(this.data);
    const newlyUnlocked: AchievementId[] = [];
    for (const item of evaluated) {
      if (item.unlocked && !before.has(item.id)) {
        before.add(item.id);
        newlyUnlocked.push(item.id);
      }
    }
    this.data.achievements = [...before];
    this.persist();
    return { earnedEssence, newlyUnlocked };
  }

  private load(): SaveDataV2 {
    try {
      const rawText = this.storage?.getItem(SAVE_STORAGE_KEY) ?? null;
      if (!rawText) return createDefaultSave();
      const parsed: unknown = JSON.parse(rawText);
      const migrated = migrateSaveData(parsed);
      return migrated;
    } catch {
      return createDefaultSave();
    }
  }

  private persist(): void {
    try {
      this.storage?.setItem(SAVE_STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // تجاهل أخطاء امتلاء أو حظر التخزين المحلي دون تعطيل اللعب.
    }
  }
}
