import {
  BoxGeometry,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  SphereGeometry,
  type Material
} from "three";
import { bakeGeometry, fuseParts } from "./meshBuilder";
import {
  computePaladinPose,
  createNeutralPose,
  type ActorAnimState,
  type ArticulatedPose,
  type PaladinRank
} from "./poseMath";
import type { Stage2Palette } from "./Stage2Palette";
import { pathCenterZ, sampleTerrainHeight } from "../world/heightfield";

export interface ArticulatedPaladinRig {
  rank: PaladinRank;
  root: Group;
  pelvis: Group;
  torso: Group;
  head: Group;
  leftArm: Group;
  leftForearm: Group;
  rightArm: Group;
  rightForearm: Group;
  leftLeg: Group;
  leftShin: Group;
  rightLeg: Group;
  rightShin: Group;
  cape: Group;
  basePelvisY: number;
  phaseOffset: number;
}

export interface PaladinsBundle {
  group: Group;
  rigs: readonly ArticulatedPaladinRig[];
  geometries: readonly BufferGeometry[];
  update(elapsedSeconds: number, state: ActorAnimState): void;
}

interface RankGeometries {
  pelvis: BufferGeometry;
  tabard: BufferGeometry;
  cuirass: BufferGeometry;
  trim: BufferGeometry;
  helm: BufferGeometry;
  crest: BufferGeometry;
  cape: BufferGeometry;
  upperArm: BufferGeometry;
  leftForearm: BufferGeometry;
  rightForearmArmed: BufferGeometry;
  shieldBody: BufferGeometry;
  shieldBoss: BufferGeometry;
  weaponGold: BufferGeometry;
  thigh: BufferGeometry;
  shin: BufferGeometry;
}

function addPartMesh(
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

function createRankGeometries(rank: PaladinRank, geometries: BufferGeometry[]): RankGeometries {
  const pelvis = bakeGeometry(new BoxGeometry(0.56, 0.28, 0.36), { position: [0, 0, 0] });
  const tabard = fuseParts([
    bakeGeometry(new BoxGeometry(0.46, 0.62, 0.08), { position: [0, -0.34, 0.2], rotation: [-0.08, 0, 0] }),
    bakeGeometry(new BoxGeometry(0.46, 0.56, 0.08), { position: [0, -0.32, -0.2], rotation: [0.08, 0, 0] })
  ]);

  const cuirass = fuseParts([
    bakeGeometry(new CylinderGeometry(0.38, 0.31, 0.92, 8), { position: [0, 0.48, 0], scale: [1.18, 1, 0.85] }),
    bakeGeometry(new SphereGeometry(0.24, 8, 6), { position: [-0.48, 0.84, 0], scale: [1.1, 0.85, 1.05] }),
    bakeGeometry(new SphereGeometry(0.24, 8, 6), { position: [0.48, 0.84, 0], scale: [1.1, 0.85, 1.05] })
  ]);

  const trim = fuseParts([
    bakeGeometry(new BoxGeometry(0.34, 0.34, 0.08), {
      position: [0, 0.56, 0.31],
      rotation: [0, 0, Math.PI / 4]
    }),
    bakeGeometry(new BoxGeometry(1.06, 0.1, 0.42), { position: [0, 0.88, 0] })
  ]);

  const helm = fuseParts([
    bakeGeometry(new CylinderGeometry(0.21, 0.23, 0.38, 8), { position: [0, 0.2, 0] }),
    bakeGeometry(new SphereGeometry(0.22, 8, 6), { position: [0, 0.34, 0] }),
    bakeGeometry(new BoxGeometry(0.28, 0.14, 0.14), { position: [0, 0.18, 0.18] })
  ]);

  const crestParts: BufferGeometry[] = [
    bakeGeometry(new BoxGeometry(0.08, 0.18, 0.42), { position: [0, 0.48, -0.02] })
  ];
  if (rank === "archmarshal" || rank === "templar") {
    crestParts.push(
      bakeGeometry(new ConeGeometry(0.12, rank === "archmarshal" ? 0.52 : 0.34, 6), {
        position: [0, 0.58, -0.14],
        rotation: [-0.55, 0, 0]
      })
    );
  }
  const crest = fuseParts(crestParts);

  const capeHeight = rank === "archmarshal" ? 1.48 : rank === "templar" ? 1.32 : 1.05;
  const cape = bakeGeometry(new BoxGeometry(0.84, capeHeight, 0.06), {
    position: [0, -capeHeight * 0.5, -0.06],
    rotation: [0.1, 0, 0]
  });

  const upperArm = bakeGeometry(new CylinderGeometry(0.12, 0.1, 0.52, 7), { position: [0, -0.26, 0] });
  const leftForearm = fuseParts([
    bakeGeometry(new CylinderGeometry(0.11, 0.12, 0.5, 7), { position: [0, -0.25, 0] }),
    bakeGeometry(new BoxGeometry(0.18, 0.18, 0.2), { position: [0, -0.5, 0.03] })
  ]);

  // الدرع بحسب الرتبة: درع برجي لفرسان الهيكل، ودرع الفرسان للطليعة، وترس شمسي للقائد
  const shieldWidth = rank === "templar" ? 0.72 : rank === "vanguard" ? 0.64 : 0.54;
  const shieldHeight = rank === "templar" ? 1.24 : rank === "vanguard" ? 0.96 : 0.78;
  const shieldBody = fuseParts([
    bakeGeometry(new BoxGeometry(shieldWidth, shieldHeight * 0.72, 0.09), {
      position: [-0.14, -0.34, 0.22]
    }),
    bakeGeometry(new ConeGeometry(shieldWidth * 0.52, shieldHeight * 0.38, 4), {
      position: [-0.14, -0.34 - shieldHeight * 0.5, 0.22],
      rotation: [Math.PI, Math.PI / 4, 0],
      scale: [1, 1, 0.22]
    })
  ]);
  const shieldBoss = fuseParts([
    bakeGeometry(new SphereGeometry(0.13, 8, 6), {
      position: [-0.14, -0.32, 0.28],
      scale: [1, 1, 0.45]
    }),
    bakeGeometry(new BoxGeometry(shieldWidth + 0.05, 0.08, 0.11), {
      position: [-0.14, -0.02, 0.22]
    })
  ]);

  // السلاح بحسب الرتبة: سيف عريض، أو مطرد طويل، أو مطرقة حرب مذهبة
  let weaponSteel: BufferGeometry;
  let weaponGold: BufferGeometry;
  if (rank === "templar") {
    weaponSteel = fuseParts([
      bakeGeometry(new CylinderGeometry(0.035, 0.04, 2.05, 6), {
        position: [0, -0.46, 0.55],
        rotation: [Math.PI / 2, 0, 0]
      }),
      bakeGeometry(new ConeGeometry(0.09, 0.48, 4), {
        position: [0, -0.46, 1.72],
        rotation: [Math.PI / 2, 0, 0]
      }),
      bakeGeometry(new BoxGeometry(0.06, 0.38, 0.26), {
        position: [0, -0.28, 1.38]
      })
    ]);
    weaponGold = bakeGeometry(new CylinderGeometry(0.065, 0.065, 0.22, 6), {
      position: [0, -0.46, 1.38],
      rotation: [Math.PI / 2, 0, 0]
    });
  } else if (rank === "archmarshal") {
    weaponSteel = fuseParts([
      bakeGeometry(new CylinderGeometry(0.04, 0.045, 1.42, 6), {
        position: [0, -0.48, 0.48],
        rotation: [Math.PI / 2, 0, 0]
      }),
      bakeGeometry(new BoxGeometry(0.46, 0.28, 0.28), {
        position: [0, -0.48, 1.16]
      })
    ]);
    weaponGold = fuseParts([
      bakeGeometry(new BoxGeometry(0.5, 0.12, 0.32), { position: [0, -0.48, 1.16] }),
      bakeGeometry(new ConeGeometry(0.08, 0.24, 5), {
        position: [0, -0.48, 1.38],
        rotation: [Math.PI / 2, 0, 0]
      })
    ]);
  } else {
    weaponSteel = fuseParts([
      bakeGeometry(new BoxGeometry(0.05, 0.12, 1.12), { position: [0, -0.48, 0.72] }),
      bakeGeometry(new ConeGeometry(0.075, 0.28, 4), {
        position: [0, -0.48, 1.38],
        rotation: [Math.PI / 2, Math.PI / 4, 0],
        scale: [0.45, 1, 1]
      })
    ]);
    weaponGold = fuseParts([
      bakeGeometry(new BoxGeometry(0.32, 0.08, 0.09), { position: [0, -0.48, 0.16] }),
      bakeGeometry(new SphereGeometry(0.065, 6, 5), { position: [0, -0.48, -0.08] })
    ]);
  }

  const rightForearmArmed = fuseParts([
    bakeGeometry(new CylinderGeometry(0.11, 0.12, 0.5, 7), { position: [0, -0.25, 0] }),
    bakeGeometry(new BoxGeometry(0.18, 0.18, 0.2), { position: [0, -0.5, 0.03] }),
    weaponSteel
  ]);

  const thigh = bakeGeometry(new CylinderGeometry(0.14, 0.11, 0.58, 7), { position: [0, -0.29, 0] });
  const shin = fuseParts([
    bakeGeometry(new CylinderGeometry(0.11, 0.1, 0.56, 7), { position: [0, -0.28, 0] }),
    bakeGeometry(new BoxGeometry(0.2, 0.13, 0.34), { position: [0, -0.52, 0.07] })
  ]);

  const created = [
    pelvis,
    tabard,
    cuirass,
    trim,
    helm,
    crest,
    cape,
    upperArm,
    leftForearm,
    rightForearmArmed,
    shieldBody,
    shieldBoss,
    weaponGold,
    thigh,
    shin
  ];
  geometries.push(...created);

  return {
    pelvis,
    tabard,
    cuirass,
    trim,
    helm,
    crest,
    cape,
    upperArm,
    leftForearm,
    rightForearmArmed,
    shieldBody,
    shieldBoss,
    weaponGold,
    thigh,
    shin
  };
}

function instantiatePaladin(
  rank: PaladinRank,
  geo: RankGeometries,
  palette: Stage2Palette,
  phaseOffset: number
): ArticulatedPaladinRig {
  const scale = rank === "archmarshal" ? 1.18 : rank === "templar" ? 1.1 : 1.02;
  const root = new Group();
  root.name = `paladin-${rank}`;
  root.scale.setScalar(scale);

  const basePelvisY = 1.14;
  const pelvis = new Group();
  pelvis.position.set(0, basePelvisY, 0);
  addPartMesh(pelvis, geo.pelvis, palette.steelPlate, `${rank}-pelvis`, false);
  addPartMesh(pelvis, geo.tabard, palette.sunTabard, `${rank}-tabard`, false);
  root.add(pelvis);

  const torso = new Group();
  torso.position.set(0, 0.12, 0);
  addPartMesh(torso, geo.cuirass, palette.steelPlate, `${rank}-cuirass`, true);
  addPartMesh(torso, geo.trim, palette.gildedTrim, `${rank}-trim`, false);
  pelvis.add(torso);

  const head = new Group();
  head.position.set(0, 0.96, 0);
  addPartMesh(head, geo.helm, palette.steelPlate, `${rank}-helm`, true);
  addPartMesh(head, geo.crest, palette.gildedTrim, `${rank}-crest`, false);
  torso.add(head);

  const cape = new Group();
  cape.position.set(0, 0.88, -0.22);
  addPartMesh(cape, geo.cape, palette.templarCape, `${rank}-cape`, true);
  torso.add(cape);

  const leftArm = new Group();
  leftArm.position.set(-0.48, 0.82, 0);
  addPartMesh(leftArm, geo.upperArm, palette.steelPlate, `${rank}-left-arm`, false);
  const leftForearm = new Group();
  leftForearm.position.set(0, -0.52, 0);
  addPartMesh(leftForearm, geo.leftForearm, palette.steelPlate, `${rank}-left-forearm`, false);
  addPartMesh(leftForearm, geo.shieldBody, palette.sunTabard, `${rank}-shield`, true);
  addPartMesh(leftForearm, geo.shieldBoss, palette.gildedTrim, `${rank}-shield-boss`, false);
  leftArm.add(leftForearm);
  torso.add(leftArm);

  const rightArm = new Group();
  rightArm.position.set(0.48, 0.82, 0);
  addPartMesh(rightArm, geo.upperArm, palette.steelPlate, `${rank}-right-arm`, false);
  const rightForearm = new Group();
  rightForearm.position.set(0, -0.52, 0);
  addPartMesh(rightForearm, geo.rightForearmArmed, palette.steelPlate, `${rank}-right-forearm-armed`, true);
  addPartMesh(rightForearm, geo.weaponGold, palette.gildedTrim, `${rank}-weapon-hilt`, false);
  rightArm.add(rightForearm);
  torso.add(rightArm);

  const leftLeg = new Group();
  leftLeg.position.set(-0.22, -0.06, 0);
  addPartMesh(leftLeg, geo.thigh, palette.steelPlate, `${rank}-left-thigh`, true);
  const leftShin = new Group();
  leftShin.position.set(0, -0.58, 0);
  addPartMesh(leftShin, geo.shin, palette.steelPlate, `${rank}-left-shin`, false);
  leftLeg.add(leftShin);
  pelvis.add(leftLeg);

  const rightLeg = new Group();
  rightLeg.position.set(0.22, -0.06, 0);
  addPartMesh(rightLeg, geo.thigh, palette.steelPlate, `${rank}-right-thigh`, true);
  const rightShin = new Group();
  rightShin.position.set(0, -0.58, 0);
  addPartMesh(rightShin, geo.shin, palette.steelPlate, `${rank}-right-shin`, false);
  rightLeg.add(rightShin);
  pelvis.add(rightLeg);

  return {
    rank,
    root,
    pelvis,
    torso,
    head,
    leftArm,
    leftForearm,
    rightArm,
    rightForearm,
    leftLeg,
    leftShin,
    rightLeg,
    rightShin,
    cape,
    basePelvisY,
    phaseOffset
  };
}

function applyPaladinPose(rig: ArticulatedPaladinRig, pose: ArticulatedPose): void {
  rig.pelvis.position.y = rig.basePelvisY + pose.pelvisY;
  rig.pelvis.rotation.x = pose.pelvisPitch;
  rig.pelvis.rotation.z = pose.pelvisRoll;
  rig.torso.rotation.x = pose.torsoPitch;
  rig.torso.rotation.y = pose.torsoYaw;
  rig.head.rotation.x = pose.headPitch;
  rig.head.rotation.y = pose.headYaw;
  rig.leftArm.rotation.x = pose.leftArmPitch;
  rig.leftForearm.rotation.x = pose.leftForearmPitch;
  rig.rightArm.rotation.x = pose.rightArmPitch;
  rig.rightForearm.rotation.x = pose.rightForearmPitch;
  rig.leftLeg.rotation.x = pose.leftLegPitch;
  rig.leftShin.rotation.x = pose.leftShinPitch;
  rig.rightLeg.rotation.x = pose.rightLegPitch;
  rig.rightShin.rotation.x = pose.rightShinPitch;
  rig.cape.rotation.x = pose.capeSweep;
}

export function createPaladins(seed: number, palette: Stage2Palette): PaladinsBundle {
  const group = new Group();
  group.name = "human-paladin-garrison";
  const geometries: BufferGeometry[] = [];
  const rigs: ArticulatedPaladinRig[] = [];

  const rankSets: Record<PaladinRank, RankGeometries> = {
    vanguard: createRankGeometries("vanguard", geometries),
    templar: createRankGeometries("templar", geometries),
    archmarshal: createRankGeometries("archmarshal", geometries)
  };

  // تشكيل دفاعي متدرج أمام القلعة باتجاه الغرب (-X)
  const placements: readonly { rank: PaladinRank; x: number; zOffset: number }[] = [
    { rank: "vanguard", x: 29, zOffset: -2.4 },
    { rank: "vanguard", x: 29, zOffset: 2.4 },
    { rank: "templar", x: 35, zOffset: -3.2 },
    { rank: "templar", x: 35, zOffset: 3.2 },
    { rank: "archmarshal", x: 41, zOffset: -1.6 },
    { rank: "archmarshal", x: 41, zOffset: 1.6 }
  ];

  for (let index = 0; index < placements.length; index++) {
    const slot = placements[index];
    if (!slot) continue;
    const z = pathCenterZ(slot.x) + slot.zOffset;
    const y = sampleTerrainHeight(slot.x, z, seed);
    const roadSlope = Math.atan2(pathCenterZ(slot.x + 1) - pathCenterZ(slot.x - 1), 2);
    const rig = instantiatePaladin(slot.rank, rankSets[slot.rank], palette, index * 0.93);
    rig.root.position.set(slot.x, y, z);
    // يتجه الفرسان غربًا نحو جحافل الظلام القادمة
    rig.root.rotation.y = -Math.PI / 2 - roadSlope;
    rigs.push(rig);
    group.add(rig.root);
  }

  const scratchPose = createNeutralPose();

  return {
    group,
    rigs,
    geometries,
    update(elapsedSeconds: number, state: ActorAnimState): void {
      for (const rig of rigs) {
        computePaladinPose(rig.rank, state, elapsedSeconds, rig.phaseOffset, scratchPose);
        applyPaladinPose(rig, scratchPose);
      }
    }
  };
}
