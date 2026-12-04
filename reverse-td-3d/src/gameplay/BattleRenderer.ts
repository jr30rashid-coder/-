import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  Color,
  ConeGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  OctahedronGeometry,
  PlaneGeometry,
  Quaternion,
  RingGeometry,
  TorusGeometry,
  Vector3,
  type Camera,
  type Material
} from "three";
import type { BalanceConfig } from "../config/balance";
import { createContactShadows, type ContactShadowAnchor, type ContactShadowsBundle } from "../entities/ContactShadows";
import { bakeGeometry, fuseParts } from "../entities/meshBuilder";
import { applyMonsterPose, buildMonsterRig, type ArticulatedMonsterRig } from "../entities/Monsters";
import {
  applyPaladinPose,
  createRankGeometries,
  instantiatePaladin,
  type ArticulatedPaladinRig,
  type RankGeometries
} from "../entities/Paladins";
import {
  computeMonsterPose,
  computePaladinPose,
  createNeutralPose,
  MONSTER_ARCHETYPES,
  type MonsterArchetype,
  type PaladinRank
} from "../entities/poseMath";
import type { Stage2Palette } from "../entities/Stage2Palette";
import type { IndividualTowerVisualState, TowersBundle } from "../entities/Towers";
import type { FortressBundle } from "../world/Fortress";
import { sampleTerrainHeight } from "../world/heightfield";
import type { PortalBundle } from "../world/Portal";
import type { BattleSimulation, ProjectileKind } from "./simulation";

export interface BattleRendererBundle {
  group: Group;
  geometries: readonly BufferGeometry[];
  materials: readonly Material[];
  sync(sim: BattleSimulation, camera: Camera): void;
}

const ZERO_SCALE = new Vector3(0, 0, 0);
const UNIT_Y = new Vector3(0, 1, 0);

const COLOR_ARROW = new Color(0xffe082);
const COLOR_FIRE = new Color(0xff5e1a);
const COLOR_ARCANE = new Color(0x4be3ff);
const COLOR_CANNON = new Color(0xffaa33);
const COLOR_SOUL = new Color(0xb565ff);
const COLOR_BOSS = new Color(0xfff099);

const COLOR_METEOR = new Color(0xff5722);
const COLOR_HASTE = new Color(0xd8ff72);
const COLOR_NOVA = new Color(0xa855f7);

const COLOR_HP_HORDE = new Color(0x9eff57);
const COLOR_HP_ENEMY = new Color(0x52c7ff);
const COLOR_HP_BOSS = new Color(0xffc947);
const COLOR_HP_CRIT = new Color(0xff4d4d);

function projectileColor(kind: ProjectileKind): Color {
  switch (kind) {
    case "arrow":
      return COLOR_ARROW;
    case "fire":
      return COLOR_FIRE;
    case "arcane":
      return COLOR_ARCANE;
    case "cannon":
      return COLOR_CANNON;
    case "soul":
      return COLOR_SOUL;
    case "boss":
      return COLOR_BOSS;
  }
}

export function createBattleRenderer(
  seed: number,
  balance: BalanceConfig,
  palette: Stage2Palette,
  towersBundle: TowersBundle,
  fortressBundle: FortressBundle,
  portalBundle: PortalBundle
): BattleRendererBundle {
  const group = new Group();
  group.name = "stage-3-battle-layer";
  const geometries: BufferGeometry[] = [];
  const materials: Material[] = [];

  // 1) مجمع الوحوش المفصلية بحسب سقف كل فئة (صفر إنشاء هندسي أثناء القتال)
  const monsterPools: Record<MonsterArchetype, ArticulatedMonsterRig[]> = {
    imp: [],
    gargoyle: [],
    juggernaut: [],
    necromancer: [],
    behemoth: []
  };
  const monsterPoolUsed: Record<MonsterArchetype, number> = {
    imp: 0,
    gargoyle: 0,
    juggernaut: 0,
    necromancer: 0,
    behemoth: 0
  };

  const shadowAnchors: ContactShadowAnchor[] = [];

  for (const archetype of MONSTER_ARCHETYPES) {
    const cap = balance.monsters[archetype].poolCap;
    for (let i = 0; i < cap; i++) {
      const rig = buildMonsterRig(archetype, palette, geometries, i * 0.91);
      rig.root.visible = false;
      group.add(rig.root);
      monsterPools[archetype].push(rig);
      shadowAnchors.push({
        root: rig.root,
        pelvis: rig.pelvis,
        basePelvisY: rig.basePelvisY,
        baseRadius:
          archetype === "behemoth" ? 1.9 : archetype === "juggernaut" ? 1.5 : archetype === "gargoyle" ? 1.3 : 1.1,
        tint: new Color(0x0b0614)
      });
    }
  }

  // 2) مجمع الفرسان والزعماء المفصليين مع هالة ذهبية للزعماء
  const rankGeometries: Record<PaladinRank, RankGeometries> = {
    vanguard: createRankGeometries("vanguard", geometries),
    templar: createRankGeometries("templar", geometries),
    archmarshal: createRankGeometries("archmarshal", geometries)
  };

  const bossHaloGeo = fuseParts([
    bakeGeometry(new TorusGeometry(0.95, 0.06, 6, 20), {
      position: [0, 0.08, 0],
      rotation: [Math.PI / 2, 0, 0]
    }),
    bakeGeometry(new ConeGeometry(0.14, 0.45, 5), { position: [0, 2.55, 0] })
  ]);
  geometries.push(bossHaloGeo);
  const bossHaloMat = new MeshBasicMaterial({
    color: 0xffd166,
    transparent: true,
    opacity: 0.88
  });
  materials.push(bossHaloMat);

  interface PooledDefenderRig {
    rig: ArticulatedPaladinRig;
    bossHalo: Mesh;
  }

  const defenderPools: Record<PaladinRank, PooledDefenderRig[]> = {
    vanguard: [],
    templar: [],
    archmarshal: []
  };
  const defenderPoolUsed: Record<PaladinRank, number> = {
    vanguard: 0,
    templar: 0,
    archmarshal: 0
  };

  const rankCaps: Record<PaladinRank, number> = {
    vanguard: 6,
    templar: 6,
    archmarshal: 6
  };

  for (const rank of ["vanguard", "templar", "archmarshal"] as const) {
    for (let i = 0; i < rankCaps[rank]; i++) {
      const rig = instantiatePaladin(rank, rankGeometries[rank], palette, i * 0.77);
      const bossHalo = new Mesh(bossHaloGeo, bossHaloMat);
      bossHalo.name = `${rank}-boss-halo`;
      bossHalo.visible = false;
      rig.root.add(bossHalo);
      rig.root.visible = false;
      group.add(rig.root);
      defenderPools[rank].push({ rig, bossHalo });
      shadowAnchors.push({
        root: rig.root,
        pelvis: rig.pelvis,
        basePelvisY: rig.basePelvisY,
        baseRadius: 1.18,
        tint: new Color(0x0d1118)
      });
    }
  }

  // ظلال التلامس المجمّعة (تختفي تلقائيًا للوحدات غير النشطة عبر مقياس 0)
  const contactShadows: ContactShadowsBundle = createContactShadows(shadowAnchors);
  group.add(contactShadows.mesh);
  geometries.push(...contactShadows.geometries);
  materials.push(...contactShadows.materials);

  // 3) المتاريس الخشبية القابلة للتدمير وسط الطريق (InstancedMesh واحد)
  const barricadeGeo = fuseParts([
    bakeGeometry(new BoxGeometry(1.1, 0.28, 5.2), { position: [0, 0.85, 0] }),
    bakeGeometry(new BoxGeometry(0.24, 1.55, 0.24), { position: [0, 0.78, -1.9], rotation: [0, 0, 0.35] }),
    bakeGeometry(new BoxGeometry(0.24, 1.55, 0.24), { position: [0, 0.78, 1.9], rotation: [0, 0, -0.35] }),
    bakeGeometry(new ConeGeometry(0.14, 1.45, 5), { position: [-0.45, 1.15, -1.1], rotation: [0, 0, 0.75] }),
    bakeGeometry(new ConeGeometry(0.14, 1.45, 5), { position: [-0.45, 1.15, 0], rotation: [0, 0, 0.75] }),
    bakeGeometry(new ConeGeometry(0.14, 1.45, 5), { position: [-0.45, 1.15, 1.1], rotation: [0, 0, 0.75] })
  ]);
  geometries.push(barricadeGeo);
  const barricadesMesh = new InstancedMesh(barricadeGeo, palette.charredWood, 4);
  barricadesMesh.name = "combat-road-barricades";
  barricadesMesh.castShadow = true;
  barricadesMesh.receiveShadow = true;
  barricadesMesh.frustumCulled = false;
  barricadesMesh.instanceMatrix.setUsage(DynamicDrawUsage);
  group.add(barricadesMesh);

  // 4) المقذوفات القتالية الموحدة (InstancedMesh واحد بألوان مثيلات متوهجة)
  const projGeo = new OctahedronGeometry(0.36, 0);
  geometries.push(projGeo);
  const projMat = new MeshBasicMaterial({
    color: 0xffffff,
    toneMapped: false
  });
  materials.push(projMat);
  const maxProjectiles = balance.simulation.maxProjectilesActive;
  const projectilesMesh = new InstancedMesh(projGeo, projMat, maxProjectiles);
  projectilesMesh.name = "combat-projectiles-instanced";
  projectilesMesh.frustumCulled = false;
  projectilesMesh.instanceMatrix.setUsage(DynamicDrawUsage);
  for (let i = 0; i < maxProjectiles; i++) {
    projectilesMesh.setColorAt(i, COLOR_ARROW);
  }
  group.add(projectilesMesh);

  // 5) حلقات صدمة التعاويذ الموحدة (InstancedMesh واحد)
  const spellRingGeo = new RingGeometry(0.68, 1, 28);
  spellRingGeo.rotateX(-Math.PI / 2);
  geometries.push(spellRingGeo);
  const spellRingMat = new MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.85,
    side: DoubleSide,
    depthWrite: false,
    blending: AdditiveBlending,
    toneMapped: false
  });
  materials.push(spellRingMat);
  const maxSpells = balance.simulation.maxSpellEffectsActive;
  const spellsMesh = new InstancedMesh(spellRingGeo, spellRingMat, maxSpells);
  spellsMesh.name = "combat-spell-rings-instanced";
  spellsMesh.frustumCulled = false;
  spellsMesh.instanceMatrix.setUsage(DynamicDrawUsage);
  for (let i = 0; i < maxSpells; i++) {
    spellsMesh.setColorAt(i, COLOR_METEOR);
  }
  group.add(spellsMesh);

  // 6) أشرطة الصحة العائمة للوحدات المتضررة والزعماء والأبراج (InstancedMesh واحد)
  const hpGeo = new PlaneGeometry(1.9, 0.22);
  geometries.push(hpGeo);
  const hpMat = new MeshBasicMaterial({
    color: 0xffffff,
    side: DoubleSide,
    depthWrite: false,
    toneMapped: false
  });
  materials.push(hpMat);
  const maxHpBars = 44;
  const hpBarsMesh = new InstancedMesh(hpGeo, hpMat, maxHpBars);
  hpBarsMesh.name = "combat-healthbars-instanced";
  hpBarsMesh.frustumCulled = false;
  hpBarsMesh.instanceMatrix.setUsage(DynamicDrawUsage);
  for (let i = 0; i < maxHpBars; i++) {
    hpBarsMesh.setColorAt(i, COLOR_HP_HORDE);
  }
  group.add(hpBarsMesh);

  // كائنات مؤقتة مسبقة التخصيص لتفادي أي ضغط على الذاكرة في كل إطار
  const scratchPose = createNeutralPose();
  const scratchMat = new Matrix4();
  const scratchPos = new Vector3();
  const scratchQuat = new Quaternion();
  const scratchScale = new Vector3();
  const billboardQuat = new Quaternion();
  const towerVisualStates: IndividualTowerVisualState[] = [
    { active: false, damageState: "destroyed", aimYaw: 0 },
    { active: false, damageState: "destroyed", aimYaw: 0 },
    { active: false, damageState: "destroyed", aimYaw: 0 },
    { active: false, damageState: "destroyed", aimYaw: 0 }
  ];

  return {
    group,
    geometries,
    materials,
    sync(sim: BattleSimulation, camera: Camera): void {
      billboardQuat.copy(camera.quaternion);
      let hpBarIndex = 0;

      const pushHpBar = (x: number, y: number, z: number, ratio: number, baseWidth: number, color: Color): void => {
        if (hpBarIndex >= maxHpBars || ratio <= 0) return;
        const clamped = Math.max(0.06, Math.min(1, ratio));
        scratchPos.set(x, y, z);
        scratchScale.set(baseWidth * clamped, 1, 1);
        scratchMat.compose(scratchPos, billboardQuat, scratchScale);
        hpBarsMesh.setMatrixAt(hpBarIndex, scratchMat);
        hpBarsMesh.setColorAt(hpBarIndex, clamped < 0.3 ? COLOR_HP_CRIT : color);
        hpBarIndex++;
      };

      // إعادة تصفير عدادات المجمعات وإخفاء ما لا يُستخدم في هذا الإطار
      for (const arch of MONSTER_ARCHETYPES) {
        monsterPoolUsed[arch] = 0;
      }
      for (const rank of ["vanguard", "templar", "archmarshal"] as const) {
        defenderPoolUsed[rank] = 0;
      }

      // مزامنة الوحوش النشطة
      for (const unit of sim.monsters) {
        if (!unit.active || unit.hp <= 0) continue;
        const pool = monsterPools[unit.archetype];
        const idx = monsterPoolUsed[unit.archetype];
        const rig = pool[idx];
        if (!rig) continue;
        monsterPoolUsed[unit.archetype] = idx + 1;

        rig.root.visible = true;
        rig.root.position.set(unit.x, unit.y, unit.z);
        rig.root.rotation.y = unit.headingY;
        const baseScale =
          unit.archetype === "imp"
            ? 0.92
            : unit.archetype === "gargoyle"
              ? 1.08
              : unit.archetype === "juggernaut"
                ? 1.28
                : unit.archetype === "necromancer"
                  ? 1.14
                  : 1.48;
        const hastePulse = unit.hasteTimer > 0 ? 1.06 : 1;
        rig.root.scale.setScalar(baseScale * hastePulse);

        computeMonsterPose(unit.archetype, unit.animState, unit.animTime, unit.phaseOffset, scratchPose);
        applyMonsterPose(rig, scratchPose);

        if (unit.hp < unit.maxHp) {
          pushHpBar(unit.x, unit.y + baseScale * 2.55, unit.z, unit.hp / unit.maxHp, 1, COLOR_HP_HORDE);
        }
      }

      for (const arch of MONSTER_ARCHETYPES) {
        const pool = monsterPools[arch];
        for (let i = monsterPoolUsed[arch]; i < pool.length; i++) {
          const rig = pool[i];
          if (rig) {
            rig.root.visible = false;
            rig.root.scale.copy(ZERO_SCALE);
          }
        }
      }

      // مزامنة الفرسان والزعماء النشطين
      for (const def of sim.defenders) {
        if (!def.active || def.hp <= 0) continue;
        const pool = defenderPools[def.rank];
        const idx = defenderPoolUsed[def.rank];
        const entry = pool[idx];
        if (!entry) continue;
        defenderPoolUsed[def.rank] = idx + 1;

        entry.rig.root.visible = true;
        entry.rig.root.position.set(def.x, def.y, def.z);
        entry.rig.root.rotation.y = def.headingY;
        entry.rig.root.scale.setScalar(def.scale);
        entry.bossHalo.visible = def.isBoss;
        if (def.isBoss) {
          entry.bossHalo.rotation.y = sim.elapsedSeconds * 2.2;
        }

        computePaladinPose(def.rank, def.animState, def.animTime, def.phaseOffset, scratchPose);
        applyPaladinPose(entry.rig, scratchPose);

        if (def.isBoss || def.hp < def.maxHp) {
          pushHpBar(
            def.x,
            def.y + def.scale * 2.65,
            def.z,
            def.hp / def.maxHp,
            def.isBoss ? 1.75 : 0.95,
            def.isBoss ? COLOR_HP_BOSS : COLOR_HP_ENEMY
          );
        }
      }

      for (const rank of ["vanguard", "templar", "archmarshal"] as const) {
        const pool = defenderPools[rank];
        for (let i = defenderPoolUsed[rank]; i < pool.length; i++) {
          const entry = pool[i];
          if (entry) {
            entry.rig.root.visible = false;
            entry.rig.root.scale.copy(ZERO_SCALE);
          }
        }
      }

      // تحديث ظلال التلامس الأرضية لجميع الوحدات النشطة
      contactShadows.update();

      // مزامنة المتاريس القابلة للتدمير
      let barCount = 0;
      for (const b of sim.barricades) {
        if (!b.active || b.hp <= 0) continue;
        const by = sampleTerrainHeight(b.x, b.z, seed);
        scratchPos.set(b.x, by, b.z);
        scratchQuat.setFromAxisAngle(UNIT_Y, 0);
        scratchScale.set(1, 1, 1);
        scratchMat.compose(scratchPos, scratchQuat, scratchScale);
        barricadesMesh.setMatrixAt(barCount++, scratchMat);
        if (b.hp < b.maxHp) {
          pushHpBar(b.x, by + 2.2, b.z, b.hp / b.maxHp, 1.1, COLOR_HP_ENEMY);
        }
      }
      barricadesMesh.count = barCount;
      barricadesMesh.instanceMatrix.needsUpdate = true;

      // مزامنة الأبراج الأربعة بشكل مستقل لكل برج
      for (let i = 0; i < sim.towers.length; i++) {
        const t = sim.towers[i];
        const vis = towerVisualStates[i];
        if (!t || !vis) continue;
        vis.active = t.active;
        vis.damageState = t.damageState;
        vis.aimYaw = t.aimYaw;
        if (t.active && t.hp > 0 && t.hp < t.maxHp) {
          const ty = sampleTerrainHeight(t.x, t.z, seed) + 10.6;
          pushHpBar(t.x, ty, t.z, t.hp / t.maxHp, 1.6, COLOR_HP_ENEMY);
        }
      }
      towersBundle.syncCombat(sim.elapsedSeconds, towerVisualStates);

      // مزامنة البوابة والقلعة وبوابة الصدع
      fortressBundle.update(sim.elapsedSeconds, sim.citadelDamageState, sim.gateHp <= 0);
      portalBundle.update(sim.elapsedSeconds, sim.portalState);

      // مزامنة المقذوفات
      let projCount = 0;
      for (const p of sim.projectiles) {
        if (!p.active) continue;
        scratchPos.set(p.x, p.y, p.z);
        scratchQuat.setFromAxisAngle(UNIT_Y, sim.elapsedSeconds * 5 + projCount);
        const s = p.kind === "cannon" || p.kind === "fire" ? 1.28 : p.kind === "boss" ? 1.45 : 0.95;
        scratchScale.set(s, s, s);
        scratchMat.compose(scratchPos, scratchQuat, scratchScale);
        projectilesMesh.setMatrixAt(projCount, scratchMat);
        projectilesMesh.setColorAt(projCount, projectileColor(p.kind));
        projCount++;
      }
      projectilesMesh.count = projCount;
      projectilesMesh.instanceMatrix.needsUpdate = true;
      if (projectilesMesh.instanceColor) projectilesMesh.instanceColor.needsUpdate = true;

      // مزامنة حلقات صدمة التعاويذ
      let spellCount = 0;
      for (const s of sim.spellEffects) {
        if (!s.active) continue;
        const progress = Math.min(1, s.elapsed / Math.max(0.1, s.duration));
        const sy = sampleTerrainHeight(s.x, s.z, seed) + 0.25;
        const currentRadius = s.radius * (0.25 + 0.85 * (1 - Math.pow(1 - progress, 3)));
        scratchPos.set(s.x, sy, s.z);
        scratchQuat.identity();
        scratchScale.set(currentRadius, 1, currentRadius);
        scratchMat.compose(scratchPos, scratchQuat, scratchScale);
        spellsMesh.setMatrixAt(spellCount, scratchMat);
        const col = s.spellId === "abyssalMeteor" ? COLOR_METEOR : s.spellId === "darkHaste" ? COLOR_HASTE : COLOR_NOVA;
        spellsMesh.setColorAt(spellCount, col);
        spellCount++;
      }
      spellsMesh.count = spellCount;
      spellsMesh.instanceMatrix.needsUpdate = true;
      if (spellsMesh.instanceColor) spellsMesh.instanceColor.needsUpdate = true;

      // إنهاء دفعة أشرطة الصحة العائمة
      hpBarsMesh.count = hpBarIndex;
      hpBarsMesh.instanceMatrix.needsUpdate = true;
      if (hpBarsMesh.instanceColor) hpBarsMesh.instanceColor.needsUpdate = true;
    }
  };
}
