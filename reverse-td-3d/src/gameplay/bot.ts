import type { MonsterArchetype } from "../entities/poseMath";
import { SeededRng } from "../utils/rng";
import type { BattleSimulation } from "./simulation";

export class TacticalDarkBot {
  private readonly rng: SeededRng;
  private decisionCooldown = 0;

  constructor(seed: number) {
    this.rng = new SeededRng((seed ^ 0x5f3759df) >>> 0);
  }

  update(sim: BattleSimulation, dt: number): void {
    if (sim.outcome !== "playing") return;
    this.decisionCooldown -= dt;
    if (this.decisionCooldown > 0) return;
    this.decisionCooldown = 0.2;

    const activeMonsters = sim.activeMonsterCount;
    const boss = sim.activeBoss;

    // 1) التعاويذ التكتيكية عند توفر حشد نشط أو وجود زعيم/برج خطير
    if (sim.canCastSpell("abyssalMeteor") && (boss !== null || sim.activeTowerCount > 0 || sim.gateHp > 0)) {
      if (activeMonsters >= 2 || sim.mana >= 135) {
        sim.castSpell("abyssalMeteor");
        return;
      }
    }

    if (sim.canCastSpell("necroticNova") && activeMonsters >= 2 && sim.activeDefenderCount >= 2) {
      let woundedAllies = 0;
      for (const m of sim.monsters) {
        if (m.active && m.hp < m.maxHp * 0.82) woundedAllies++;
      }
      if (woundedAllies >= 1 || boss !== null) {
        sim.castSpell("necroticNova");
        return;
      }
    }

    if (sim.canCastSpell("darkHaste") && activeMonsters >= 4) {
      sim.castSpell("darkHaste");
      return;
    }

    // 2) تشكيل الموجة الهجومية المتوازنة: دبابة حصار في المقدمة + سيد أرواح للدعم + غرغول وعفاريت للالتفاف
    const behemoths = sim.countMonstersOfType("behemoth");
    const juggernauts = sim.countMonstersOfType("juggernaut");
    const necromancers = sim.countMonstersOfType("necromancer");
    const gargoyles = sim.countMonstersOfType("gargoyle");

    const desired: MonsterArchetype = this.chooseNextMonster(sim, behemoths, juggernauts, necromancers, gargoyles);

    if (sim.canSummon(desired)) {
      sim.summonMonster(desired);
    }
  }

  private chooseNextMonster(
    sim: BattleSimulation,
    behemoths: number,
    juggernauts: number,
    necromancers: number,
    gargoyles: number
  ): MonsterArchetype {
    const behemothCost = sim.balance.monsters.behemoth.manaCost;
    const tanks = behemoths + juggernauts;

    // تأمين خط جبهة مدرع أولًا لامتصاص نيران الأبراج والزعماء
    if (behemoths === 0 && sim.countMonstersOfType("behemoth") < sim.balance.monsters.behemoth.poolCap) {
      if (sim.mana >= behemothCost || tanks === 0) {
        return "behemoth";
      }
    }

    if (tanks < 2 && juggernauts < sim.balance.monsters.juggernaut.poolCap) {
      return "juggernaut";
    }

    // إلحاق سيد أرواح لمنح هالة الدرع والسرعة والرمي بعيد المدى
    if (necromancers < 2 && tanks >= 1) {
      return "necromancer";
    }

    // تعزيز القوة الجوية لتجاوز المتاريس وتدمير الأبراج بسرعة
    if (gargoyles < 3) {
      return "gargoyle";
    }

    const roll = this.rng.next();
    if (roll < 0.34 && behemoths < sim.balance.monsters.behemoth.poolCap) return "behemoth";
    if (roll < 0.65 && juggernauts < sim.balance.monsters.juggernaut.poolCap) return "juggernaut";
    return "imp";
  }
}

export interface BotLevelRunSummary {
  mode: BattleSimulation["mode"];
  outcome: BattleSimulation["outcome"];
  elapsedSeconds: number;
  stars: 0 | 1 | 2 | 3;
  endlessWave: number;
  score: number;
  towersDestroyed: number;
  bossesDefeated: number;
}

export function runSeededBotMatch(
  sim: BattleSimulation,
  mode: BattleSimulation["mode"],
  botSeed: number,
  maxSimulatedSeconds = 240
): BotLevelRunSummary {
  sim.reset(mode);
  const bot = new TacticalDarkBot(botSeed);
  const stepDt = sim.balance.simulation.fixedStepSeconds;
  const maxTicks = Math.ceil(maxSimulatedSeconds / stepDt);

  for (let tick = 0; tick < maxTicks && sim.outcome === "playing"; tick++) {
    bot.update(sim, stepDt);
    sim.step(stepDt);
  }

  return {
    mode,
    outcome: sim.outcome,
    elapsedSeconds: Math.round(sim.elapsedSeconds * 100) / 100,
    stars: sim.stars,
    endlessWave: sim.endlessWave,
    score: sim.score,
    towersDestroyed: sim.towersDestroyed,
    bossesDefeated: sim.bossesDefeated
  };
}
