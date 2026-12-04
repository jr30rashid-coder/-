import {
  BoxGeometry,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  Group,
  Mesh,
  OctahedronGeometry,
  SphereGeometry,
  TorusGeometry,
  type Material
} from "three";
import { bakeGeometry, fuseParts } from "./meshBuilder";
import {
  computeMonsterPose,
  createNeutralPose,
  MONSTER_ARCHETYPES,
  type ActorAnimState,
  type ArticulatedPose,
  type MonsterArchetype
} from "./poseMath";
import type { Stage2Palette } from "./Stage2Palette";
import { pathCenterZ, sampleTerrainHeight } from "../world/heightfield";

export interface ArticulatedMonsterRig {
  archetype: MonsterArchetype;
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
  leftWing: Group | null;
  rightWing: Group | null;
  cape: Group | null;
  basePelvisY: number;
  phaseOffset: number;
}

export interface MonstersBundle {
  group: Group;
  rigs: readonly ArticulatedMonsterRig[];
  geometries: readonly BufferGeometry[];
  update(elapsedSeconds: number, state: ActorAnimState): void;
}

interface MonsterBlueprint {
  scale: number;
  hipWidth: number;
  legLength: number;
  shinLength: number;
  torsoHeight: number;
  shoulderWidth: number;
  upperArmLength: number;
  forearmLength: number;
  bodyMaterial: Material;
  accentMaterial: Material;
  glowMaterial: Material;
}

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

export function buildMonsterRig(
  archetype: MonsterArchetype,
  palette: Stage2Palette,
  geometries: BufferGeometry[],
  phaseOffset: number
): ArticulatedMonsterRig {
  const blueprintMap: Record<MonsterArchetype, MonsterBlueprint> = {
    imp: {
      scale: 0.92,
      hipWidth: 0.34,
      legLength: 0.56,
      shinLength: 0.54,
      torsoHeight: 0.78,
      shoulderWidth: 0.48,
      upperArmLength: 0.52,
      forearmLength: 0.54,
      bodyMaterial: palette.crimsonCarapace,
      accentMaterial: palette.boneHorn,
      glowMaterial: palette.abyssalEye
    },
    gargoyle: {
      scale: 1.08,
      hipWidth: 0.4,
      legLength: 0.62,
      shinLength: 0.58,
      torsoHeight: 0.92,
      shoulderWidth: 0.62,
      upperArmLength: 0.58,
      forearmLength: 0.56,
      bodyMaterial: palette.ashenHide,
      accentMaterial: palette.obsidianArmor,
      glowMaterial: palette.abyssalEye
    },
    juggernaut: {
      scale: 1.28,
      hipWidth: 0.52,
      legLength: 0.68,
      shinLength: 0.64,
      torsoHeight: 1.12,
      shoulderWidth: 0.86,
      upperArmLength: 0.68,
      forearmLength: 0.66,
      bodyMaterial: palette.obsidianArmor,
      accentMaterial: palette.crimsonCarapace,
      glowMaterial: palette.magmaCore
    },
    necromancer: {
      scale: 1.14,
      hipWidth: 0.36,
      legLength: 0.68,
      shinLength: 0.66,
      torsoHeight: 1.08,
      shoulderWidth: 0.56,
      upperArmLength: 0.58,
      forearmLength: 0.56,
      bodyMaterial: palette.necroticCloth,
      accentMaterial: palette.boneHorn,
      glowMaterial: palette.soulFlame
    },
    behemoth: {
      scale: 1.48,
      hipWidth: 0.62,
      legLength: 0.76,
      shinLength: 0.7,
      torsoHeight: 1.28,
      shoulderWidth: 1.02,
      upperArmLength: 0.78,
      forearmLength: 0.76,
      bodyMaterial: palette.obsidianArmor,
      accentMaterial: palette.ironBound,
      glowMaterial: palette.magmaCore
    }
  };

  const spec = blueprintMap[archetype];
  const root = new Group();
  root.name = `monster-${archetype}`;
  root.scale.setScalar(spec.scale);

  const basePelvisY = spec.legLength + spec.shinLength;
  const pelvis = new Group();
  pelvis.name = `${archetype}-pelvis`;
  pelvis.position.set(0, basePelvisY, 0);
  root.add(pelvis);

  // حوض الوحش ودرع الخصر
  const pelvisParts: BufferGeometry[] = [
    bakeGeometry(new BoxGeometry(spec.hipWidth * 1.65, 0.34, 0.42), { position: [0, 0, 0] }),
    bakeGeometry(new ConeGeometry(spec.hipWidth * 0.65, 0.48, 6), {
      position: [0, -0.24, 0.16],
      rotation: [Math.PI, 0, 0]
    })
  ];
  if (archetype === "imp") {
    pelvisParts.push(
      bakeGeometry(new ConeGeometry(0.11, 0.95, 6), {
        position: [0, 0.04, -0.56],
        rotation: [-1.18, 0, 0]
      })
    );
  }
  const pelvisGeo = fuseParts(pelvisParts);
  geometries.push(pelvisGeo);
  addShadowMesh(pelvis, pelvisGeo, spec.accentMaterial, `${archetype}-pelvis-mesh`, false);

  // الجذع والصفائح الصدرية
  const torso = new Group();
  torso.name = `${archetype}-torso`;
  torso.position.set(0, 0.14, 0);
  pelvis.add(torso);

  const chestWidth = spec.shoulderWidth * 1.42;
  const torsoParts: BufferGeometry[] = [
    bakeGeometry(new DodecahedronGeometry(chestWidth * 0.44, 0), {
      position: [0, spec.torsoHeight * 0.58, 0.04],
      scale: [1.08, spec.torsoHeight * 0.85, 0.78]
    }),
    bakeGeometry(new CylinderGeometry(chestWidth * 0.34, spec.hipWidth * 0.76, spec.torsoHeight * 0.58, 7), {
      position: [0, spec.torsoHeight * 0.3, 0]
    })
  ];
  // أشواك ظهرية للوحوش الهجومية
  if (archetype === "imp" || archetype === "behemoth" || archetype === "juggernaut") {
    for (let ridge = 0; ridge < 3; ridge++) {
      torsoParts.push(
        bakeGeometry(new ConeGeometry(0.11, 0.38, 5), {
          position: [0, spec.torsoHeight * (0.34 + ridge * 0.24), -0.32],
          rotation: [-0.72, 0, 0]
        })
      );
    }
  }
  const torsoGeo = fuseParts(torsoParts);
  geometries.push(torsoGeo);
  addShadowMesh(torso, torsoGeo, spec.bodyMaterial, `${archetype}-torso-mesh`);

  // نواة متوهجة وشقوق طاقة كتفية مدمجة في شبكة واحدة بلا عبء استدعاء رسم إضافي
  if (archetype === "juggernaut" || archetype === "behemoth" || archetype === "necromancer") {
    const coreParts: BufferGeometry[] = [
      bakeGeometry(new OctahedronGeometry(0.24, 0), {
        position: [0, spec.torsoHeight * 0.62, chestWidth * 0.35],
        scale: [1.05, 1.32, 0.58]
      }),
      bakeGeometry(new ConeGeometry(0.085, 0.42, 5), {
        position: [-spec.shoulderWidth * 0.88, spec.torsoHeight * 0.92, 0.06],
        rotation: [0.18, 0, 0.52]
      }),
      bakeGeometry(new ConeGeometry(0.085, 0.42, 5), {
        position: [spec.shoulderWidth * 0.88, spec.torsoHeight * 0.92, 0.06],
        rotation: [0.18, 0, -0.52]
      })
    ];
    const coreGeo = fuseParts(coreParts);
    geometries.push(coreGeo);
    const coreMesh = new Mesh(coreGeo, spec.glowMaterial);
    coreMesh.name = `${archetype}-core-glow`;
    torso.add(coreMesh);
  }

  // الرأس والفك السفلي المسنن والقرون والعيون المشتعلة
  const head = new Group();
  head.name = `${archetype}-head`;
  head.position.set(0, spec.torsoHeight + 0.08, 0.06);
  torso.add(head);

  const skullGeo = fuseParts([
    bakeGeometry(new DodecahedronGeometry(0.28, 0), {
      position: [0, 0.22, 0.04],
      scale: [0.95, 1.08, 1.12]
    }),
    bakeGeometry(new BoxGeometry(0.32, 0.15, 0.3), { position: [0, 0.05, 0.13] }),
    bakeGeometry(new ConeGeometry(0.042, 0.14, 4), { position: [-0.09, 0.12, 0.27] }),
    bakeGeometry(new ConeGeometry(0.042, 0.14, 4), { position: [0.09, 0.12, 0.27] })
  ]);
  geometries.push(skullGeo);
  addShadowMesh(head, skullGeo, spec.bodyMaterial, `${archetype}-skull`);

  const hornCurve = archetype === "behemoth" ? 0.85 : archetype === "necromancer" ? 0.18 : -0.45;
  const hornLength = archetype === "behemoth" ? 0.72 : 0.48;
  const hornsGeo = fuseParts([
    bakeGeometry(new ConeGeometry(0.09, hornLength, 6), {
      position: [-0.22, 0.42, 0.05],
      rotation: [hornCurve, 0, 0.48]
    }),
    bakeGeometry(new ConeGeometry(0.09, hornLength, 6), {
      position: [0.22, 0.42, 0.05],
      rotation: [hornCurve, 0, -0.48]
    })
  ]);
  geometries.push(hornsGeo);
  addShadowMesh(head, hornsGeo, spec.accentMaterial, `${archetype}-horns`, false);

  const eyesGeo = fuseParts([
    bakeGeometry(new SphereGeometry(0.055, 6, 5), { position: [-0.1, 0.24, 0.28] }),
    bakeGeometry(new SphereGeometry(0.055, 6, 5), { position: [0.1, 0.24, 0.28] })
  ]);
  geometries.push(eyesGeo);
  const eyesMesh = new Mesh(eyesGeo, spec.glowMaterial);
  eyesMesh.name = `${archetype}-eyes`;
  head.add(eyesMesh);

  // الأجنحة المفصلية للغرغول
  let leftWing: Group | null = null;
  let rightWing: Group | null = null;
  if (archetype === "gargoyle") {
    const buildWing = (side: -1 | 1): Group => {
      const wingGroup = new Group();
      wingGroup.name = `${archetype}-wing-${side < 0 ? "left" : "right"}`;
      wingGroup.position.set(side * 0.24, spec.torsoHeight * 0.76, -0.18);
      const wingGeo = fuseParts([
        bakeGeometry(new CylinderGeometry(0.06, 0.04, 1.35, 6), {
          position: [side * 0.62, 0.36, -0.1],
          rotation: [0, 0, side * -1.05]
        }),
        bakeGeometry(new ConeGeometry(0.68, 1.55, 4), {
          position: [side * 0.78, -0.05, -0.18],
          rotation: [0.22, 0, side * 1.18],
          scale: [1, 1, 0.16]
        }),
        bakeGeometry(new ConeGeometry(0.1, 0.34, 5), {
          position: [side * 1.2, 0.64, -0.08],
          rotation: [0, 0, side * -0.6]
        })
      ]);
      geometries.push(wingGeo);
      addShadowMesh(wingGroup, wingGeo, palette.obsidianArmor, `${archetype}-wing-mesh`);
      torso.add(wingGroup);
      return wingGroup;
    };
    leftWing = buildWing(-1);
    rightWing = buildWing(1);
  }

  // عباءة ممزقة لسيد الأرواح والمدمّر
  let cape: Group | null = null;
  if (archetype === "necromancer" || archetype === "juggernaut") {
    cape = new Group();
    cape.name = `${archetype}-cape`;
    cape.position.set(0, spec.torsoHeight * 0.88, -0.2);
    const capeGeo = fuseParts([
      bakeGeometry(new BoxGeometry(spec.shoulderWidth * 1.35, 1.38, 0.07), {
        position: [0, -0.68, -0.08],
        rotation: [0.12, 0, 0]
      }),
      bakeGeometry(new ConeGeometry(0.32, 0.55, 5), {
        position: [-0.24, -1.35, -0.14],
        rotation: [Math.PI, 0, 0],
        scale: [1, 1, 0.22]
      }),
      bakeGeometry(new ConeGeometry(0.32, 0.55, 5), {
        position: [0.24, -1.35, -0.14],
        rotation: [Math.PI, 0, 0],
        scale: [1, 1, 0.22]
      })
    ]);
    geometries.push(capeGeo);
    addShadowMesh(cape, capeGeo, palette.necroticCloth, `${archetype}-cape-mesh`);
    torso.add(cape);
  }

  // الأذرع العلوية والسفلية مع الأسلحة والمخالب
  const upperArmGeo = fuseParts([
    bakeGeometry(new DodecahedronGeometry(0.22, 0), {
      position: [0, 0.02, 0],
      scale: [1.15, 0.9, 1.1]
    }),
    bakeGeometry(new CylinderGeometry(0.14, 0.11, spec.upperArmLength, 7), {
      position: [0, -spec.upperArmLength * 0.5, 0]
    })
  ]);
  geometries.push(upperArmGeo);

  const buildArm = (side: -1 | 1): { arm: Group; forearm: Group } => {
    const arm = new Group();
    arm.name = `${archetype}-${side < 0 ? "left" : "right"}-arm`;
    arm.position.set(side * spec.shoulderWidth, spec.torsoHeight * 0.84, 0);
    addShadowMesh(arm, upperArmGeo, spec.accentMaterial, `${arm.name}-upper`, false);

    const forearm = new Group();
    forearm.name = `${archetype}-${side < 0 ? "left" : "right"}-forearm`;
    forearm.position.set(0, -spec.upperArmLength, 0);
    arm.add(forearm);

    const forearmParts: BufferGeometry[] = [
      bakeGeometry(new CylinderGeometry(0.13, 0.15, spec.forearmLength, 7), {
        position: [0, -spec.forearmLength * 0.5, 0]
      }),
      bakeGeometry(new BoxGeometry(0.24, 0.24, 0.26), {
        position: [0, -spec.forearmLength, 0.04]
      })
    ];

    // مخالب أو قبضات حصار مدرعة مدمجة لتقليل استدعاءات الرسم
    if (archetype === "imp" || archetype === "gargoyle") {
      for (const clawOffset of [-0.07, 0, 0.07]) {
        forearmParts.push(
          bakeGeometry(new ConeGeometry(0.035, 0.28, 5), {
            position: [clawOffset, -spec.forearmLength - 0.14, 0.14],
            rotation: [2.25, 0, 0]
          })
        );
      }
    } else if (archetype === "behemoth") {
      forearmParts.push(
        bakeGeometry(new BoxGeometry(0.42, 0.44, 0.48), {
          position: [0, -spec.forearmLength - 0.06, 0.08]
        }),
        bakeGeometry(new ConeGeometry(0.09, 0.32, 5), {
          position: [0, -spec.forearmLength - 0.06, 0.42],
          rotation: [Math.PI / 2, 0, 0]
        })
      );
    }

    const forearmGeo = fuseParts(forearmParts);
    geometries.push(forearmGeo);
    addShadowMesh(
      forearm,
      forearmGeo,
      archetype === "behemoth" ? palette.ironBound : spec.bodyMaterial,
      `${forearm.name}-mesh`
    );

    // أسلحة مميزة في اليد اليمنى
    if (side === 1 && archetype === "juggernaut") {
      const maulGeo = fuseParts([
        bakeGeometry(new CylinderGeometry(0.055, 0.065, 1.55, 7), {
          position: [0, -spec.forearmLength, 0.52],
          rotation: [Math.PI / 2, 0, 0]
        }),
        bakeGeometry(new BoxGeometry(0.52, 0.44, 0.44), {
          position: [0, -spec.forearmLength, 1.24]
        }),
        bakeGeometry(new ConeGeometry(0.12, 0.34, 5), {
          position: [0, -spec.forearmLength + 0.32, 1.24]
        })
      ]);
      geometries.push(maulGeo);
      addShadowMesh(forearm, maulGeo, palette.ironBound, "juggernaut-war-maul");
    } else if (side === 1 && archetype === "necromancer") {
      const staffShaftGeo = fuseParts([
        bakeGeometry(new CylinderGeometry(0.045, 0.055, 2.15, 7), {
          position: [0, -spec.forearmLength + 0.2, 0.35],
          rotation: [0.42, 0, 0]
        }),
        bakeGeometry(new TorusGeometry(0.18, 0.035, 6, 12), {
          position: [0, -spec.forearmLength + 1.12, 0.78],
          rotation: [0.42, 0, 0]
        })
      ]);
      const orbGeo = bakeGeometry(new OctahedronGeometry(0.13, 0), {
        position: [0, -spec.forearmLength + 1.12, 0.78]
      });
      geometries.push(staffShaftGeo, orbGeo);
      addShadowMesh(forearm, staffShaftGeo, palette.boneHorn, "necromancer-staff");
      const orbMesh = new Mesh(orbGeo, palette.soulFlame);
      orbMesh.name = "necromancer-soul-orb";
      forearm.add(orbMesh);
    }

    torso.add(arm);
    return { arm, forearm };
  };

  const leftArmPair = buildArm(-1);
  const rightArmPair = buildArm(1);

  // الأرجل المفصلية (الفخذ + الساق + القدم)
  const thighGeo = bakeGeometry(new CylinderGeometry(0.17, 0.13, spec.legLength, 7), {
    position: [0, -spec.legLength * 0.5, 0]
  });
  const shinGeo = fuseParts([
    bakeGeometry(new CylinderGeometry(0.13, 0.11, spec.shinLength, 7), {
      position: [0, -spec.shinLength * 0.5, 0]
    }),
    bakeGeometry(new BoxGeometry(0.24, 0.14, 0.38), {
      position: [0, -spec.shinLength + 0.05, 0.08]
    })
  ]);
  geometries.push(thighGeo, shinGeo);

  const buildLeg = (side: -1 | 1): { leg: Group; shin: Group } => {
    const leg = new Group();
    leg.name = `${archetype}-${side < 0 ? "left" : "right"}-leg`;
    leg.position.set(side * spec.hipWidth, -0.06, 0);
    addShadowMesh(leg, thighGeo, spec.bodyMaterial, `${leg.name}-thigh`, false);

    const shin = new Group();
    shin.name = `${archetype}-${side < 0 ? "left" : "right"}-shin`;
    shin.position.set(0, -spec.legLength, 0);
    addShadowMesh(shin, shinGeo, spec.accentMaterial, `${shin.name}-mesh`);
    leg.add(shin);
    pelvis.add(leg);
    return { leg, shin };
  };

  const leftLegPair = buildLeg(-1);
  const rightLegPair = buildLeg(1);

  return {
    archetype,
    root,
    pelvis,
    torso,
    head,
    leftArm: leftArmPair.arm,
    leftForearm: leftArmPair.forearm,
    rightArm: rightArmPair.arm,
    rightForearm: rightArmPair.forearm,
    leftLeg: leftLegPair.leg,
    leftShin: leftLegPair.shin,
    rightLeg: rightLegPair.leg,
    rightShin: rightLegPair.shin,
    leftWing,
    rightWing,
    cape,
    basePelvisY,
    phaseOffset
  };
}

export function applyMonsterPose(rig: ArticulatedMonsterRig, pose: ArticulatedPose): void {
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
  if (rig.leftWing) {
    rig.leftWing.rotation.y = -pose.wingSpread;
    rig.leftWing.rotation.z = pose.wingSpread * 0.35;
  }
  if (rig.rightWing) {
    rig.rightWing.rotation.y = pose.wingSpread;
    rig.rightWing.rotation.z = -pose.wingSpread * 0.35;
  }
  if (rig.cape) {
    rig.cape.rotation.x = pose.capeSweep;
  }
}

export function createMonsters(seed: number, palette: Stage2Palette): MonstersBundle {
  const group = new Group();
  group.name = "dark-horde-monsters";
  const geometries: BufferGeometry[] = [];
  const rigs: ArticulatedMonsterRig[] = [];

  // تشكيل طليعة الهجوم على الطريق الغربي باتجاه القلعة
  const placements: readonly { archetype: MonsterArchetype; x: number; zOffset: number }[] = [
    { archetype: "behemoth", x: -34.5, zOffset: -0.4 },
    { archetype: "juggernaut", x: -40.5, zOffset: -3.2 },
    { archetype: "imp", x: -39.5, zOffset: 3.1 },
    { archetype: "gargoyle", x: -47, zOffset: -2.8 },
    { archetype: "necromancer", x: -51.5, zOffset: 2.5 }
  ];

  for (let index = 0; index < MONSTER_ARCHETYPES.length; index++) {
    const slot = placements[index];
    if (!slot) continue;
    const z = pathCenterZ(slot.x) + slot.zOffset;
    const y = sampleTerrainHeight(slot.x, z, seed);
    const roadSlope = Math.atan2(pathCenterZ(slot.x + 1) - pathCenterZ(slot.x - 1), 2);
    const rig = buildMonsterRig(slot.archetype, palette, geometries, index * 1.17);
    rig.root.position.set(slot.x, y, z);
    rig.root.rotation.y = Math.PI / 2 - roadSlope;
    rigs.push(rig);
    group.add(rig.root);
  }

  const scratchPose = createNeutralPose();

  return {
    group,
    rigs,
    geometries,
    update(elapsedSeconds: number, state: ActorAnimState): void {
      const surge = state === "attack" ? 1.24 : state === "hit" ? 0.78 : 1;
      const pulse = 0.92 + Math.sin(elapsedSeconds * 3.8) * 0.14;
      palette.abyssalEye.emissiveIntensity = 2.8 * surge * pulse;
      palette.magmaCore.emissiveIntensity = 3.2 * surge * pulse;
      for (const rig of rigs) {
        computeMonsterPose(rig.archetype, state, elapsedSeconds, rig.phaseOffset, scratchPose);
        applyMonsterPose(rig, scratchPose);
      }
    }
  };
}
