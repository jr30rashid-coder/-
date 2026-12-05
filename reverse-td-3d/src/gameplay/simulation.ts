import {
  balanceConfig,
  BOSS_IDS,
  computeStarRating,
  SPELL_IDS,
  type BalanceConfig,
  type BossId,
  type CampaignLevelBalance,
  type GameModeId,
  type SpellId
} from "../config/balance";
import {
  MONSTER_ARCHETYPES,
  type ActorAnimState,
  type DamageState,
  type MonsterArchetype,
  type PaladinRank,
  type PortalState,
  type TowerArchetype
} from "../entities/poseMath";
import { SeededRng } from "../utils/rng";
import { DEFAULT_UPGRADE_MODIFIERS, type UpgradeModifiers } from "../save/SaveStore";
import { pathCenterZ, sampleTerrainHeight } from "../world/heightfield";
import { NavGrid, type NavObstacle } from "./astar";

export type MatchOutcome = "playing" | "victory" | "defeat";
export type ProjectileKind = "arrow" | "fire" | "arcane" | "cannon" | "soul" | "boss";

export interface MonsterUnit {
  readonly slotIndex: number;
  active: boolean;
  archetype: MonsterArchetype;
  x: number;
  y: number;
  z: number;
  headingY: number;
  hp: number;
  maxHp: number;
  armor: number;
  baseSpeed: number;
  attackRange: number;
  attackInterval: number;
  attackCooldown: number;
  damage: number;
  structureMultiplier: number;
  cleaveRadius: number;
  flying: boolean;
  auraRadius: number;
  auraArmorBonus: number;
  auraSpeedMultiplier: number;
  bonusArmor: number;
  speedBuffMultiplier: number;
  hasteTimer: number;
  slowTimer: number;
  slowMultiplier: number;
  hitTimer: number;
  animState: ActorAnimState;
  animTime: number;
  phaseOffset: number;
  navVersion: number;
  goalX: number;
  goalZ: number;
  readonly waypoints: Float32Array;
  waypointCount: number;
  waypointIndex: number;
}

export interface DefenderUnit {
  readonly slotIndex: number;
  active: boolean;
  isBoss: boolean;
  bossId: BossId | null;
  rank: PaladinRank;
  scale: number;
  x: number;
  y: number;
  z: number;
  homeX: number;
  homeZ: number;
  headingY: number;
  hp: number;
  maxHp: number;
  armor: number;
  moveSpeed: number;
  aggroRange: number;
  attackRange: number;
  attackInterval: number;
  attackCooldown: number;
  damage: number;
  cleaveRadius: number;
  abilityCooldown: number;
  abilityTimer: number;
  abilityRadius: number;
  abilityDamage: number;
  rallyHeal: number;
  slowTimer: number;
  slowMultiplier: number;
  hitTimer: number;
  animState: ActorAnimState;
  animTime: number;
  phaseOffset: number;
}

export interface TowerCombatState {
  readonly slotIndex: 0 | 1 | 2 | 3;
  readonly archetype: TowerArchetype;
  readonly x: number;
  readonly z: number;
  active: boolean;
  hp: number;
  maxHp: number;
  armor: number;
  range: number;
  fireInterval: number;
  cooldownLeft: number;
  damage: number;
  aoeRadius: number;
  slowFactor: number;
  slowDuration: number;
  antiAir: boolean;
  slowTimer: number;
  slowMultiplier: number;
  aimYaw: number;
  damageState: DamageState;
}

export interface BarricadeState {
  active: boolean;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
}

export interface ProjectileSlot {
  active: boolean;
  kind: ProjectileKind;
  fromHorde: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  targetX: number;
  targetZ: number;
  damage: number;
  aoeRadius: number;
  slowFactor: number;
  slowDuration: number;
  ttl: number;
}

export interface SpellEffectSlot {
  active: boolean;
  spellId: SpellId;
  x: number;
  z: number;
  radius: number;
  elapsed: number;
  duration: number;
}

const MAX_BARRICADES = 4;
const MAX_WAVES_TRACKED = 8;

export function hpRatioToDamageState(hp: number, maxHp: number): DamageState {
  if (hp <= 0 || maxHp <= 0) return "destroyed";
  const ratio = hp / maxHp;
  if (ratio > 0.72) return "intact";
  if (ratio > 0.36) return "damaged";
  return "critical";
}

function reduceByArmor(rawDamage: number, armor: number): number {
  const effectiveArmor = Math.max(0, armor);
  return Math.max(2, rawDamage * (100 / (100 + effectiveArmor * 3.5)));
}

export class BattleSimulation {
  readonly balance: BalanceConfig;
  readonly navGrid: NavGrid;
  readonly monsters: readonly MonsterUnit[];
  readonly defenders: readonly DefenderUnit[];
  readonly towers: readonly TowerCombatState[];
  readonly barricades: readonly BarricadeState[];
  readonly projectiles: readonly ProjectileSlot[];
  readonly spellEffects: readonly SpellEffectSlot[];
  readonly unitCooldowns: Record<MonsterArchetype, number>;
  readonly spellCooldowns: Record<SpellId, number>;

  private readonly baseSeed: number;
  private rng: SeededRng;
  private readonly obstacleScratch: NavObstacle[];
  private readonly waveTriggered: Uint8Array;
  private accumulator = 0;
  private upgrades: UpgradeModifiers = { ...DEFAULT_UPGRADE_MODIFIERS };

  mode: GameModeId = 1;
  outcome: MatchOutcome = "playing";
  elapsedSeconds = 0;
  timeLimitSeconds = 105;
  mana = 190;
  manaRegenPerSec = 17;
  gateHp = 420;
  gateMaxHp = 420;
  keepHp = 780;
  keepMaxHp = 780;
  stars: 0 | 1 | 2 | 3 = 0;
  endlessWave = 1;
  score = 0;
  portalSurgeTimer = 0;

  totalMonstersSummoned = 0;
  towersDestroyed = 0;
  defendersDefeated = 0;
  bossesDefeated = 0;
  spellsCast = 0;

  private bossPending: BossId | null = null;
  private bossSpawnTime = 0;
  private bossSpawnedThisStage = false;
  private endlessReinforceTimer = 0;

  constructor(seed: number, balance: BalanceConfig = balanceConfig) {
    this.baseSeed = seed;
    this.balance = balance;
    this.rng = new SeededRng(seed);
    this.navGrid = new NavGrid(balance.navGrid);

    const monsters: MonsterUnit[] = [];
    for (let i = 0; i < balance.simulation.maxMonstersActive; i++) {
      monsters.push({
        slotIndex: i,
        active: false,
        archetype: "imp",
        x: 0,
        y: 0,
        z: 0,
        headingY: Math.PI / 2,
        hp: 0,
        maxHp: 1,
        armor: 0,
        baseSpeed: 6,
        attackRange: 2.5,
        attackInterval: 1,
        attackCooldown: 0,
        damage: 10,
        structureMultiplier: 1,
        cleaveRadius: 0,
        flying: false,
        auraRadius: 0,
        auraArmorBonus: 0,
        auraSpeedMultiplier: 1,
        bonusArmor: 0,
        speedBuffMultiplier: 1,
        hasteTimer: 0,
        slowTimer: 0,
        slowMultiplier: 1,
        hitTimer: 0,
        animState: "idle",
        animTime: 0,
        phaseOffset: i * 0.71,
        navVersion: 0,
        goalX: 0,
        goalZ: 0,
        waypoints: new Float32Array(96),
        waypointCount: 0,
        waypointIndex: 0
      });
    }
    this.monsters = monsters;

    const defenders: DefenderUnit[] = [];
    for (let i = 0; i < balance.simulation.maxDefendersActive; i++) {
      defenders.push({
        slotIndex: i,
        active: false,
        isBoss: false,
        bossId: null,
        rank: "vanguard",
        scale: 1,
        x: 0,
        y: 0,
        z: 0,
        homeX: 36,
        homeZ: 0,
        headingY: -Math.PI / 2,
        hp: 0,
        maxHp: 1,
        armor: 0,
        moveSpeed: 5,
        aggroRange: 18,
        attackRange: 2.5,
        attackInterval: 1,
        attackCooldown: 0,
        damage: 20,
        cleaveRadius: 0,
        abilityCooldown: 6,
        abilityTimer: 3,
        abilityRadius: 7,
        abilityDamage: 80,
        rallyHeal: 50,
        slowTimer: 0,
        slowMultiplier: 1,
        hitTimer: 0,
        animState: "idle",
        animTime: 0,
        phaseOffset: i * 0.83
      });
    }
    this.defenders = defenders;

    this.towers = balance.towerSlots.map((slot) => ({
      slotIndex: slot.slotIndex,
      archetype: slot.archetype,
      x: slot.x,
      z: pathCenterZ(slot.x) + slot.zOffset,
      active: false,
      hp: 0,
      maxHp: 1,
      armor: 5,
      range: 22,
      fireInterval: 1.5,
      cooldownLeft: 0,
      damage: 40,
      aoeRadius: 0,
      slowFactor: 1,
      slowDuration: 0,
      antiAir: true,
      slowTimer: 0,
      slowMultiplier: 1,
      aimYaw: slot.side < 0 ? -0.35 : Math.PI + 0.35,
      damageState: "destroyed"
    }));

    const barricades: BarricadeState[] = [];
    for (let i = 0; i < MAX_BARRICADES; i++) {
      barricades.push({ active: false, x: 0, z: 0, hp: 0, maxHp: 1 });
    }
    this.barricades = barricades;

    const projectiles: ProjectileSlot[] = [];
    for (let i = 0; i < balance.simulation.maxProjectilesActive; i++) {
      projectiles.push({
        active: false,
        kind: "arrow",
        fromHorde: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        targetX: 0,
        targetZ: 0,
        damage: 0,
        aoeRadius: 0,
        slowFactor: 1,
        slowDuration: 0,
        ttl: 0
      });
    }
    this.projectiles = projectiles;

    const spellEffects: SpellEffectSlot[] = [];
    for (let i = 0; i < balance.simulation.maxSpellEffectsActive; i++) {
      spellEffects.push({
        active: false,
        spellId: "abyssalMeteor",
        x: 0,
        z: 0,
        radius: 8,
        elapsed: 0,
        duration: 1.2
      });
    }
    this.spellEffects = spellEffects;

    this.obstacleScratch = Array.from({ length: 12 }, () => ({ x: 0, z: 0, radius: 0 }));
    this.waveTriggered = new Uint8Array(MAX_WAVES_TRACKED);
    this.unitCooldowns = { imp: 0, gargoyle: 0, juggernaut: 0, necromancer: 0, behemoth: 0 };
    this.spellCooldowns = { abyssalMeteor: 0, darkHaste: 0, necroticNova: 0 };

    this.reset(1);
  }

  setUpgradeModifiers(modifiers: UpgradeModifiers): void {
    this.upgrades = { ...modifiers };
  }

  reset(mode: GameModeId, seedSalt = 0): void {
    this.mode = mode;
    const modeSalt = mode === "endless" ? 9999 : mode * 733;
    this.rng = new SeededRng((this.baseSeed ^ modeSalt ^ seedSalt) >>> 0);
    this.accumulator = 0;
    this.outcome = "playing";
    this.elapsedSeconds = 0;
    this.stars = 0;
    this.endlessWave = 1;
    this.score = 0;
    this.portalSurgeTimer = 1.2;
    this.totalMonstersSummoned = 0;
    this.towersDestroyed = 0;
    this.defendersDefeated = 0;
    this.bossesDefeated = 0;
    this.spellsCast = 0;
    this.waveTriggered.fill(0);

    for (const key of MONSTER_ARCHETYPES) this.unitCooldowns[key] = 0;
    for (const spell of SPELL_IDS) this.spellCooldowns[spell] = 0;
    for (const m of this.monsters) m.active = false;
    for (const d of this.defenders) d.active = false;
    for (const p of this.projectiles) p.active = false;
    for (const s of this.spellEffects) s.active = false;
    for (const b of this.barricades) b.active = false;
    for (const t of this.towers) {
      t.active = false;
      t.hp = 0;
      t.damageState = "destroyed";
    }

    if (mode === "endless") {
      this.setupEndlessStage(1, true);
    } else {
      const levelSpec = this.getCampaignLevel(mode);
      this.mana = Math.min(this.balance.economy.maxManaCap, levelSpec.startingMana + this.upgrades.startingManaBonus);
      this.manaRegenPerSec = levelSpec.manaRegenPerSec * this.upgrades.manaRegenMultiplier;
      this.timeLimitSeconds = levelSpec.timeLimitSeconds;
      this.gateHp = levelSpec.gateHp;
      this.gateMaxHp = levelSpec.gateHp;
      this.keepHp = levelSpec.keepHp;
      this.keepMaxHp = levelSpec.keepHp;
      this.bossPending = levelSpec.boss;
      this.bossSpawnTime = levelSpec.bossSpawnTimeSeconds;
      this.bossSpawnedThisStage = false;

      for (const tSetup of levelSpec.towers) {
        const tower = this.towers[tSetup.slotIndex];
        if (!tower) continue;
        const baseSpec = this.balance.towers[tower.archetype];
        tower.active = true;
        tower.maxHp = Math.round(baseSpec.maxHp * tSetup.hpMultiplier);
        tower.hp = tower.maxHp;
        tower.armor = baseSpec.armor;
        tower.range = baseSpec.range;
        tower.fireInterval = baseSpec.fireInterval;
        tower.cooldownLeft = this.rng.range(0.15, 0.75);
        tower.damage = Math.round(baseSpec.damage * tSetup.damageMultiplier);
        tower.aoeRadius = baseSpec.aoeRadius;
        tower.slowFactor = baseSpec.slowFactor;
        tower.slowDuration = baseSpec.slowDuration;
        tower.antiAir = baseSpec.antiAir;
        tower.slowTimer = 0;
        tower.slowMultiplier = 1;
        tower.damageState = "intact";
      }

      for (let i = 0; i < levelSpec.barricades.length && i < this.barricades.length; i++) {
        const barSetup = levelSpec.barricades[i];
        const bar = this.barricades[i];
        if (!barSetup || !bar) continue;
        bar.active = true;
        bar.x = barSetup.x;
        bar.z = pathCenterZ(barSetup.x) + barSetup.zOffset;
        bar.maxHp = barSetup.maxHp;
        bar.hp = barSetup.maxHp;
      }

      this.rebuildNavObstacles();
    }
  }

  get remainingSeconds(): number {
    return Math.max(0, this.timeLimitSeconds - this.elapsedSeconds);
  }

  get citadelDamageState(): DamageState {
    return hpRatioToDamageState(this.keepHp, this.keepMaxHp);
  }

  get portalState(): PortalState {
    if (this.outcome === "defeat") return "dormant";
    if (this.portalSurgeTimer > 0) return "surging";
    if (this.mana >= 80) return "awakening";
    return "unstable";
  }

  get activeMonsterCount(): number {
    let count = 0;
    for (const m of this.monsters) if (m.active) count++;
    return count;
  }

  get activeDefenderCount(): number {
    let count = 0;
    for (const d of this.defenders) if (d.active) count++;
    return count;
  }

  get activeTowerCount(): number {
    let count = 0;
    for (const t of this.towers) if (t.active && t.hp > 0) count++;
    return count;
  }

  get activeBoss(): DefenderUnit | null {
    for (const d of this.defenders) {
      if (d.active && d.isBoss && d.hp > 0) return d;
    }
    return null;
  }

  countMonstersOfType(archetype: MonsterArchetype): number {
    let count = 0;
    for (const m of this.monsters) {
      if (m.active && m.archetype === archetype) count++;
    }
    return count;
  }

  canSummon(archetype: MonsterArchetype): boolean {
    if (this.outcome !== "playing") return false;
    const spec = this.balance.monsters[archetype];
    if (this.mana < spec.manaCost || this.unitCooldowns[archetype] > 0) return false;
    if (this.countMonstersOfType(archetype) >= spec.poolCap) return false;
    return this.activeMonsterCount < this.balance.simulation.maxMonstersActive;
  }

  summonMonster(archetype: MonsterArchetype): boolean {
    if (!this.canSummon(archetype)) return false;
    const slot = this.monsters.find((m) => !m.active);
    if (!slot) return false;

    const spec = this.balance.monsters[archetype];
    this.mana -= spec.manaCost;
    this.unitCooldowns[archetype] = spec.cooldownSeconds;
    this.portalSurgeTimer = 1.4;
    this.totalMonstersSummoned++;

    const spawnX = this.balance.simulation.portalSpawnX + this.rng.range(-1.2, 1.4);
    const spawnZ = pathCenterZ(spawnX) + this.rng.range(-2.6, 2.6);
    const groundY = sampleTerrainHeight(spawnX, spawnZ, this.baseSeed);

    slot.active = true;
    slot.archetype = archetype;
    slot.x = spawnX;
    slot.z = spawnZ;
    slot.y = groundY + (spec.flying ? 1.45 : 0);
    slot.headingY = Math.PI / 2;
    slot.maxHp = Math.round(spec.maxHp * this.upgrades.monsterHpMultiplier);
    slot.hp = slot.maxHp;
    slot.armor = spec.armor + this.upgrades.monsterArmorBonus;
    slot.baseSpeed = spec.moveSpeed;
    slot.attackRange = spec.attackRange;
    slot.attackInterval = spec.attackInterval;
    slot.attackCooldown = 0.15;
    slot.damage = Math.round(spec.damage * this.upgrades.monsterDamageMultiplier);
    slot.structureMultiplier = spec.structureMultiplier;
    slot.cleaveRadius = spec.cleaveRadius;
    slot.flying = spec.flying;
    slot.auraRadius = spec.auraRadius;
    slot.auraArmorBonus = spec.auraArmorBonus;
    slot.auraSpeedMultiplier = spec.auraSpeedMultiplier;
    slot.bonusArmor = 0;
    slot.speedBuffMultiplier = 1;
    slot.hasteTimer = 0;
    slot.slowTimer = 0;
    slot.slowMultiplier = 1;
    slot.hitTimer = 0;
    slot.animState = "march";
    slot.animTime = 0;
    slot.navVersion = -1;
    slot.waypointCount = 0;
    slot.waypointIndex = 0;

    return true;
  }

  canCastSpell(spellId: SpellId): boolean {
    if (this.outcome !== "playing") return false;
    const spec = this.balance.spells[spellId];
    return this.mana >= spec.manaCost && this.spellCooldowns[spellId] <= 0;
  }

  castSpell(spellId: SpellId, targetX?: number, targetZ?: number): boolean {
    if (!this.canCastSpell(spellId)) return false;
    const spec = this.balance.spells[spellId];
    const spellDmg = spec.damage * this.upgrades.spellPowerMultiplier;
    const spellHeal = spec.allyHeal * this.upgrades.spellPowerMultiplier;
    this.mana -= spec.manaCost;
    this.spellCooldowns[spellId] = spec.cooldownSeconds * this.upgrades.spellCooldownMultiplier;
    this.portalSurgeTimer = 1.6;
    this.spellsCast++;

    let cx = targetX;
    let cz = targetZ;
    if (cx === undefined || cz === undefined) {
      const auto = this.pickBestSpellPoint(spellId);
      cx = auto.x;
      cz = auto.z;
    }

    this.spawnSpellEffect(spellId, cx, cz, spec.radius, Math.max(1.1, Math.min(2.2, spec.durationSeconds)));

    if (spellId === "abyssalMeteor") {
      const rSq = spec.radius * spec.radius;
      for (const d of this.defenders) {
        if (!d.active || d.hp <= 0) continue;
        const distSq = (d.x - cx) * (d.x - cx) + (d.z - cz) * (d.z - cz);
        if (distSq <= rSq) {
          this.damageDefender(d, spellDmg);
          d.slowTimer = Math.max(d.slowTimer, spec.durationSeconds);
          d.slowMultiplier = Math.min(d.slowMultiplier, spec.enemySlowMultiplier);
        }
      }
      for (const t of this.towers) {
        if (!t.active || t.hp <= 0) continue;
        const distSq = (t.x - cx) * (t.x - cx) + (t.z - cz) * (t.z - cz);
        if (distSq <= (spec.radius + 2.4) * (spec.radius + 2.4)) {
          this.damageTower(t, spellDmg * 1.15);
          t.slowTimer = Math.max(t.slowTimer, spec.durationSeconds);
          t.slowMultiplier = spec.enemySlowMultiplier;
        }
      }
      for (const b of this.barricades) {
        if (!b.active || b.hp <= 0) continue;
        const distSq = (b.x - cx) * (b.x - cx) + (b.z - cz) * (b.z - cz);
        if (distSq <= rSq) {
          this.damageBarricade(b, spellDmg * 1.4);
        }
      }
      const gateZ = pathCenterZ(this.balance.simulation.gateX);
      if (
        this.gateHp > 0 &&
        (this.balance.simulation.gateX - cx) * (this.balance.simulation.gateX - cx) + (gateZ - cz) * (gateZ - cz) <= rSq
      ) {
        this.damageGate(spellDmg * 0.85);
      }
      const keepZ = pathCenterZ(this.balance.simulation.keepX);
      if (
        this.gateHp <= 0 &&
        this.keepHp > 0 &&
        (this.balance.simulation.keepX - cx) * (this.balance.simulation.keepX - cx) + (keepZ - cz) * (keepZ - cz) <=
          (spec.radius + 4) * (spec.radius + 4)
      ) {
        this.damageKeep(spellDmg * 0.75);
      }
    } else if (spellId === "darkHaste") {
      for (const m of this.monsters) {
        if (!m.active || m.hp <= 0) continue;
        m.hasteTimer = Math.max(m.hasteTimer, spec.durationSeconds);
        m.hp = Math.min(m.maxHp, m.hp + spellHeal);
      }
    } else {
      // necroticNova: استنزاف الأعداء وتبطيئهم وعلاج الوحوش القريبة
      const rSq = spec.radius * spec.radius;
      for (const m of this.monsters) {
        if (!m.active || m.hp <= 0) continue;
        const distSq = (m.x - cx) * (m.x - cx) + (m.z - cz) * (m.z - cz);
        if (distSq <= rSq * 1.35) {
          m.hp = Math.min(m.maxHp, m.hp + spellHeal);
          m.slowTimer = 0;
          m.slowMultiplier = 1;
        }
      }
      for (const d of this.defenders) {
        if (!d.active || d.hp <= 0) continue;
        const distSq = (d.x - cx) * (d.x - cx) + (d.z - cz) * (d.z - cz);
        if (distSq <= rSq) {
          this.damageDefender(d, spellDmg);
          d.slowTimer = Math.max(d.slowTimer, spec.durationSeconds);
          d.slowMultiplier = spec.enemySlowMultiplier;
        }
      }
      for (const t of this.towers) {
        if (!t.active || t.hp <= 0) continue;
        const distSq = (t.x - cx) * (t.x - cx) + (t.z - cz) * (t.z - cz);
        if (distSq <= (spec.radius + 2.5) * (spec.radius + 2.5)) {
          this.damageTower(t, spellDmg * 0.75);
          t.slowTimer = Math.max(t.slowTimer, spec.durationSeconds);
          t.slowMultiplier = spec.enemySlowMultiplier;
        }
      }
    }

    return true;
  }

  step(deltaSeconds: number): void {
    if (this.outcome !== "playing") {
      this.stepVisualTimersOnly(Math.max(0, Math.min(deltaSeconds, 0.1)));
      return;
    }

    const clamped = Math.max(0, Math.min(deltaSeconds, 2.5));
    this.accumulator += clamped;
    const fixed = this.balance.simulation.fixedStepSeconds;

    while (this.accumulator >= fixed) {
      this.accumulator -= fixed;
      this.stepFixed(fixed);
      if ((this.outcome as MatchOutcome) !== "playing") break;
    }
  }

  private stepVisualTimersOnly(dt: number): void {
    this.portalSurgeTimer = Math.max(0, this.portalSurgeTimer - dt);
    for (const s of this.spellEffects) {
      if (!s.active) continue;
      s.elapsed += dt;
      if (s.elapsed >= s.duration) s.active = false;
    }
    for (const m of this.monsters) {
      if (m.active) {
        m.animState = "idle";
        m.animTime += dt;
      }
    }
    for (const d of this.defenders) {
      if (d.active) {
        d.animState = "idle";
        d.animTime += dt;
      }
    }
  }

  private stepFixed(dt: number): void {
    this.elapsedSeconds += dt;
    this.portalSurgeTimer = Math.max(0, this.portalSurgeTimer - dt);
    this.mana = Math.min(this.balance.economy.maxManaCap, this.mana + this.manaRegenPerSec * dt);

    for (const key of MONSTER_ARCHETYPES) {
      this.unitCooldowns[key] = Math.max(0, this.unitCooldowns[key] - dt);
    }
    for (const spell of SPELL_IDS) {
      this.spellCooldowns[spell] = Math.max(0, this.spellCooldowns[spell] - dt);
    }
    for (const s of this.spellEffects) {
      if (!s.active) continue;
      s.elapsed += dt;
      if (s.elapsed >= s.duration) s.active = false;
    }

    this.processWaveSpawns(dt);
    this.updateMonsterAuras();
    this.updateMonsters(dt);
    this.updateDefenders(dt);
    this.updateTowers(dt);
    this.updateProjectiles(dt);

    if (this.keepHp <= 0) {
      if (this.mode === "endless") {
        this.advanceEndlessWave();
      } else {
        this.outcome = "victory";
        this.stars = computeStarRating("victory", this.elapsedSeconds, this.timeLimitSeconds, this.balance.stars);
      }
      return;
    }

    if (this.elapsedSeconds >= this.timeLimitSeconds) {
      this.outcome = "defeat";
      this.stars = 0;
    }
  }

  private processWaveSpawns(dt: number): void {
    if (this.mode === "endless") {
      this.endlessReinforceTimer -= dt;
      if (this.endlessReinforceTimer <= 0) {
        this.endlessReinforceTimer = this.balance.endless.reinforcementIntervalSeconds;
        const scale = 1 + (this.endlessWave - 1) * this.balance.endless.hpGrowthPerWave;
        const dmgScale = 1 + (this.endlessWave - 1) * this.balance.endless.damageGrowthPerWave;
        this.spawnDefender("vanguard", scale, dmgScale);
        this.spawnDefender(this.endlessWave >= 2 ? "templar" : "vanguard", scale, dmgScale);
        if (this.endlessWave >= 3) {
          this.spawnDefender("archmarshal", scale, dmgScale);
        }
      }
      if (!this.bossSpawnedThisStage && this.bossPending && this.elapsedSeconds >= this.bossSpawnTime) {
        const scale = 1 + (this.endlessWave - 1) * (this.balance.endless.hpGrowthPerWave * 0.85);
        const dmgScale = 1 + (this.endlessWave - 1) * (this.balance.endless.damageGrowthPerWave * 0.85);
        if (this.spawnBoss(this.bossPending, scale, dmgScale)) {
          this.bossSpawnedThisStage = true;
        }
      }
      return;
    }

    const levelSpec = this.getCampaignLevel(this.mode);
    for (let i = 0; i < levelSpec.waves.length && i < MAX_WAVES_TRACKED; i++) {
      if (this.waveTriggered[i] !== 0) continue;
      const wave = levelSpec.waves[i];
      if (!wave) continue;
      if (this.elapsedSeconds >= wave.triggerTimeSeconds) {
        this.waveTriggered[i] = 1;
        for (const rank of wave.units) {
          this.spawnDefender(rank, 1, 1);
        }
      }
    }

    if (!this.bossSpawnedThisStage && this.bossPending && this.elapsedSeconds >= this.bossSpawnTime) {
      if (this.spawnBoss(this.bossPending, 1, 1)) {
        this.bossSpawnedThisStage = true;
      }
    }
  }

  private updateMonsterAuras(): void {
    for (const m of this.monsters) {
      if (!m.active) continue;
      const hasteActive = m.hasteTimer > 0;
      const hasteSpec = this.balance.spells.darkHaste;
      m.bonusArmor = hasteActive ? hasteSpec.bonusArmor : 0;
      m.speedBuffMultiplier = hasteActive ? hasteSpec.speedMultiplier : 1;
    }

    for (const caster of this.monsters) {
      if (!caster.active || caster.auraRadius <= 0) continue;
      const rSq = caster.auraRadius * caster.auraRadius;
      for (const ally of this.monsters) {
        if (!ally.active) continue;
        const dSq = (ally.x - caster.x) * (ally.x - caster.x) + (ally.z - caster.z) * (ally.z - caster.z);
        if (dSq <= rSq) {
          ally.bonusArmor = Math.max(
            ally.bonusArmor,
            caster.auraArmorBonus + (ally.hasteTimer > 0 ? this.balance.spells.darkHaste.bonusArmor : 0)
          );
          ally.speedBuffMultiplier = Math.max(
            ally.speedBuffMultiplier,
            caster.auraSpeedMultiplier * (ally.hasteTimer > 0 ? this.balance.spells.darkHaste.speedMultiplier : 1)
          );
        }
      }
    }
  }

  private updateMonsters(dt: number): void {
    const gateX = this.balance.simulation.gateX;
    const gateZ = pathCenterZ(gateX);
    const keepX = this.balance.simulation.keepX;
    const keepZ = pathCenterZ(keepX);
    const sepRadius = this.balance.simulation.unitSeparationRadius;
    const sepSq = sepRadius * sepRadius;

    for (const m of this.monsters) {
      if (!m.active) continue;
      if (m.hp <= 0) {
        m.active = false;
        continue;
      }

      m.animTime += dt;
      m.hasteTimer = Math.max(0, m.hasteTimer - dt);
      m.slowTimer = Math.max(0, m.slowTimer - dt);
      if (m.slowTimer <= 0) m.slowMultiplier = 1;
      m.hitTimer = Math.max(0, m.hitTimer - dt);

      const attackRate = m.hasteTimer > 0 ? this.balance.spells.darkHaste.attackSpeedMultiplier : 1;
      m.attackCooldown = Math.max(0, m.attackCooldown - dt * attackRate);

      // 1) البحث عن هدف قتالي قريب (مدافع، أو برج قريب، أو متراس يعترض الطريق، أو البوابة، أو القلعة)
      let targetDefender: DefenderUnit | null = null;
      let bestDefDist = 14.5;
      for (const d of this.defenders) {
        if (!d.active || d.hp <= 0) continue;
        const dist = Math.hypot(d.x - m.x, d.z - m.z);
        if (dist < bestDefDist) {
          bestDefDist = dist;
          targetDefender = d;
        }
      }

      let targetTower: TowerCombatState | null = null;
      let bestTowerDist = 15.5;
      for (const t of this.towers) {
        if (!t.active || t.hp <= 0) continue;
        const dist = Math.hypot(t.x - m.x, t.z - m.z);
        // تعطي الوحوش الأولوية للأبراج الأمامية أو الواقعة ضمن نطاق الاشتباك
        if (dist < bestTowerDist && t.x >= m.x - 9) {
          bestTowerDist = dist;
          targetTower = t;
        }
      }

      let targetBarricade: BarricadeState | null = null;
      let bestBarDist = 6.2;
      if (!m.flying) {
        for (const b of this.barricades) {
          if (!b.active || b.hp <= 0) continue;
          const dist = Math.hypot(b.x - m.x, b.z - m.z);
          if (dist < bestBarDist && b.x >= m.x - 2) {
            bestBarDist = dist;
            targetBarricade = b;
          }
        }
      }

      const distToGate = Math.hypot(gateX - m.x, gateZ - m.z);
      const distToKeep = Math.hypot(keepX - m.x, keepZ - m.z);

      // فحص إمكانية توجيه ضربة فورية إذا كان الهدف ضمن مدى الهجوم
      if (targetDefender && bestDefDist <= m.attackRange + 0.6) {
        m.headingY = Math.atan2(targetDefender.x - m.x, targetDefender.z - m.z);
        m.animState = m.hitTimer > 0 ? "hit" : "attack";
        if (m.attackCooldown <= 0) {
          m.attackCooldown = m.attackInterval;
          this.performMonsterAttackOnDefender(m, targetDefender);
        }
        continue;
      }

      if (targetBarricade && bestBarDist <= m.attackRange + 1.1) {
        m.headingY = Math.atan2(targetBarricade.x - m.x, targetBarricade.z - m.z);
        m.animState = "attack";
        if (m.attackCooldown <= 0) {
          m.attackCooldown = m.attackInterval;
          this.damageBarricade(targetBarricade, m.damage * m.structureMultiplier);
        }
        continue;
      }

      if (targetTower && bestTowerDist <= m.attackRange + 2.7) {
        m.headingY = Math.atan2(targetTower.x - m.x, targetTower.z - m.z);
        m.animState = m.hitTimer > 0 ? "hit" : "attack";
        if (m.attackCooldown <= 0) {
          m.attackCooldown = m.attackInterval;
          this.performMonsterAttackOnStructure(m, targetTower.x, targetTower.z, () =>
            this.damageTower(targetTower, m.damage * m.structureMultiplier)
          );
        }
        continue;
      }

      if (this.gateHp > 0 && distToGate <= m.attackRange + 2.4) {
        m.headingY = Math.atan2(gateX - m.x, gateZ - m.z);
        m.animState = m.hitTimer > 0 ? "hit" : "attack";
        if (m.attackCooldown <= 0) {
          m.attackCooldown = m.attackInterval;
          this.performMonsterAttackOnStructure(m, gateX, gateZ, () =>
            this.damageGate(m.damage * m.structureMultiplier)
          );
        }
        continue;
      }

      if ((this.gateHp <= 0 || m.flying) && this.keepHp > 0 && distToKeep <= m.attackRange + 3.8) {
        m.headingY = Math.atan2(keepX - m.x, keepZ - m.z);
        m.animState = m.hitTimer > 0 ? "hit" : "attack";
        if (m.attackCooldown <= 0) {
          m.attackCooldown = m.attackInterval;
          this.performMonsterAttackOnStructure(m, keepX, keepZ, () =>
            this.damageKeep(m.damage * m.structureMultiplier)
          );
        }
        continue;
      }

      // 2) الحركة عبر مسار A* للوحدات الأرضية أو التحليق المباشر للغرغول
      let desiredGoalX = this.gateHp > 0 && !m.flying ? gateX - 2.2 : keepX - 2.5;
      let desiredGoalZ = this.gateHp > 0 && !m.flying ? gateZ : keepZ;

      if (targetDefender) {
        desiredGoalX = targetDefender.x;
        desiredGoalZ = targetDefender.z;
      } else if (targetTower) {
        const angleToUnit = Math.atan2(m.z - targetTower.z, m.x - targetTower.x);
        desiredGoalX = targetTower.x + Math.cos(angleToUnit) * 4.4;
        desiredGoalZ = targetTower.z + Math.sin(angleToUnit) * 4.4;
      }

      let moveTargetX = desiredGoalX;
      let moveTargetZ = desiredGoalZ;

      if (!m.flying) {
        const goalShifted = Math.hypot(desiredGoalX - m.goalX, desiredGoalZ - m.goalZ) > 3.2;
        if (m.navVersion !== this.navGrid.version || goalShifted || m.waypointIndex >= m.waypointCount) {
          m.goalX = desiredGoalX;
          m.goalZ = desiredGoalZ;
          m.navVersion = this.navGrid.version;
          m.waypointCount = this.navGrid.findPath(m.x, m.z, desiredGoalX, desiredGoalZ, m.waypoints);
          m.waypointIndex = 0;
        }

        if (m.waypointIndex < m.waypointCount) {
          const wx = m.waypoints[m.waypointIndex * 2] ?? desiredGoalX;
          const wz = m.waypoints[m.waypointIndex * 2 + 1] ?? desiredGoalZ;
          if (Math.hypot(wx - m.x, wz - m.z) < 1.35 && m.waypointIndex < m.waypointCount - 1) {
            m.waypointIndex++;
          }
          moveTargetX = m.waypoints[m.waypointIndex * 2] ?? desiredGoalX;
          moveTargetZ = m.waypoints[m.waypointIndex * 2 + 1] ?? desiredGoalZ;
        }
      }

      let dirX = moveTargetX - m.x;
      let dirZ = moveTargetZ - m.z;
      const dist = Math.hypot(dirX, dirZ);
      if (dist > 0.001) {
        dirX /= dist;
        dirZ /= dist;
      }

      // قوى تباعد خفيفة لمنع تكدس الوحوش فوق نقطة واحدة
      let sepX = 0;
      let sepZ = 0;
      for (const other of this.monsters) {
        if (!other.active || other === m || other.flying !== m.flying) continue;
        const ox = m.x - other.x;
        const oz = m.z - other.z;
        const dSq = ox * ox + oz * oz;
        if (dSq > 0.0001 && dSq < sepSq) {
          const inv = (1 - Math.sqrt(dSq) / sepRadius) / Math.sqrt(dSq);
          sepX += ox * inv;
          sepZ += oz * inv;
        }
      }

      const effectiveSlow = m.flying ? 1 : m.slowMultiplier;
      const speed = m.baseSpeed * m.speedBuffMultiplier * effectiveSlow;
      const vx = dirX * speed + sepX * this.balance.simulation.unitSeparationForce;
      const vz = dirZ * speed + sepZ * this.balance.simulation.unitSeparationForce;

      m.x = Math.max(-80, Math.min(keepX - 1.5, m.x + vx * dt));
      m.z = Math.max(-23, Math.min(23, m.z + vz * dt));
      const groundY = sampleTerrainHeight(m.x, m.z, this.baseSeed);
      m.y = groundY + (m.flying ? 1.45 + Math.sin(m.animTime * 4.2 + m.phaseOffset) * 0.22 : 0);
      if (Math.hypot(vx, vz) > 0.25) {
        m.headingY = Math.atan2(vx, vz);
      }
      m.animState = m.hitTimer > 0 ? "hit" : "march";
    }
  }

  private performMonsterAttackOnDefender(attacker: MonsterUnit, primary: DefenderUnit): void {
    if (attacker.archetype === "necromancer") {
      this.spawnProjectile(
        "soul",
        true,
        attacker.x,
        attacker.y + 1.8,
        attacker.z,
        primary.x,
        primary.y + 1.2,
        primary.z,
        attacker.damage,
        attacker.cleaveRadius,
        1,
        0
      );
      return;
    }

    this.damageDefender(primary, attacker.damage);
    if (attacker.cleaveRadius > 0) {
      const rSq = attacker.cleaveRadius * attacker.cleaveRadius;
      for (const d of this.defenders) {
        if (!d.active || d === primary || d.hp <= 0) continue;
        const dSq = (d.x - primary.x) * (d.x - primary.x) + (d.z - primary.z) * (d.z - primary.z);
        if (dSq <= rSq) {
          this.damageDefender(d, attacker.damage * 0.6);
        }
      }
    }
  }

  private performMonsterAttackOnStructure(
    attacker: MonsterUnit,
    tx: number,
    tz: number,
    applyDamage: () => void
  ): void {
    if (attacker.archetype === "necromancer") {
      const ty = sampleTerrainHeight(tx, tz, this.baseSeed) + 2.4;
      this.spawnProjectile(
        "soul",
        true,
        attacker.x,
        attacker.y + 1.8,
        attacker.z,
        tx,
        ty,
        tz,
        attacker.damage * attacker.structureMultiplier,
        2.6,
        1,
        0
      );
      return;
    }
    applyDamage();
  }

  private updateDefenders(dt: number): void {
    for (const d of this.defenders) {
      if (!d.active) continue;
      if (d.hp <= 0) {
        d.active = false;
        continue;
      }

      d.animTime += dt;
      d.slowTimer = Math.max(0, d.slowTimer - dt);
      if (d.slowTimer <= 0) d.slowMultiplier = 1;
      d.hitTimer = Math.max(0, d.hitTimer - dt);
      d.attackCooldown = Math.max(0, d.attackCooldown - dt * d.slowMultiplier);

      // قدرات الزعماء الخاصة (ضربة شمسية / عاصفة أركانية / نداء ملكي علاجي)
      if (d.isBoss) {
        d.abilityTimer -= dt;
        if (d.abilityTimer <= 0) {
          const cluster = this.findNearestMonster(d.x, d.z, d.aggroRange, true);
          if (cluster) {
            d.abilityTimer = d.abilityCooldown;
            this.triggerBossAbility(d, cluster);
          } else {
            d.abilityTimer = 1;
          }
        }
      }

      const allowAir = d.isBoss && d.bossId === "archmageAethel";
      const target = this.findNearestMonster(d.x, d.z, d.aggroRange, allowAir);

      if (target) {
        const dist = Math.hypot(target.x - d.x, target.z - d.z);
        d.headingY = Math.atan2(target.x - d.x, target.z - d.z);

        if (dist <= d.attackRange) {
          d.animState = d.hitTimer > 0 ? "hit" : "attack";
          if (d.attackCooldown <= 0) {
            d.attackCooldown = d.attackInterval;
            if (d.attackRange > 4.5) {
              this.spawnProjectile(
                "boss",
                false,
                d.x,
                d.y + 2.2,
                d.z,
                target.x,
                target.y + 1.1,
                target.z,
                d.damage,
                d.cleaveRadius,
                0.72,
                1.5
              );
            } else {
              this.damageMonster(target, d.damage);
              if (d.cleaveRadius > 0) {
                const rSq = d.cleaveRadius * d.cleaveRadius;
                for (const other of this.monsters) {
                  if (!other.active || other === target || other.hp <= 0 || (other.flying && !allowAir)) continue;
                  const dSq = (other.x - target.x) * (other.x - target.x) + (other.z - target.z) * (other.z - target.z);
                  if (dSq <= rSq) {
                    this.damageMonster(other, d.damage * 0.55);
                  }
                }
              }
            }
          }
          continue;
        }

        const speed = d.moveSpeed * d.slowMultiplier;
        const stepX = ((target.x - d.x) / Math.max(0.01, dist)) * speed * dt;
        const stepZ = ((target.z - d.z) / Math.max(0.01, dist)) * speed * dt;
        d.x = Math.max(-55, Math.min(this.balance.simulation.gateX - 1.5, d.x + stepX));
        d.z = Math.max(-20, Math.min(20, d.z + stepZ));
        d.y = sampleTerrainHeight(d.x, d.z, this.baseSeed);
        d.animState = d.hitTimer > 0 ? "hit" : "march";
      } else {
        // العودة إلى نقطة الحراسة الأمامية
        const homeDist = Math.hypot(d.homeX - d.x, d.homeZ - d.z);
        if (homeDist > 1.2) {
          const speed = d.moveSpeed * 0.85 * d.slowMultiplier;
          d.x += ((d.homeX - d.x) / homeDist) * speed * dt;
          d.z += ((d.homeZ - d.z) / homeDist) * speed * dt;
          d.y = sampleTerrainHeight(d.x, d.z, this.baseSeed);
          d.headingY = Math.atan2(d.homeX - d.x, d.homeZ - d.z);
          d.animState = "march";
        } else {
          d.headingY = -Math.PI / 2;
          d.animState = d.hitTimer > 0 ? "hit" : "idle";
        }
      }
    }
  }

  private triggerBossAbility(boss: DefenderUnit, focusTarget: MonsterUnit): void {
    const rSq = boss.abilityRadius * boss.abilityRadius;
    for (const m of this.monsters) {
      if (!m.active || m.hp <= 0) continue;
      const dSq = (m.x - focusTarget.x) * (m.x - focusTarget.x) + (m.z - focusTarget.z) * (m.z - focusTarget.z);
      if (dSq <= rSq) {
        this.damageMonster(m, boss.abilityDamage);
        m.slowTimer = Math.max(m.slowTimer, 2);
        m.slowMultiplier = Math.min(m.slowMultiplier, 0.65);
      }
    }
    for (const ally of this.defenders) {
      if (!ally.active || ally.hp <= 0) continue;
      ally.hp = Math.min(ally.maxHp, ally.hp + boss.rallyHeal);
    }
    this.spawnProjectile(
      "boss",
      false,
      boss.x,
      boss.y + 2.6,
      boss.z,
      focusTarget.x,
      focusTarget.y + 0.8,
      focusTarget.z,
      10,
      boss.abilityRadius * 0.5,
      1,
      0
    );
  }

  private updateTowers(dt: number): void {
    for (const t of this.towers) {
      if (!t.active || t.hp <= 0) continue;

      t.slowTimer = Math.max(0, t.slowTimer - dt);
      if (t.slowTimer <= 0) t.slowMultiplier = 1;
      t.cooldownLeft = Math.max(0, t.cooldownLeft - dt * t.slowMultiplier);

      const target = this.findNearestMonster(t.x, t.z, t.range, t.antiAir);
      if (!target) continue;

      t.aimYaw = Math.atan2(target.x - t.x, target.z - t.z);
      if (t.cooldownLeft > 0) continue;

      t.cooldownLeft = t.fireInterval;
      const kind: ProjectileKind =
        t.archetype === "ballista"
          ? "arrow"
          : t.archetype === "pyre"
            ? "fire"
            : t.archetype === "arcanum"
              ? "arcane"
              : "cannon";
      const muzzleY = sampleTerrainHeight(t.x, t.z, this.baseSeed) + 8.4;
      this.spawnProjectile(
        kind,
        false,
        t.x,
        muzzleY,
        t.z,
        target.x,
        target.y + 1,
        target.z,
        t.damage,
        t.aoeRadius,
        t.slowFactor,
        t.slowDuration
      );
    }
  }

  private updateProjectiles(dt: number): void {
    for (const p of this.projectiles) {
      if (!p.active) continue;
      p.ttl -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      const distToGoal = Math.hypot(p.targetX - p.x, p.targetZ - p.z);
      if (distToGoal <= 1.25 || p.ttl <= 0) {
        p.active = false;
        this.resolveProjectileImpact(p);
      }
    }
  }

  private resolveProjectileImpact(p: ProjectileSlot): void {
    if (p.fromHorde) {
      const r = Math.max(2.2, p.aoeRadius);
      const rSq = r * r;
      let hitUnit = false;
      for (const d of this.defenders) {
        if (!d.active || d.hp <= 0) continue;
        if ((d.x - p.targetX) * (d.x - p.targetX) + (d.z - p.targetZ) * (d.z - p.targetZ) <= rSq) {
          this.damageDefender(d, hitUnit ? p.damage * 0.55 : p.damage);
          hitUnit = true;
        }
      }
      for (const t of this.towers) {
        if (!t.active || t.hp <= 0) continue;
        if ((t.x - p.targetX) * (t.x - p.targetX) + (t.z - p.targetZ) * (t.z - p.targetZ) <= (r + 2.8) * (r + 2.8)) {
          this.damageTower(t, p.damage);
        }
      }
      const gateX = this.balance.simulation.gateX;
      const gateZ = pathCenterZ(gateX);
      if (this.gateHp > 0 && Math.hypot(gateX - p.targetX, gateZ - p.targetZ) <= r + 2.5) {
        this.damageGate(p.damage);
      }
      const keepX = this.balance.simulation.keepX;
      const keepZ = pathCenterZ(keepX);
      if (this.gateHp <= 0 && this.keepHp > 0 && Math.hypot(keepX - p.targetX, keepZ - p.targetZ) <= r + 4) {
        this.damageKeep(p.damage);
      }
      return;
    }

    // مقذوفات الأبراج والزعماء ضد الوحوش
    const splash = Math.max(1.8, p.aoeRadius);
    const splashSq = splash * splash;
    const canHitFlying = p.kind === "arrow" || p.kind === "arcane" || p.kind === "boss";
    let primaryHit = false;
    for (const m of this.monsters) {
      if (!m.active || m.hp <= 0) continue;
      if (m.flying && !canHitFlying) continue;
      const dSq = (m.x - p.targetX) * (m.x - p.targetX) + (m.z - p.targetZ) * (m.z - p.targetZ);
      if (dSq <= splashSq) {
        const mult = p.aoeRadius > 0 ? 1 : primaryHit ? 0 : 1;
        if (mult > 0) {
          this.damageMonster(m, p.damage * mult);
          if (p.slowDuration > 0 && p.slowFactor < 1 && !m.flying) {
            m.slowTimer = Math.max(m.slowTimer, p.slowDuration);
            m.slowMultiplier = Math.min(m.slowMultiplier, p.slowFactor);
          }
          primaryHit = true;
        }
      }
    }
  }

  private damageMonster(monster: MonsterUnit, rawDamage: number): void {
    const net = reduceByArmor(rawDamage, monster.armor + monster.bonusArmor);
    monster.hp = Math.max(0, monster.hp - net);
    monster.hitTimer = 0.22;
    if (monster.hp <= 0) {
      monster.active = false;
    }
  }

  private damageDefender(defender: DefenderUnit, rawDamage: number): void {
    const net = reduceByArmor(rawDamage, defender.armor);
    defender.hp = Math.max(0, defender.hp - net);
    defender.hitTimer = 0.22;
    this.score += Math.round(net * this.balance.endless.scorePerDamage);
    if (defender.hp <= 0) {
      defender.active = false;
      this.defendersDefeated++;
      if (defender.isBoss) {
        this.bossesDefeated++;
        this.awardMana(this.balance.economy.bossKillManaBonus);
        this.score += this.balance.endless.scorePerBoss;
      } else {
        this.awardMana(this.balance.economy.defenderKillManaBonus);
      }
    }
  }

  private damageTower(tower: TowerCombatState, rawDamage: number): void {
    if (!tower.active || tower.hp <= 0) return;
    const net = reduceByArmor(rawDamage, tower.armor);
    tower.hp = Math.max(0, tower.hp - net);
    tower.damageState = hpRatioToDamageState(tower.hp, tower.maxHp);
    this.score += Math.round(net * this.balance.endless.scorePerDamage);
    if (tower.hp <= 0) {
      this.towersDestroyed++;
      this.awardMana(this.balance.economy.towerDestroyManaBonus);
      this.score += this.balance.endless.scorePerTower;
      this.rebuildNavObstacles();
    }
  }

  private damageBarricade(barricade: BarricadeState, rawDamage: number): void {
    if (!barricade.active || barricade.hp <= 0) return;
    barricade.hp = Math.max(0, barricade.hp - rawDamage);
    if (barricade.hp <= 0) {
      barricade.active = false;
      this.awardMana(this.balance.economy.barricadeDestroyManaBonus);
      this.rebuildNavObstacles();
    }
  }

  private damageGate(rawDamage: number): void {
    if (this.gateHp <= 0) return;
    this.gateHp = Math.max(0, this.gateHp - rawDamage);
    this.score += Math.round(rawDamage * this.balance.endless.scorePerDamage);
    if (this.gateHp <= 0) {
      this.awardMana(this.balance.economy.gateBreachManaBonus);
      this.rebuildNavObstacles();
    }
  }

  private damageKeep(rawDamage: number): void {
    if (this.keepHp <= 0) return;
    this.keepHp = Math.max(0, this.keepHp - rawDamage);
    this.score += Math.round(rawDamage * this.balance.endless.scorePerDamage);
  }

  private awardMana(amount: number): void {
    this.mana = Math.min(this.balance.economy.maxManaCap, this.mana + amount);
  }

  private findNearestMonster(x: number, z: number, maxRange: number, allowFlying: boolean): MonsterUnit | null {
    let best: MonsterUnit | null = null;
    let bestDistSq = maxRange * maxRange;
    for (const m of this.monsters) {
      if (!m.active || m.hp <= 0) continue;
      if (m.flying && !allowFlying) continue;
      const dSq = (m.x - x) * (m.x - x) + (m.z - z) * (m.z - z);
      if (dSq <= bestDistSq) {
        bestDistSq = dSq;
        best = m;
      }
    }
    return best;
  }

  private spawnDefender(rank: PaladinRank, hpScale: number, dmgScale: number): boolean {
    const slot = this.defenders.find((d) => !d.active);
    if (!slot) return false;
    const spec = this.balance.paladins[rank];
    const spawnX = this.balance.simulation.gateX - 4 - this.rng.range(0, 6);
    const spawnZ = pathCenterZ(spawnX) + this.rng.range(-3.2, 3.2);
    const homeX = rank === "vanguard" ? 27 : rank === "templar" ? 34 : 40;
    const homeZ = pathCenterZ(homeX) + this.rng.range(-2.8, 2.8);

    slot.active = true;
    slot.isBoss = false;
    slot.bossId = null;
    slot.rank = rank;
    slot.scale = rank === "archmarshal" ? 1.18 : rank === "templar" ? 1.1 : 1.02;
    slot.x = spawnX;
    slot.z = spawnZ;
    slot.y = sampleTerrainHeight(spawnX, spawnZ, this.baseSeed);
    slot.homeX = homeX;
    slot.homeZ = homeZ;
    slot.headingY = -Math.PI / 2;
    slot.maxHp = Math.round(spec.maxHp * hpScale);
    slot.hp = slot.maxHp;
    slot.armor = spec.armor;
    slot.moveSpeed = spec.moveSpeed;
    slot.aggroRange = spec.aggroRange;
    slot.attackRange = spec.attackRange;
    slot.attackInterval = spec.attackInterval;
    slot.attackCooldown = 0.2;
    slot.damage = Math.round(spec.damage * dmgScale);
    slot.cleaveRadius = spec.cleaveRadius;
    slot.slowTimer = 0;
    slot.slowMultiplier = 1;
    slot.hitTimer = 0;
    slot.animState = "march";
    slot.animTime = 0;
    return true;
  }

  private spawnBoss(bossId: BossId, hpScale: number, dmgScale: number): boolean {
    const slot = this.defenders.find((d) => !d.active);
    if (!slot) return false;
    const spec = this.balance.bosses[bossId];
    const spawnX = this.balance.simulation.gateX - 5;
    const spawnZ = pathCenterZ(spawnX);

    slot.active = true;
    slot.isBoss = true;
    slot.bossId = bossId;
    slot.rank = spec.visualRank;
    slot.scale = spec.scale;
    slot.x = spawnX;
    slot.z = spawnZ;
    slot.y = sampleTerrainHeight(spawnX, spawnZ, this.baseSeed);
    slot.homeX = 33;
    slot.homeZ = pathCenterZ(33);
    slot.headingY = -Math.PI / 2;
    slot.maxHp = Math.round(spec.maxHp * hpScale);
    slot.hp = slot.maxHp;
    slot.armor = spec.armor;
    slot.moveSpeed = spec.moveSpeed;
    slot.aggroRange = spec.aggroRange;
    slot.attackRange = spec.attackRange;
    slot.attackInterval = spec.attackInterval;
    slot.attackCooldown = 0.25;
    slot.damage = Math.round(spec.damage * dmgScale);
    slot.cleaveRadius = spec.cleaveRadius;
    slot.abilityCooldown = spec.abilityCooldown;
    slot.abilityTimer = spec.abilityCooldown * 0.65;
    slot.abilityRadius = spec.abilityRadius;
    slot.abilityDamage = Math.round(spec.abilityDamage * dmgScale);
    slot.rallyHeal = Math.round(spec.rallyHeal * hpScale);
    slot.slowTimer = 0;
    slot.slowMultiplier = 1;
    slot.hitTimer = 0;
    slot.animState = "march";
    slot.animTime = 0;
    return true;
  }

  private spawnProjectile(
    kind: ProjectileKind,
    fromHorde: boolean,
    x: number,
    y: number,
    z: number,
    tx: number,
    ty: number,
    tz: number,
    damage: number,
    aoeRadius: number,
    slowFactor: number,
    slowDuration: number
  ): void {
    const slot = this.projectiles.find((p) => !p.active);
    if (!slot) return;
    const dx = tx - x;
    const dy = ty - y;
    const dz = tz - z;
    const dist = Math.max(0.5, Math.hypot(dx, dy, dz));
    const speed = this.balance.simulation.projectileSpeed * (kind === "cannon" ? 0.82 : 1);
    const duration = dist / speed;

    slot.active = true;
    slot.kind = kind;
    slot.fromHorde = fromHorde;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.targetX = tx;
    slot.targetZ = tz;
    slot.vx = dx / duration;
    slot.vy = dy / duration;
    slot.vz = dz / duration;
    slot.damage = damage;
    slot.aoeRadius = aoeRadius;
    slot.slowFactor = slowFactor;
    slot.slowDuration = slowDuration;
    slot.ttl = duration + 0.08;
  }

  private spawnSpellEffect(spellId: SpellId, x: number, z: number, radius: number, duration: number): void {
    const slot = this.spellEffects.find((s) => !s.active) ?? this.spellEffects[0];
    if (!slot) return;
    slot.active = true;
    slot.spellId = spellId;
    slot.x = x;
    slot.z = z;
    slot.radius = radius;
    slot.elapsed = 0;
    slot.duration = duration;
  }

  pickBestSpellPoint(spellId: SpellId): { x: number; z: number } {
    if (spellId === "darkHaste") {
      let sumX = 0;
      let sumZ = 0;
      let count = 0;
      for (const m of this.monsters) {
        if (!m.active || m.hp <= 0) continue;
        sumX += m.x;
        sumZ += m.z;
        count++;
      }
      if (count > 0) return { x: sumX / count, z: sumZ / count };
      const px = this.balance.simulation.portalSpawnX + 8;
      return { x: px, z: pathCenterZ(px) };
    }

    if (spellId === "necroticNova") {
      // استهداف نقطة الاشتباك بين الوحوش والفرسان أو الزعيم
      const boss = this.activeBoss;
      if (boss) return { x: boss.x, z: boss.z };
      for (const d of this.defenders) {
        if (d.active && d.hp > 0) return { x: d.x, z: d.z };
      }
    }

    // للنيزك: استهداف الزعيم النشط، أو أقرب برج دفاعي سليم، أو البوابة/القلعة
    const boss = this.activeBoss;
    if (boss) return { x: boss.x, z: boss.z };

    let bestTower: TowerCombatState | null = null;
    for (const t of this.towers) {
      if (!t.active || t.hp <= 0) continue;
      if (!bestTower || t.x < bestTower.x) {
        bestTower = t;
      }
    }
    if (bestTower) return { x: bestTower.x, z: bestTower.z };

    for (const d of this.defenders) {
      if (d.active && d.hp > 0) return { x: d.x, z: d.z };
    }

    const gx = this.gateHp > 0 ? this.balance.simulation.gateX : this.balance.simulation.keepX;
    return { x: gx, z: pathCenterZ(gx) };
  }

  private setupEndlessStage(wave: number, initial: boolean): void {
    const endless = this.balance.endless;
    const hpMult = 1 + (wave - 1) * endless.hpGrowthPerWave;
    const dmgMult = 1 + (wave - 1) * endless.damageGrowthPerWave;

    if (initial) {
      this.mana = Math.min(this.balance.economy.maxManaCap, endless.startingMana + this.upgrades.startingManaBonus);
      this.manaRegenPerSec = endless.manaRegenPerSec * this.upgrades.manaRegenMultiplier;
      this.timeLimitSeconds = endless.initialTimeSeconds;
    } else {
      const remaining = Math.max(0, this.timeLimitSeconds - this.elapsedSeconds);
      this.elapsedSeconds = 0;
      this.timeLimitSeconds = Math.min(endless.maxTimeCapSeconds, remaining + endless.stageTimeBonusSeconds);
      this.awardMana(endless.stageManaBonus);
      this.manaRegenPerSec =
        (endless.manaRegenPerSec + Math.min(12, (wave - 1) * 1.4)) * this.upgrades.manaRegenMultiplier;
    }

    this.gateMaxHp = Math.round(endless.baseGateHp * hpMult);
    this.gateHp = this.gateMaxHp;
    this.keepMaxHp = Math.round(endless.baseKeepHp * hpMult);
    this.keepHp = this.keepMaxHp;
    this.endlessReinforceTimer = 4;

    const towerCount = wave === 1 ? 3 : 4;
    for (let i = 0; i < this.towers.length; i++) {
      const t = this.towers[i];
      if (!t) continue;
      if (i >= towerCount) {
        t.active = false;
        t.hp = 0;
        t.damageState = "destroyed";
        continue;
      }
      const spec = this.balance.towers[t.archetype];
      t.active = true;
      t.maxHp = Math.round(spec.maxHp * hpMult);
      t.hp = t.maxHp;
      t.armor = spec.armor + Math.floor((wave - 1) * 0.8);
      t.range = spec.range;
      t.fireInterval = spec.fireInterval;
      t.cooldownLeft = 0.5;
      t.damage = Math.round(spec.damage * dmgMult);
      t.aoeRadius = spec.aoeRadius;
      t.slowFactor = spec.slowFactor;
      t.slowDuration = spec.slowDuration;
      t.antiAir = spec.antiAir;
      t.slowTimer = 0;
      t.slowMultiplier = 1;
      t.damageState = "intact";
    }

    for (let i = 0; i < this.barricades.length; i++) {
      const b = this.barricades[i];
      if (!b) continue;
      if (i < Math.min(2, wave)) {
        const bx = i === 0 ? -12 : 12;
        b.active = true;
        b.x = bx;
        b.z = pathCenterZ(bx);
        b.maxHp = Math.round(320 * hpMult);
        b.hp = b.maxHp;
      } else {
        b.active = false;
        b.hp = 0;
      }
    }

    if (wave % endless.bossEveryNWaves === 0 || wave === 1) {
      const bossIndex = (wave - 1) % BOSS_IDS.length;
      this.bossPending = BOSS_IDS[bossIndex] ?? "inquisitorSolaris";
      this.bossSpawnTime = 8;
      this.bossSpawnedThisStage = false;
    } else {
      this.bossPending = null;
      this.bossSpawnedThisStage = true;
    }

    this.rebuildNavObstacles();
  }

  private advanceEndlessWave(): void {
    this.score += this.balance.endless.scorePerWaveClear * this.endlessWave;
    this.endlessWave++;
    // نقل الوحوش الناجية إلى طليعة المرحلة التالية لتعزيز زخم الوضع اللانهائي
    for (const m of this.monsters) {
      if (!m.active || m.hp <= 0) continue;
      m.x = this.balance.simulation.portalSpawnX + this.rng.range(0, 8);
      m.z = pathCenterZ(m.x) + this.rng.range(-2.5, 2.5);
      m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.35);
      m.navVersion = -1;
    }
    for (const p of this.projectiles) p.active = false;
    this.setupEndlessStage(this.endlessWave, false);
  }

  private rebuildNavObstacles(): void {
    let count = 0;
    for (const t of this.towers) {
      if (!t.active || t.hp <= 0) continue;
      const obs = this.obstacleScratch[count++];
      if (obs) {
        obs.x = t.x;
        obs.z = t.z;
        obs.radius = this.balance.navGrid.towerBlockRadius;
      }
    }
    for (const b of this.barricades) {
      if (!b.active || b.hp <= 0) continue;
      const obs = this.obstacleScratch[count++];
      if (obs) {
        obs.x = b.x;
        obs.z = b.z;
        obs.radius = this.balance.navGrid.barricadeBlockRadius;
      }
    }
    const closedGateX = this.gateHp > 0 ? this.balance.simulation.gateX : null;
    this.navGrid.syncObstacles(this.obstacleScratch, count, closedGateX);
  }

  private getCampaignLevel(levelNum: Exclude<GameModeId, "endless">): CampaignLevelBalance {
    const found = this.balance.levels[levelNum - 1];
    if (!found) {
      throw new Error(`المستوى ${String(levelNum)} غير معرّف في جدول التوازن`);
    }
    return found;
  }
}
