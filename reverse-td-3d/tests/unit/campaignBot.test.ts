import { describe, expect, it } from "vitest";
import { balanceConfig, type GameModeId } from "../../src/config/balance";
import { runSeededBotMatch } from "../../src/gameplay/bot";
import { BattleSimulation } from "../../src/gameplay/simulation";

describe("Stage 3 BattleSimulation & Seeded TacticalDarkBot across all 10 levels + Endless", () => {
  it("seeded bot wins all 10 campaign levels deterministically including Boss encounters", () => {
    const sim = new BattleSimulation(741_932, balanceConfig);
    const levels: readonly Exclude<GameModeId, "endless">[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const summaries = levels.map((lvl) => runSeededBotMatch(sim, lvl, 741_932 + lvl * 17));

    for (const summary of summaries) {
      expect(summary.outcome, `Level ${String(summary.mode)} failed: ${JSON.stringify(summary)}`).toBe("victory");
      expect(summary.stars).toBeGreaterThanOrEqual(1);
      expect(summary.towersDestroyed).toBeGreaterThanOrEqual(1);
    }

    // المستويات 4 و 7 و 9 و 10 تتضمن مواجهات زعماء
    expect(summaries[3]?.bossesDefeated).toBeGreaterThanOrEqual(1);
    expect(summaries[6]?.bossesDefeated).toBeGreaterThanOrEqual(1);
    expect(summaries[9]?.bossesDefeated).toBeGreaterThanOrEqual(1);
  });

  it("is 100% deterministic for identical seeds and supports Endless Mode wave progression", () => {
    const simA = new BattleSimulation(741_932, balanceConfig);
    const simB = new BattleSimulation(741_932, balanceConfig);

    const runA = runSeededBotMatch(simA, 4, 9001);
    const runB = runSeededBotMatch(simB, 4, 9001);
    expect(runA).toEqual(runB);

    const endlessSim = new BattleSimulation(741_932, balanceConfig);
    const endlessRun = runSeededBotMatch(endlessSim, "endless", 9001, 220);
    expect(endlessRun.endlessWave).toBeGreaterThanOrEqual(2);
    expect(endlessRun.score).toBeGreaterThan(2500);
  });

  it("enforces mana costs, cooldowns, explicit spell target coordinates, and timeout defeat", () => {
    const sim = new BattleSimulation(741_932, balanceConfig);
    sim.reset(1);

    expect(sim.summonMonster("imp")).toBe(true);
    // فترة التهدئة الفورية تمنع الاستدعاء المزدوج في نفس اللحظة
    expect(sim.summonMonster("imp")).toBe(false);

    expect(sim.castSpell("abyssalMeteor", -16, -8)).toBe(true);
    expect(sim.castSpell("abyssalMeteor", -16, -8)).toBe(false);

    // ترك الوقت ينفد دون أي هجوم يؤدي إلى الهزيمة عند انتهاء المؤقت
    const passiveSim = new BattleSimulation(741_932, balanceConfig);
    passiveSim.reset(1);
    for (let i = 0; i < 120; i++) {
      passiveSim.step(1);
    }
    expect(passiveSim.outcome).toBe("defeat");
    expect(passiveSim.stars).toBe(0);
  });
});
