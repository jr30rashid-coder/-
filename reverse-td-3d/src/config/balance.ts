import type { MonsterArchetype, PaladinRank, TowerArchetype } from "../entities/poseMath";

export const SPELL_IDS = ["abyssalMeteor", "darkHaste", "necroticNova"] as const;
export type SpellId = (typeof SPELL_IDS)[number];

export const BOSS_IDS = ["inquisitorSolaris", "archmageAethel", "highKingAurelius"] as const;
export type BossId = (typeof BOSS_IDS)[number];

export type GameModeId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | "endless";

export interface NavGridBalance {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  cellSize: number;
  roadHalfWidth: number;
  roadCost: number;
  offRoadCost: number;
  towerBlockRadius: number;
  barricadeBlockRadius: number;
}

export interface SimulationCoreBalance {
  fixedStepSeconds: number;
  maxMonstersActive: number;
  maxDefendersActive: number;
  maxProjectilesActive: number;
  maxSpellEffectsActive: number;
  portalSpawnX: number;
  gateX: number;
  keepX: number;
  unitSeparationRadius: number;
  unitSeparationForce: number;
  projectileSpeed: number;
}

export interface EconomyBalance {
  towerDestroyManaBonus: number;
  defenderKillManaBonus: number;
  bossKillManaBonus: number;
  barricadeDestroyManaBonus: number;
  gateBreachManaBonus: number;
  maxManaCap: number;
}

export interface StarRatingBalance {
  twoStarRemainingTimeRatio: number;
  threeStarRemainingTimeRatio: number;
}

export interface MonsterBalanceSpec {
  archetype: MonsterArchetype;
  manaCost: number;
  cooldownSeconds: number;
  maxHp: number;
  armor: number;
  moveSpeed: number;
  attackRange: number;
  attackInterval: number;
  damage: number;
  structureMultiplier: number;
  cleaveRadius: number;
  flying: boolean;
  auraRadius: number;
  auraArmorBonus: number;
  auraSpeedMultiplier: number;
  poolCap: number;
}

export interface SpellBalanceSpec {
  id: SpellId;
  manaCost: number;
  cooldownSeconds: number;
  radius: number;
  damage: number;
  allyHeal: number;
  durationSeconds: number;
  speedMultiplier: number;
  attackSpeedMultiplier: number;
  bonusArmor: number;
  enemySlowMultiplier: number;
}

export interface TowerBalanceSpec {
  archetype: TowerArchetype;
  maxHp: number;
  armor: number;
  range: number;
  fireInterval: number;
  damage: number;
  aoeRadius: number;
  slowFactor: number;
  slowDuration: number;
  antiAir: boolean;
}

export interface PaladinBalanceSpec {
  rank: PaladinRank;
  maxHp: number;
  armor: number;
  moveSpeed: number;
  aggroRange: number;
  attackRange: number;
  attackInterval: number;
  damage: number;
  cleaveRadius: number;
}

export interface BossBalanceSpec {
  id: BossId;
  visualRank: PaladinRank;
  scale: number;
  maxHp: number;
  armor: number;
  moveSpeed: number;
  aggroRange: number;
  attackRange: number;
  attackInterval: number;
  damage: number;
  cleaveRadius: number;
  abilityCooldown: number;
  abilityRadius: number;
  abilityDamage: number;
  rallyHeal: number;
}

export interface TowerSlotPlacement {
  slotIndex: 0 | 1 | 2 | 3;
  archetype: TowerArchetype;
  x: number;
  side: -1 | 1;
  zOffset: number;
}

export interface LevelTowerSetup {
  slotIndex: 0 | 1 | 2 | 3;
  hpMultiplier: number;
  damageMultiplier: number;
}

export interface LevelBarricadeSetup {
  x: number;
  zOffset: number;
  maxHp: number;
}

export interface GarrisonWaveSetup {
  triggerTimeSeconds: number;
  units: readonly PaladinRank[];
}

export interface CampaignLevelBalance {
  level: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;
  code: string;
  startingMana: number;
  manaRegenPerSec: number;
  timeLimitSeconds: number;
  gateHp: number;
  keepHp: number;
  towers: readonly LevelTowerSetup[];
  barricades: readonly LevelBarricadeSetup[];
  waves: readonly GarrisonWaveSetup[];
  boss: BossId | null;
  bossSpawnTimeSeconds: number;
}

export interface EndlessBalance {
  startingMana: number;
  manaRegenPerSec: number;
  initialTimeSeconds: number;
  stageTimeBonusSeconds: number;
  maxTimeCapSeconds: number;
  stageManaBonus: number;
  baseGateHp: number;
  baseKeepHp: number;
  hpGrowthPerWave: number;
  damageGrowthPerWave: number;
  reinforcementIntervalSeconds: number;
  bossEveryNWaves: number;
  scorePerDamage: number;
  scorePerTower: number;
  scorePerBoss: number;
  scorePerWaveClear: number;
}

export interface BalanceConfig {
  simulation: SimulationCoreBalance;
  navGrid: NavGridBalance;
  economy: EconomyBalance;
  stars: StarRatingBalance;
  towerSlots: readonly TowerSlotPlacement[];
  monsters: Readonly<Record<MonsterArchetype, MonsterBalanceSpec>>;
  spells: Readonly<Record<SpellId, SpellBalanceSpec>>;
  towers: Readonly<Record<TowerArchetype, TowerBalanceSpec>>;
  paladins: Readonly<Record<PaladinRank, PaladinBalanceSpec>>;
  bosses: Readonly<Record<BossId, BossBalanceSpec>>;
  levels: readonly CampaignLevelBalance[];
  endless: EndlessBalance;
}

export interface BalanceValidationResult {
  valid: boolean;
  errors: string[];
}

export const balanceConfig: BalanceConfig = {
  simulation: {
    fixedStepSeconds: 0.05,
    maxMonstersActive: 22,
    maxDefendersActive: 14,
    maxProjectilesActive: 36,
    maxSpellEffectsActive: 10,
    portalSpawnX: -72,
    gateX: 51,
    keepX: 62,
    unitSeparationRadius: 2.1,
    unitSeparationForce: 3.4,
    projectileSpeed: 28
  },
  navGrid: {
    minX: -78,
    maxX: 66,
    minZ: -24,
    maxZ: 24,
    cellSize: 3,
    roadHalfWidth: 4.5,
    roadCost: 1,
    offRoadCost: 1.65,
    towerBlockRadius: 4.1,
    barricadeBlockRadius: 2.7
  },
  economy: {
    towerDestroyManaBonus: 42,
    defenderKillManaBonus: 14,
    bossKillManaBonus: 85,
    barricadeDestroyManaBonus: 16,
    gateBreachManaBonus: 55,
    maxManaCap: 420
  },
  stars: {
    twoStarRemainingTimeRatio: 0.22,
    threeStarRemainingTimeRatio: 0.4
  },
  towerSlots: [
    { slotIndex: 0, archetype: "ballista", x: -16, side: -1, zOffset: -11.4 },
    { slotIndex: 1, archetype: "pyre", x: 0, side: 1, zOffset: 11.4 },
    { slotIndex: 2, archetype: "arcanum", x: 15, side: -1, zOffset: -11.4 },
    { slotIndex: 3, archetype: "bastion", x: 26, side: 1, zOffset: 11.4 }
  ],
  monsters: {
    imp: {
      archetype: "imp",
      manaCost: 24,
      cooldownSeconds: 0.75,
      maxHp: 155,
      armor: 2,
      moveSpeed: 9.4,
      attackRange: 2.5,
      attackInterval: 0.68,
      damage: 28,
      structureMultiplier: 1.05,
      cleaveRadius: 0,
      flying: false,
      auraRadius: 0,
      auraArmorBonus: 0,
      auraSpeedMultiplier: 1,
      poolCap: 6
    },
    gargoyle: {
      archetype: "gargoyle",
      manaCost: 38,
      cooldownSeconds: 1.35,
      maxHp: 245,
      armor: 5,
      moveSpeed: 8.6,
      attackRange: 3.1,
      attackInterval: 0.88,
      damage: 42,
      structureMultiplier: 1.35,
      cleaveRadius: 0,
      flying: true,
      auraRadius: 0,
      auraArmorBonus: 0,
      auraSpeedMultiplier: 1,
      poolCap: 5
    },
    juggernaut: {
      archetype: "juggernaut",
      manaCost: 54,
      cooldownSeconds: 1.9,
      maxHp: 520,
      armor: 11,
      moveSpeed: 6.2,
      attackRange: 3,
      attackInterval: 1.05,
      damage: 68,
      structureMultiplier: 1.25,
      cleaveRadius: 3.2,
      flying: false,
      auraRadius: 0,
      auraArmorBonus: 0,
      auraSpeedMultiplier: 1,
      poolCap: 5
    },
    necromancer: {
      archetype: "necromancer",
      manaCost: 48,
      cooldownSeconds: 2.1,
      maxHp: 280,
      armor: 4,
      moveSpeed: 6.5,
      attackRange: 13.5,
      attackInterval: 1.15,
      damage: 54,
      structureMultiplier: 1.15,
      cleaveRadius: 2.4,
      flying: false,
      auraRadius: 11.5,
      auraArmorBonus: 6,
      auraSpeedMultiplier: 1.16,
      poolCap: 3
    },
    behemoth: {
      archetype: "behemoth",
      manaCost: 82,
      cooldownSeconds: 3.1,
      maxHp: 980,
      armor: 16,
      moveSpeed: 5.1,
      attackRange: 3.6,
      attackInterval: 1.28,
      damage: 112,
      structureMultiplier: 1.75,
      cleaveRadius: 4,
      flying: false,
      auraRadius: 0,
      auraArmorBonus: 0,
      auraSpeedMultiplier: 1,
      poolCap: 3
    }
  },
  spells: {
    abyssalMeteor: {
      id: "abyssalMeteor",
      manaCost: 62,
      cooldownSeconds: 7.5,
      radius: 9.5,
      damage: 310,
      allyHeal: 0,
      durationSeconds: 2.2,
      speedMultiplier: 1,
      attackSpeedMultiplier: 1,
      bonusArmor: 0,
      enemySlowMultiplier: 0.45
    },
    darkHaste: {
      id: "darkHaste",
      manaCost: 46,
      cooldownSeconds: 8.5,
      radius: 26,
      damage: 0,
      allyHeal: 55,
      durationSeconds: 5.5,
      speedMultiplier: 1.42,
      attackSpeedMultiplier: 1.38,
      bonusArmor: 6,
      enemySlowMultiplier: 1
    },
    necroticNova: {
      id: "necroticNova",
      manaCost: 54,
      cooldownSeconds: 8,
      radius: 11.5,
      damage: 185,
      allyHeal: 145,
      durationSeconds: 4,
      speedMultiplier: 1,
      attackSpeedMultiplier: 1,
      bonusArmor: 0,
      enemySlowMultiplier: 0.58
    }
  },
  towers: {
    ballista: {
      archetype: "ballista",
      maxHp: 620,
      armor: 6,
      range: 24,
      fireInterval: 1.18,
      damage: 46,
      aoeRadius: 0,
      slowFactor: 1,
      slowDuration: 0,
      antiAir: true
    },
    pyre: {
      archetype: "pyre",
      maxHp: 690,
      armor: 8,
      range: 21,
      fireInterval: 1.55,
      damage: 54,
      aoeRadius: 4.5,
      slowFactor: 1,
      slowDuration: 0,
      antiAir: false
    },
    arcanum: {
      archetype: "arcanum",
      maxHp: 650,
      armor: 7,
      range: 25,
      fireInterval: 1.28,
      damage: 42,
      aoeRadius: 2.8,
      slowFactor: 0.66,
      slowDuration: 2.2,
      antiAir: true
    },
    bastion: {
      archetype: "bastion",
      maxHp: 840,
      armor: 11,
      range: 22.5,
      fireInterval: 1.85,
      damage: 70,
      aoeRadius: 5.2,
      slowFactor: 1,
      slowDuration: 0,
      antiAir: false
    }
  },
  paladins: {
    vanguard: {
      rank: "vanguard",
      maxHp: 210,
      armor: 5,
      moveSpeed: 5.4,
      aggroRange: 18,
      attackRange: 2.5,
      attackInterval: 1.05,
      damage: 26,
      cleaveRadius: 0
    },
    templar: {
      rank: "templar",
      maxHp: 320,
      armor: 9,
      moveSpeed: 4.9,
      aggroRange: 19,
      attackRange: 3,
      attackInterval: 1.15,
      damage: 38,
      cleaveRadius: 2.4
    },
    archmarshal: {
      rank: "archmarshal",
      maxHp: 460,
      armor: 12,
      moveSpeed: 4.6,
      aggroRange: 20,
      attackRange: 3.1,
      attackInterval: 1.22,
      damage: 52,
      cleaveRadius: 3.1
    }
  },
  bosses: {
    inquisitorSolaris: {
      id: "inquisitorSolaris",
      visualRank: "templar",
      scale: 1.68,
      maxHp: 1150,
      armor: 12,
      moveSpeed: 4.5,
      aggroRange: 24,
      attackRange: 3.6,
      attackInterval: 1.12,
      damage: 66,
      cleaveRadius: 3.8,
      abilityCooldown: 6.5,
      abilityRadius: 7.5,
      abilityDamage: 95,
      rallyHeal: 65
    },
    archmageAethel: {
      id: "archmageAethel",
      visualRank: "archmarshal",
      scale: 1.76,
      maxHp: 1420,
      armor: 13,
      moveSpeed: 4.4,
      aggroRange: 26,
      attackRange: 9.5,
      attackInterval: 1.2,
      damage: 74,
      cleaveRadius: 4.2,
      abilityCooldown: 6,
      abilityRadius: 8.5,
      abilityDamage: 115,
      rallyHeal: 85
    },
    highKingAurelius: {
      id: "highKingAurelius",
      visualRank: "archmarshal",
      scale: 1.92,
      maxHp: 1850,
      armor: 16,
      moveSpeed: 4.3,
      aggroRange: 28,
      attackRange: 4,
      attackInterval: 1.15,
      damage: 88,
      cleaveRadius: 4.6,
      abilityCooldown: 5.8,
      abilityRadius: 9,
      abilityDamage: 130,
      rallyHeal: 110
    }
  },
  levels: [
    {
      level: 1,
      code: "outskirts-watch",
      startingMana: 185,
      manaRegenPerSec: 16.5,
      timeLimitSeconds: 95,
      gateHp: 680,
      keepHp: 1180,
      towers: [
        { slotIndex: 0, hpMultiplier: 0.78, damageMultiplier: 0.75 },
        { slotIndex: 2, hpMultiplier: 0.78, damageMultiplier: 0.75 }
      ],
      barricades: [],
      waves: [
        { triggerTimeSeconds: 1.5, units: ["vanguard", "vanguard"] },
        { triggerTimeSeconds: 15, units: ["vanguard", "templar"] }
      ],
      boss: null,
      bossSpawnTimeSeconds: 0
    },
    {
      level: 2,
      code: "ember-crossing",
      startingMana: 195,
      manaRegenPerSec: 17.5,
      timeLimitSeconds: 100,
      gateHp: 820,
      keepHp: 1380,
      towers: [
        { slotIndex: 0, hpMultiplier: 0.86, damageMultiplier: 0.82 },
        { slotIndex: 1, hpMultiplier: 0.86, damageMultiplier: 0.82 }
      ],
      barricades: [{ x: -8, zOffset: 0, maxHp: 320 }],
      waves: [
        { triggerTimeSeconds: 1.5, units: ["vanguard", "vanguard", "templar"] },
        { triggerTimeSeconds: 16, units: ["vanguard", "templar"] }
      ],
      boss: null,
      bossSpawnTimeSeconds: 0
    },
    {
      level: 3,
      code: "arcane-causeway",
      startingMana: 210,
      manaRegenPerSec: 18.5,
      timeLimitSeconds: 110,
      gateHp: 960,
      keepHp: 1620,
      towers: [
        { slotIndex: 0, hpMultiplier: 0.92, damageMultiplier: 0.88 },
        { slotIndex: 1, hpMultiplier: 0.92, damageMultiplier: 0.88 },
        { slotIndex: 2, hpMultiplier: 0.92, damageMultiplier: 0.88 }
      ],
      barricades: [{ x: 6, zOffset: 0.4, maxHp: 380 }],
      waves: [
        { triggerTimeSeconds: 1.5, units: ["vanguard", "templar", "templar"] },
        { triggerTimeSeconds: 17, units: ["templar", "archmarshal"] }
      ],
      boss: null,
      bossSpawnTimeSeconds: 0
    },
    {
      level: 4,
      code: "solaris-tribunal",
      startingMana: 235,
      manaRegenPerSec: 20.5,
      timeLimitSeconds: 120,
      gateHp: 1120,
      keepHp: 1850,
      towers: [
        { slotIndex: 0, hpMultiplier: 0.98, damageMultiplier: 0.92 },
        { slotIndex: 1, hpMultiplier: 0.98, damageMultiplier: 0.92 },
        { slotIndex: 2, hpMultiplier: 0.98, damageMultiplier: 0.92 }
      ],
      barricades: [
        { x: -22, zOffset: -0.6, maxHp: 390 },
        { x: 8, zOffset: 0.8, maxHp: 420 }
      ],
      waves: [
        { triggerTimeSeconds: 1.5, units: ["vanguard", "templar", "templar"] },
        { triggerTimeSeconds: 18, units: ["vanguard", "templar", "archmarshal"] }
      ],
      boss: "inquisitorSolaris",
      bossSpawnTimeSeconds: 8
    },
    {
      level: 5,
      code: "iron-bastion-line",
      startingMana: 245,
      manaRegenPerSec: 21.5,
      timeLimitSeconds: 125,
      gateHp: 1280,
      keepHp: 2100,
      towers: [
        { slotIndex: 0, hpMultiplier: 1.02, damageMultiplier: 0.95 },
        { slotIndex: 1, hpMultiplier: 1.02, damageMultiplier: 0.95 },
        { slotIndex: 2, hpMultiplier: 1.02, damageMultiplier: 0.95 },
        { slotIndex: 3, hpMultiplier: 1, damageMultiplier: 0.94 }
      ],
      barricades: [{ x: -4, zOffset: 0, maxHp: 460 }],
      waves: [
        { triggerTimeSeconds: 1.5, units: ["vanguard", "vanguard", "templar", "archmarshal"] },
        { triggerTimeSeconds: 18, units: ["templar", "templar", "archmarshal"] }
      ],
      boss: null,
      bossSpawnTimeSeconds: 0
    },
    {
      level: 6,
      code: "twin-chokepoint",
      startingMana: 255,
      manaRegenPerSec: 22.5,
      timeLimitSeconds: 130,
      gateHp: 1420,
      keepHp: 2350,
      towers: [
        { slotIndex: 0, hpMultiplier: 1.08, damageMultiplier: 1 },
        { slotIndex: 1, hpMultiplier: 1.08, damageMultiplier: 1 },
        { slotIndex: 2, hpMultiplier: 1.08, damageMultiplier: 1 },
        { slotIndex: 3, hpMultiplier: 1.08, damageMultiplier: 1 }
      ],
      barricades: [
        { x: -24, zOffset: 0.8, maxHp: 480 },
        { x: 7, zOffset: -0.8, maxHp: 510 }
      ],
      waves: [
        { triggerTimeSeconds: 1.5, units: ["templar", "templar", "archmarshal"] },
        { triggerTimeSeconds: 17, units: ["vanguard", "templar", "archmarshal"] },
        { triggerTimeSeconds: 32, units: ["templar", "archmarshal"] }
      ],
      boss: null,
      bossSpawnTimeSeconds: 0
    },
    {
      level: 7,
      code: "aethel-sanctum",
      startingMana: 275,
      manaRegenPerSec: 24,
      timeLimitSeconds: 135,
      gateHp: 1580,
      keepHp: 2620,
      towers: [
        { slotIndex: 0, hpMultiplier: 1.14, damageMultiplier: 1.04 },
        { slotIndex: 1, hpMultiplier: 1.14, damageMultiplier: 1.04 },
        { slotIndex: 2, hpMultiplier: 1.2, damageMultiplier: 1.08 },
        { slotIndex: 3, hpMultiplier: 1.14, damageMultiplier: 1.04 }
      ],
      barricades: [
        { x: -10, zOffset: 0, maxHp: 520 },
        { x: 20, zOffset: 0.6, maxHp: 540 }
      ],
      waves: [
        { triggerTimeSeconds: 1.5, units: ["vanguard", "templar", "templar", "archmarshal"] },
        { triggerTimeSeconds: 18, units: ["templar", "archmarshal", "archmarshal"] }
      ],
      boss: "archmageAethel",
      bossSpawnTimeSeconds: 9
    },
    {
      level: 8,
      code: "sunfire-gauntlet",
      startingMana: 285,
      manaRegenPerSec: 25,
      timeLimitSeconds: 140,
      gateHp: 1720,
      keepHp: 2880,
      towers: [
        { slotIndex: 0, hpMultiplier: 1.18, damageMultiplier: 1.08 },
        { slotIndex: 1, hpMultiplier: 1.24, damageMultiplier: 1.1 },
        { slotIndex: 2, hpMultiplier: 1.18, damageMultiplier: 1.08 },
        { slotIndex: 3, hpMultiplier: 1.2, damageMultiplier: 1.08 }
      ],
      barricades: [
        { x: -26, zOffset: -0.5, maxHp: 550 },
        { x: -2, zOffset: 0.5, maxHp: 570 },
        { x: 21, zOffset: -0.4, maxHp: 590 }
      ],
      waves: [
        { triggerTimeSeconds: 1.5, units: ["templar", "templar", "archmarshal", "archmarshal"] },
        { triggerTimeSeconds: 17, units: ["vanguard", "templar", "archmarshal"] },
        { triggerTimeSeconds: 34, units: ["templar", "archmarshal", "archmarshal"] }
      ],
      boss: null,
      bossSpawnTimeSeconds: 0
    },
    {
      level: 9,
      code: "royal-bulwark",
      startingMana: 305,
      manaRegenPerSec: 26.5,
      timeLimitSeconds: 145,
      gateHp: 1880,
      keepHp: 3150,
      towers: [
        { slotIndex: 0, hpMultiplier: 1.24, damageMultiplier: 1.1 },
        { slotIndex: 1, hpMultiplier: 1.24, damageMultiplier: 1.1 },
        { slotIndex: 2, hpMultiplier: 1.24, damageMultiplier: 1.1 },
        { slotIndex: 3, hpMultiplier: 1.28, damageMultiplier: 1.12 }
      ],
      barricades: [
        { x: -18, zOffset: 0, maxHp: 610 },
        { x: 10, zOffset: 0, maxHp: 630 }
      ],
      waves: [
        { triggerTimeSeconds: 1.5, units: ["templar", "templar", "archmarshal", "archmarshal"] },
        { triggerTimeSeconds: 18, units: ["templar", "archmarshal", "archmarshal"] },
        { triggerTimeSeconds: 35, units: ["vanguard", "templar", "archmarshal"] }
      ],
      boss: "inquisitorSolaris",
      bossSpawnTimeSeconds: 10
    },
    {
      level: 10,
      code: "dawn-citadel-fall",
      startingMana: 335,
      manaRegenPerSec: 29,
      timeLimitSeconds: 155,
      gateHp: 2100,
      keepHp: 3550,
      towers: [
        { slotIndex: 0, hpMultiplier: 1.3, damageMultiplier: 1.14 },
        { slotIndex: 1, hpMultiplier: 1.3, damageMultiplier: 1.14 },
        { slotIndex: 2, hpMultiplier: 1.3, damageMultiplier: 1.14 },
        { slotIndex: 3, hpMultiplier: 1.35, damageMultiplier: 1.16 }
      ],
      barricades: [
        { x: -24, zOffset: -0.6, maxHp: 650 },
        { x: 4, zOffset: 0.6, maxHp: 670 },
        { x: 22, zOffset: 0, maxHp: 700 }
      ],
      waves: [
        { triggerTimeSeconds: 1.5, units: ["templar", "templar", "archmarshal", "archmarshal"] },
        { triggerTimeSeconds: 18, units: ["templar", "archmarshal", "archmarshal"] },
        { triggerTimeSeconds: 36, units: ["templar", "archmarshal", "archmarshal"] }
      ],
      boss: "highKingAurelius",
      bossSpawnTimeSeconds: 10
    }
  ],
  endless: {
    startingMana: 260,
    manaRegenPerSec: 24,
    initialTimeSeconds: 120,
    stageTimeBonusSeconds: 58,
    maxTimeCapSeconds: 165,
    stageManaBonus: 110,
    baseGateHp: 1150,
    baseKeepHp: 1950,
    hpGrowthPerWave: 0.22,
    damageGrowthPerWave: 0.13,
    reinforcementIntervalSeconds: 20,
    bossEveryNWaves: 2,
    scorePerDamage: 1,
    scorePerTower: 250,
    scorePerBoss: 600,
    scorePerWaveClear: 1200
  }
};

export function validateBalance(cfg: BalanceConfig = balanceConfig): BalanceValidationResult {
  const errors: string[] = [];

  if (cfg.simulation.fixedStepSeconds <= 0 || cfg.simulation.fixedStepSeconds > 0.1) {
    errors.push("fixedStepSeconds must be in (0, 0.1]");
  }
  if (cfg.navGrid.cellSize <= 0 || cfg.navGrid.maxX <= cfg.navGrid.minX || cfg.navGrid.maxZ <= cfg.navGrid.minZ) {
    errors.push("navGrid bounds and cellSize must be strictly positive");
  }
  if (
    cfg.stars.twoStarRemainingTimeRatio <= 0 ||
    cfg.stars.threeStarRemainingTimeRatio <= cfg.stars.twoStarRemainingTimeRatio ||
    cfg.stars.threeStarRemainingTimeRatio >= 1
  ) {
    errors.push("star rating thresholds must satisfy 0 < twoStar < threeStar < 1");
  }

  let totalMonsterPool = 0;
  for (const monster of Object.values(cfg.monsters)) {
    totalMonsterPool += monster.poolCap;
    if (monster.manaCost <= 0 || monster.maxHp <= 0 || monster.moveSpeed <= 0 || monster.damage <= 0) {
      errors.push(`invalid monster stats for ${monster.archetype}`);
    }
    if (monster.manaCost > cfg.economy.maxManaCap) {
      errors.push(`monster ${monster.archetype} manaCost exceeds maxManaCap`);
    }
  }
  if (totalMonsterPool < cfg.simulation.maxMonstersActive) {
    errors.push("sum of monster poolCaps must cover maxMonstersActive");
  }

  for (const spell of Object.values(cfg.spells)) {
    if (spell.manaCost <= 0 || spell.cooldownSeconds <= 0 || spell.radius <= 0) {
      errors.push(`invalid spell stats for ${spell.id}`);
    }
  }

  for (const tower of Object.values(cfg.towers)) {
    if (tower.maxHp <= 0 || tower.range <= 0 || tower.fireInterval <= 0 || tower.damage <= 0) {
      errors.push(`invalid tower stats for ${tower.archetype}`);
    }
  }

  for (const boss of Object.values(cfg.bosses)) {
    if (boss.maxHp <= 0 || boss.damage <= 0 || boss.abilityCooldown <= 0 || boss.scale <= 1) {
      errors.push(`invalid boss stats for ${boss.id}`);
    }
  }

  if (cfg.levels.length !== 10) {
    errors.push(`expected exactly 10 campaign levels, found ${cfg.levels.length}`);
  }

  let bossLevelCount = 0;
  for (let idx = 0; idx < cfg.levels.length; idx++) {
    const lvl = cfg.levels[idx];
    if (!lvl) continue;
    if (lvl.level !== idx + 1) {
      errors.push(`level index mismatch at ${idx}: got ${lvl.level}`);
    }
    if (lvl.startingMana <= 0 || lvl.manaRegenPerSec <= 0 || lvl.timeLimitSeconds < 45) {
      errors.push(`invalid mana or time budget on level ${lvl.level}`);
    }
    if (lvl.gateHp <= 0 || lvl.keepHp <= 0 || lvl.towers.length === 0) {
      errors.push(`invalid objective HP or empty towers on level ${lvl.level}`);
    }
    if (lvl.boss !== null) {
      bossLevelCount++;
      if (!(lvl.boss in cfg.bosses)) {
        errors.push(`unknown boss ${lvl.boss} on level ${lvl.level}`);
      }
    }
  }
  if (bossLevelCount < 3) {
    errors.push("campaign must feature at least 3 boss encounters across the 10 levels");
  }

  if (cfg.endless.initialTimeSeconds <= 0 || cfg.endless.bossEveryNWaves < 1 || cfg.endless.hpGrowthPerWave <= 0) {
    errors.push("invalid endless configuration");
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

export function computeStarRating(
  outcome: "playing" | "victory" | "defeat",
  elapsedSeconds: number,
  timeLimitSeconds: number,
  stars: StarRatingBalance = balanceConfig.stars
): 0 | 1 | 2 | 3 {
  if (outcome !== "victory") return 0;
  const remainingRatio = Math.max(0, (timeLimitSeconds - elapsedSeconds) / Math.max(1, timeLimitSeconds));
  if (remainingRatio >= stars.threeStarRemainingTimeRatio) return 3;
  if (remainingRatio >= stars.twoStarRemainingTimeRatio) return 2;
  return 1;
}
