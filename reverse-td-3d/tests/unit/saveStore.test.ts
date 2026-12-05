import { describe, expect, it } from "vitest";
import { BattleSimulation } from "../../src/gameplay/simulation";
import {
  computeUpgradeModifiers,
  CURRENT_SAVE_VERSION,
  evaluateAchievements,
  getUpgradeCost,
  MAX_UPGRADE_TIER,
  migrateSaveData,
  SAVE_STORAGE_KEY,
  SaveStore
} from "../../src/save/SaveStore";

class MemoryStorage implements Storage {
  private readonly map = new Map<string, string>();

  get length(): number {
    return this.map.size;
  }

  clear(): void {
    this.map.clear();
  }

  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

describe("Stage 4 SaveStore, schema migration, upgrades, and achievements", () => {
  it("migrates v1 payloads (array or object stars) safely and falls back cleanly on corrupted storage", () => {
    const migrated = migrateSaveData({
      version: 1,
      essence: 240,
      levelStars: [3, 9, 2],
      bestEndlessWave: 6,
      settings: { muted: true, volume: 0.6 }
    });
    expect(migrated.version).toBe(CURRENT_SAVE_VERSION);
    expect(migrated.darkEssence).toBe(240);
    expect(migrated.levelStars["1"]).toBe(3);
    expect(migrated.levelStars["2"]).toBe(3);
    expect(migrated.levelStars["3"]).toBe(2);
    expect(migrated.bestEndlessWave).toBe(6);
    expect(migrated.settings.muted).toBe(true);

    const unknownVersion = migrateSaveData({ version: 99 });
    expect(unknownVersion.version).toBe(CURRENT_SAVE_VERSION);
    expect(unknownVersion.darkEssence).toBe(120);

    const storage = new MemoryStorage();
    storage.setItem(SAVE_STORAGE_KEY, "{broken-json");
    const store = new SaveStore(storage);
    expect(store.state.version).toBe(CURRENT_SAVE_VERSION);
    expect(store.state.darkEssence).toBe(120);
  });

  it("records campaign & endless matches, awards essence, unlocks achievements, and persists upgrades", () => {
    const storage = new MemoryStorage();
    const store = new SaveStore(storage);

    const res1 = store.recordMatch({
      mode: 1,
      victory: true,
      stars: 3,
      endlessWave: 0,
      score: 4200,
      towersDestroyed: 4,
      bossesDefeated: 0,
      spellsCast: 5,
      monstersSummoned: 18
    });
    expect(res1.earnedEssence).toBeGreaterThan(80);
    expect(res1.newlyUnlocked).toContain("first_breach");

    for (let lvl = 2; lvl <= 10; lvl++) {
      store.recordMatch({
        mode: lvl,
        victory: true,
        stars: 3,
        endlessWave: 0,
        score: 6000,
        towersDestroyed: 3,
        bossesDefeated: lvl === 4 || lvl === 10 ? 1 : 0,
        spellsCast: 3,
        monstersSummoned: 15
      });
    }

    store.recordMatch({
      mode: "endless",
      victory: false,
      stars: 0,
      endlessWave: 6,
      score: 140000,
      towersDestroyed: 5,
      bossesDefeated: 1,
      spellsCast: 6,
      monstersSummoned: 30
    });

    const evaluated = evaluateAchievements(store.state);
    expect(evaluated.find((a) => a.id === "citadel_conqueror")?.unlocked).toBe(true);
    expect(evaluated.find((a) => a.id === "three_star_tactician")?.unlocked).toBe(true);
    expect(evaluated.find((a) => a.id === "endless_vanguard")?.unlocked).toBe(true);

    for (let i = 0; i < MAX_UPGRADE_TIER; i++) {
      expect(store.purchaseUpgrade("power")).toBe(true);
    }
    expect(store.purchaseUpgrade("power")).toBe(false);
    expect(getUpgradeCost(MAX_UPGRADE_TIER)).toBe(0);

    store.grantBonusEssence(50);
    store.setMuted(true);
    store.setVolume(0.45);

    const reloaded = new SaveStore(storage);
    expect(reloaded.state.upgrades.power).toBe(MAX_UPGRADE_TIER);
    expect(reloaded.state.settings.muted).toBe(true);
    expect(reloaded.state.settings.volume).toBeCloseTo(0.45, 3);
  });

  it("applies UpgradeModifiers directly inside BattleSimulation", () => {
    const baseSim = new BattleSimulation(4242);
    baseSim.reset(1);

    const upgradedMods = computeUpgradeModifiers({
      mana: 4,
      vitality: 3,
      power: 3,
      sorcery: 4
    });
    const upSim = new BattleSimulation(4242);
    upSim.setUpgradeModifiers(upgradedMods);
    upSim.reset(1);

    expect(upSim.mana).toBeGreaterThan(baseSim.mana);
    expect(upSim.manaRegenPerSec).toBeGreaterThan(baseSim.manaRegenPerSec);
    expect(baseSim.summonMonster("imp")).toBe(true);
    expect(upSim.summonMonster("imp")).toBe(true);
    expect(upSim.monsters[0]?.maxHp).toBeGreaterThan(baseSim.monsters[0]?.maxHp ?? 0);
    expect(upSim.monsters[0]?.damage).toBeGreaterThan(baseSim.monsters[0]?.damage ?? 0);

    expect(baseSim.castSpell("abyssalMeteor", 0, 0)).toBe(true);
    expect(upSim.castSpell("abyssalMeteor", 0, 0)).toBe(true);
    expect(upSim.spellCooldowns.abyssalMeteor).toBeLessThan(baseSim.spellCooldowns.abyssalMeteor);
  });
});
