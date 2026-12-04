import {
  BoxGeometry,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  OctahedronGeometry,
  TorusGeometry,
  type Material
} from "three";
import { bakeGeometry, fuseParts } from "./meshBuilder";
import { getStructureDamageMetrics, TOWER_ARCHETYPES, type DamageState, type TowerArchetype } from "./poseMath";
import type { Stage2Palette } from "./Stage2Palette";
import type { MaterialLibrary } from "../materials/textures";
import { SeededRng } from "../utils/rng";
import { pathCenterZ, sampleTerrainHeight } from "../world/heightfield";

export interface DestructibleTowerInstance {
  archetype: TowerArchetype;
  root: Group;
  shaft: Group;
  crown: Group;
  turret: Group;
  breachGroup: Group;
  emberCoreMesh: Mesh;
  rubbleLight: Mesh;
  rubbleHeavy: Mesh;
  wreckedTurret: Mesh;
  stoneMaterial: MeshStandardMaterial;
  glowMaterial: MeshStandardMaterial | null;
  baseY: number;
  phaseOffset: number;
}

export interface IndividualTowerVisualState {
  active: boolean;
  damageState: DamageState;
  aimYaw: number;
}

export interface TowersBundle {
  group: Group;
  towers: readonly DestructibleTowerInstance[];
  geometries: readonly BufferGeometry[];
  materials: readonly Material[];
  update(elapsedSeconds: number, state: DamageState): void;
  syncCombat(elapsedSeconds: number, states: readonly IndividualTowerVisualState[]): void;
}

const CLEAN_STONE = new Color(0xb7b9ad);
const SCORCHED_STONE = new Color(0x524e49);

function addShadowMesh(
  parent: Group,
  geometry: BufferGeometry,
  material: Material,
  name: string,
  castShadow = true
): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function createRubbleCluster(seed: number, count: number, minRadius: number, maxRadius: number): BufferGeometry {
  const rng = new SeededRng(seed);
  const parts: BufferGeometry[] = [];
  for (let index = 0; index < count; index++) {
    const angle = (index / count) * Math.PI * 2 + rng.range(-0.28, 0.28);
    const radius = rng.range(minRadius, maxRadius);
    const sx = rng.range(0.45, 1.15);
    const sy = rng.range(0.28, 0.78);
    const sz = rng.range(0.42, 1.05);
    parts.push(
      bakeGeometry(new DodecahedronGeometry(1, 0), {
        position: [Math.cos(angle) * radius, sy * 0.42, Math.sin(angle) * radius],
        rotation: [rng.range(-0.4, 0.4), rng.range(0, Math.PI), rng.range(-0.4, 0.4)],
        scale: [sx, sy, sz]
      })
    );
  }
  return fuseParts(parts);
}

function buildTowerInstance(
  archetype: TowerArchetype,
  seed: number,
  library: MaterialLibrary,
  palette: Stage2Palette,
  geometries: BufferGeometry[],
  materials: Material[],
  phaseOffset: number
): DestructibleTowerInstance {
  const stoneEntry = library.entries.get("stone");
  const woodEntry = library.entries.get("wood");
  if (!stoneEntry || !woodEntry) {
    throw new Error("خامات الأبراج الأساسية غير متوفرة");
  }

  const stoneMaterial = stoneEntry.material.clone();
  stoneMaterial.color.copy(CLEAN_STONE);
  materials.push(stoneMaterial);

  let glowMaterial: MeshStandardMaterial | null = null;
  if (archetype === "pyre") {
    glowMaterial = palette.magmaCore.clone();
    materials.push(glowMaterial);
  } else if (archetype === "arcanum") {
    glowMaterial = palette.arcaneCrystal.clone();
    materials.push(glowMaterial);
  }

  const root = new Group();
  root.name = `tower-${archetype}`;

  // المصطبة الحجرية الثابتة على الأرض
  const plinthGeo = fuseParts([
    bakeGeometry(new CylinderGeometry(3.3, 3.85, 1.3, 8), { position: [0, 0.65, 0] }),
    bakeGeometry(new CylinderGeometry(2.85, 3.2, 0.55, 8), { position: [0, 1.45, 0] })
  ]);
  geometries.push(plinthGeo);
  addShadowMesh(root, plinthGeo, stoneMaterial, `${archetype}-plinth`);

  // بدن البرج القابل للميل والانهيار الجزئي
  const shaft = new Group();
  shaft.name = `${archetype}-shaft`;
  shaft.position.set(0, 1.6, 0);
  root.add(shaft);

  const shaftHeight = archetype === "arcanum" ? 7.2 : archetype === "bastion" ? 5.2 : 6.1;
  const shaftRadiusBottom = archetype === "bastion" ? 2.75 : archetype === "arcanum" ? 2.05 : 2.35;
  const shaftRadiusTop = archetype === "bastion" ? 2.55 : archetype === "arcanum" ? 1.55 : 2.05;

  const shaftParts: BufferGeometry[] = [
    bakeGeometry(new CylinderGeometry(shaftRadiusTop, shaftRadiusBottom, shaftHeight, 8, 2), {
      position: [0, shaftHeight * 0.5, 0]
    })
  ];
  for (let buttress = 0; buttress < 4; buttress++) {
    const angle = (buttress / 4) * Math.PI * 2 + Math.PI / 4;
    shaftParts.push(
      bakeGeometry(new BoxGeometry(0.62, shaftHeight * 0.72, 0.62), {
        position: [
          Math.cos(angle) * (shaftRadiusBottom - 0.12),
          shaftHeight * 0.36,
          Math.sin(angle) * (shaftRadiusBottom - 0.12)
        ],
        rotation: [0, -angle, 0]
      })
    );
  }
  const shaftGeo = fuseParts(shaftParts);
  geometries.push(shaftGeo);
  addShadowMesh(shaft, shaftGeo, stoneMaterial, `${archetype}-shaft-stone`);

  const bandGeo = fuseParts([
    bakeGeometry(new CylinderGeometry(shaftRadiusTop + 0.12, shaftRadiusTop + 0.12, 0.28, 8), {
      position: [0, shaftHeight * 0.55, 0]
    }),
    bakeGeometry(new BoxGeometry(0.55, 1.35, 0.14), {
      position: [0, shaftHeight * 0.62, shaftRadiusBottom * 0.88]
    })
  ]);
  geometries.push(bandGeo);
  addShadowMesh(shaft, bandGeo, palette.gildedTrim, `${archetype}-bands`);

  // التاج العلوي والشرفات (تختفي عند الوصول لحالة critical أو destroyed)
  const crown = new Group();
  crown.name = `${archetype}-crown`;
  crown.position.set(0, shaftHeight, 0);
  shaft.add(crown);

  const crownParts: BufferGeometry[] = [
    bakeGeometry(new CylinderGeometry(shaftRadiusTop + 0.42, shaftRadiusTop + 0.08, 0.95, 8), {
      position: [0, 0.45, 0]
    })
  ];
  for (let merlon = 0; merlon < 8; merlon++) {
    const angle = (merlon / 8) * Math.PI * 2;
    crownParts.push(
      bakeGeometry(new BoxGeometry(0.68, 0.92, 0.52), {
        position: [Math.cos(angle) * (shaftRadiusTop + 0.22), 1.22, Math.sin(angle) * (shaftRadiusTop + 0.22)],
        rotation: [0, -angle, 0]
      })
    );
  }
  const crownGeo = fuseParts(crownParts);
  geometries.push(crownGeo);
  addShadowMesh(crown, crownGeo, stoneMaterial, `${archetype}-battlements`);

  // السلاح أو المنصة الدوارة أعلى البرج
  const turret = new Group();
  turret.name = `${archetype}-turret`;
  turret.position.set(0, shaftHeight + 1.05, 0);
  shaft.add(turret);

  if (archetype === "ballista") {
    const frameGeo = fuseParts([
      bakeGeometry(new CylinderGeometry(1.1, 1.25, 0.42, 8), { position: [0, 0.2, 0] }),
      bakeGeometry(new BoxGeometry(0.45, 0.55, 2.85), { position: [0, 0.68, 0.2] }),
      bakeGeometry(new BoxGeometry(2.85, 0.22, 0.26), { position: [0, 0.78, 1.15] })
    ]);
    const ironGeo = fuseParts([
      bakeGeometry(new ConeGeometry(0.18, 0.72, 5), {
        position: [0, 0.82, 1.95],
        rotation: [Math.PI / 2, 0, 0]
      }),
      bakeGeometry(new CylinderGeometry(0.18, 0.18, 0.75, 6), { position: [-1.25, 0.78, 1.15] }),
      bakeGeometry(new CylinderGeometry(0.18, 0.18, 0.75, 6), { position: [1.25, 0.78, 1.15] })
    ]);
    geometries.push(frameGeo, ironGeo);
    addShadowMesh(turret, frameGeo, woodEntry.material, "ballista-frame");
    addShadowMesh(turret, ironGeo, palette.ironBound, "ballista-bolt-assembly");
  } else if (archetype === "pyre") {
    const cageGeo = fuseParts([
      bakeGeometry(new CylinderGeometry(1.45, 0.85, 1.15, 8), { position: [0, 0.58, 0] }),
      bakeGeometry(new TorusGeometry(1.38, 0.11, 6, 12), {
        position: [0, 1.18, 0],
        rotation: [Math.PI / 2, 0, 0]
      })
    ]);
    const fireGeo = fuseParts([
      bakeGeometry(new ConeGeometry(0.95, 2.05, 7), { position: [0, 1.65, 0] }),
      bakeGeometry(new DodecahedronGeometry(0.75, 0), { position: [0, 1.05, 0] })
    ]);
    geometries.push(cageGeo, fireGeo);
    addShadowMesh(turret, cageGeo, palette.ironBound, "pyre-brazier-cage");
    const fireMesh = new Mesh(fireGeo, glowMaterial ?? palette.magmaCore);
    fireMesh.name = "pyre-flame-core";
    turret.add(fireMesh);
  } else if (archetype === "arcanum") {
    const ringsGeo = fuseParts([
      bakeGeometry(new TorusGeometry(1.32, 0.08, 6, 16), { position: [0, 1.55, 0], rotation: [0.55, 0.2, 0] }),
      bakeGeometry(new TorusGeometry(1.08, 0.07, 6, 16), { position: [0, 1.55, 0], rotation: [-0.55, 0.6, 0] })
    ]);
    const crystalGeo = bakeGeometry(new OctahedronGeometry(0.86, 0), {
      position: [0, 1.55, 0],
      scale: [0.78, 1.65, 0.78]
    });
    geometries.push(ringsGeo, crystalGeo);
    addShadowMesh(turret, ringsGeo, palette.gildedTrim, "arcanum-astrolabe-rings");
    const crystalMesh = new Mesh(crystalGeo, glowMaterial ?? palette.arcaneCrystal);
    crystalMesh.name = "arcanum-focus-crystal";
    turret.add(crystalMesh);
  } else {
    // حصن المدفعية المزدوج (bastion)
    const gunMountGeo = fuseParts([
      bakeGeometry(new BoxGeometry(2.2, 0.85, 1.9), { position: [0, 0.45, 0] }),
      bakeGeometry(new CylinderGeometry(0.26, 0.34, 2.35, 8), {
        position: [-0.56, 0.72, 1.15],
        rotation: [Math.PI / 2 - 0.08, 0, 0]
      }),
      bakeGeometry(new CylinderGeometry(0.26, 0.34, 2.35, 8), {
        position: [0.56, 0.72, 1.15],
        rotation: [Math.PI / 2 - 0.08, 0, 0]
      })
    ]);
    const shieldPlateGeo = bakeGeometry(new BoxGeometry(2.5, 1.1, 0.22), {
      position: [0, 0.72, 0.88],
      rotation: [-0.2, 0, 0]
    });
    geometries.push(gunMountGeo, shieldPlateGeo);
    addShadowMesh(turret, gunMountGeo, palette.ironBound, "bastion-twin-cannons");
    addShadowMesh(turret, shieldPlateGeo, palette.gildedTrim, "bastion-gun-mantlet");
  }

  // الصدع الناري والعوارض المحترقة لحالتي critical و destroyed
  const breachGroup = new Group();
  breachGroup.name = `${archetype}-breach-core`;
  breachGroup.position.set(0, shaftHeight + 0.08, 0);
  breachGroup.visible = false;
  shaft.add(breachGroup);

  const charredBeamsGeo = fuseParts([
    bakeGeometry(new BoxGeometry(0.28, 2.6, 0.28), { position: [-0.6, 0.4, 0.3], rotation: [0.38, 0.2, -0.45] }),
    bakeGeometry(new BoxGeometry(0.28, 2.4, 0.28), { position: [0.65, 0.3, -0.25], rotation: [-0.42, -0.1, 0.48] }),
    bakeGeometry(new BoxGeometry(0.24, 2.1, 0.24), { position: [0.1, 0.5, 0.68], rotation: [0.52, 0.4, 0.15] }),
    bakeGeometry(new ConeGeometry(0.46, 1.35, 5), { position: [-1.15, 0.28, -0.55], rotation: [-0.22, 0.4, 0.28] }),
    bakeGeometry(new ConeGeometry(0.44, 1.25, 5), { position: [1.18, 0.24, 0.62], rotation: [0.24, -0.3, -0.3] })
  ]);
  const emberCoreGeo = fuseParts([
    bakeGeometry(new DodecahedronGeometry(1.18, 0), {
      position: [0, 0.18, 0],
      scale: [1.04, 0.72, 1.04]
    }),
    bakeGeometry(new OctahedronGeometry(0.32, 0), { position: [-0.48, 1.05, 0.28], scale: [0.8, 1.35, 0.8] }),
    bakeGeometry(new OctahedronGeometry(0.28, 0), { position: [0.52, 1.28, -0.32], scale: [0.75, 1.4, 0.75] }),
    bakeGeometry(new OctahedronGeometry(0.24, 0), { position: [0.06, 1.58, 0.14], scale: [0.7, 1.45, 0.7] })
  ]);
  geometries.push(charredBeamsGeo, emberCoreGeo);
  addShadowMesh(breachGroup, charredBeamsGeo, palette.charredWood, `${archetype}-charred-beams`);
  const emberCoreMesh = new Mesh(emberCoreGeo, palette.magmaCore);
  emberCoreMesh.name = `${archetype}-breach-embers`;
  breachGroup.add(emberCoreMesh);

  // أنقاض متدرجة وحطام السلاح الساقط على الأرض (مسبقة التوليد بالكامل مع استقبال الظلال دون عبء إلقائها)
  const lightRubbleGeo = createRubbleCluster(seed ^ 0x111, 10, 3.4, 4.9);
  const heavyRubbleGeo = createRubbleCluster(seed ^ 0x222, 16, 2.6, 5.8);
  const wreckedGeo = fuseParts([
    bakeGeometry(new BoxGeometry(1.85, 0.55, 1.35), {
      position: [3.9, 0.36, 1.8],
      rotation: [0.35, 0.62, -0.42]
    }),
    bakeGeometry(new CylinderGeometry(0.22, 0.28, 2.1, 7), {
      position: [4.2, 0.38, 2.3],
      rotation: [1.35, 0.4, 0.7]
    })
  ]);
  geometries.push(lightRubbleGeo, heavyRubbleGeo, wreckedGeo);

  const rubbleLight = addShadowMesh(root, lightRubbleGeo, palette.scorchedStone, `${archetype}-rubble-light`, false);
  const rubbleHeavy = addShadowMesh(root, heavyRubbleGeo, palette.scorchedStone, `${archetype}-rubble-heavy`, false);
  const wreckedTurret = addShadowMesh(root, wreckedGeo, palette.ironBound, `${archetype}-wrecked-turret`, false);
  rubbleLight.visible = false;
  rubbleHeavy.visible = false;
  wreckedTurret.visible = false;

  return {
    archetype,
    root,
    shaft,
    crown,
    turret,
    breachGroup,
    emberCoreMesh,
    rubbleLight,
    rubbleHeavy,
    wreckedTurret,
    stoneMaterial,
    glowMaterial,
    baseY: 1.6,
    phaseOffset
  };
}

export function createTowers(seed: number, library: MaterialLibrary, palette: Stage2Palette): TowersBundle {
  const group = new Group();
  group.name = "human-destructible-towers";
  const geometries: BufferGeometry[] = [];
  const materials: Material[] = [];
  const towers: DestructibleTowerInstance[] = [];

  // مواقع الأبراج الأربعة على ضفتي الطريق الرئيسي
  const placements: readonly { archetype: TowerArchetype; x: number; side: -1 | 1 }[] = [
    { archetype: "ballista", x: -16, side: -1 },
    { archetype: "pyre", x: 0, side: 1 },
    { archetype: "arcanum", x: 15, side: -1 },
    { archetype: "bastion", x: 26, side: 1 }
  ];

  for (let index = 0; index < TOWER_ARCHETYPES.length; index++) {
    const slot = placements[index];
    if (!slot) continue;
    const z = pathCenterZ(slot.x) + slot.side * 11.4;
    const y = sampleTerrainHeight(slot.x, z, seed);
    const instance = buildTowerInstance(
      slot.archetype,
      seed + index * 313,
      library,
      palette,
      geometries,
      materials,
      index * 1.45
    );
    instance.root.position.set(slot.x, y - 0.15, z);
    // توجيه الأبراج نحو الطريق ومقدم الجحافل الغربية
    instance.root.rotation.y = slot.side < 0 ? -0.35 : Math.PI + 0.35;
    towers.push(instance);
    group.add(instance.root);
  }

  const appliedPerTower: (DamageState | "inactive" | null)[] = [null, null, null, null];

  const applyTowerVisual = (
    tower: DestructibleTowerInstance,
    index: number,
    elapsedSeconds: number,
    active: boolean,
    state: DamageState,
    aimYaw?: number
  ): void => {
    const key: DamageState | "inactive" = active ? state : "inactive";
    if (appliedPerTower[index] !== key) {
      appliedPerTower[index] = key;
      tower.root.visible = active;
      if (!active) return;

      const metrics = getStructureDamageMetrics(state);
      tower.crown.visible = metrics.crownVisible;
      tower.turret.visible = metrics.turretVisible;
      tower.rubbleLight.visible = metrics.rubbleCountRatio >= 0.3;
      tower.rubbleHeavy.visible = metrics.rubbleCountRatio >= 0.7;
      tower.wreckedTurret.visible = !metrics.turretVisible;
      tower.breachGroup.visible = state === "critical" || state === "destroyed";
      tower.shaft.position.y = tower.baseY + metrics.sinkY;
      tower.shaft.rotation.x = metrics.tiltPitch * (index % 2 === 0 ? 1 : -1);
      tower.shaft.rotation.z = metrics.tiltRoll * (index % 2 === 0 ? 1 : -1);
      tower.stoneMaterial.color.copy(CLEAN_STONE).lerp(SCORCHED_STONE, metrics.scorchFactor);
    }

    if (!active) return;
    const metrics = getStructureDamageMetrics(state);

    if (tower.turret.visible) {
      const scanSpeed = state === "critical" ? 0.35 : 0.85;
      const phase = elapsedSeconds * scanSpeed + tower.phaseOffset;
      if (tower.archetype === "arcanum") {
        tower.turret.rotation.y = phase * 1.3;
        tower.turret.position.y = 8.25 + Math.sin(phase * 2.1) * 0.22;
      } else if (aimYaw !== undefined) {
        tower.turret.rotation.y = aimYaw - tower.root.rotation.y;
      } else {
        tower.turret.rotation.y = Math.sin(phase) * 0.55;
      }
    }

    if (tower.breachGroup.visible) {
      const emberPhase = elapsedSeconds * 3.1 + tower.phaseOffset;
      const emberScale = state === "destroyed" ? 1.08 : 0.92;
      tower.emberCoreMesh.position.y = Math.sin(emberPhase) * 0.12;
      tower.emberCoreMesh.rotation.y = emberPhase * 0.35;
      tower.emberCoreMesh.scale.setScalar(emberScale + Math.sin(emberPhase * 1.9) * 0.06);
    }

    if (tower.glowMaterial) {
      const pulse = 0.88 + Math.sin(elapsedSeconds * 3.4 + tower.phaseOffset) * 0.18;
      tower.glowMaterial.emissiveIntensity = 3.0 * metrics.emissiveScale * pulse;
    }
  };

  return {
    group,
    towers,
    geometries,
    materials,
    update(elapsedSeconds: number, state: DamageState): void {
      for (let index = 0; index < towers.length; index++) {
        const tower = towers[index];
        if (!tower) continue;
        applyTowerVisual(tower, index, elapsedSeconds, true, state);
      }
    },
    syncCombat(elapsedSeconds: number, states: readonly IndividualTowerVisualState[]): void {
      for (let index = 0; index < towers.length; index++) {
        const tower = towers[index];
        const combat = states[index];
        if (!tower || !combat) continue;
        applyTowerVisual(tower, index, elapsedSeconds, combat.active, combat.damageState, combat.aimYaw);
      }
    }
  };
}
