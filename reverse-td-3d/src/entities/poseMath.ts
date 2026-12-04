export const MONSTER_ARCHETYPES = ["imp", "gargoyle", "juggernaut", "necromancer", "behemoth"] as const;
export type MonsterArchetype = (typeof MONSTER_ARCHETYPES)[number];

export const PALADIN_RANKS = ["vanguard", "templar", "archmarshal"] as const;
export type PaladinRank = (typeof PALADIN_RANKS)[number];

export const TOWER_ARCHETYPES = ["ballista", "pyre", "arcanum", "bastion"] as const;
export type TowerArchetype = (typeof TOWER_ARCHETYPES)[number];

export const ACTOR_ANIM_STATES = ["idle", "march", "attack", "hit"] as const;
export type ActorAnimState = (typeof ACTOR_ANIM_STATES)[number];
export const ANIM_SELECTIONS = ["idle", "march", "attack", "hit", "cycle"] as const;
export type AnimSelection = (typeof ANIM_SELECTIONS)[number];

export const DAMAGE_STATES = ["intact", "damaged", "critical", "destroyed"] as const;
export type DamageState = (typeof DAMAGE_STATES)[number];
export const DAMAGE_SELECTIONS = ["intact", "damaged", "critical", "destroyed", "cycle"] as const;
export type DamageSelection = (typeof DAMAGE_SELECTIONS)[number];

export const PORTAL_STATES = ["surging", "awakening", "unstable", "dormant"] as const;
export type PortalState = (typeof PORTAL_STATES)[number];

export const FOCUS_PRESETS = ["overview", "portal", "monsters", "towers", "paladins", "castle"] as const;
export type FocusPreset = (typeof FOCUS_PRESETS)[number];

export interface ArticulatedPose {
  pelvisY: number;
  pelvisPitch: number;
  pelvisRoll: number;
  torsoPitch: number;
  torsoYaw: number;
  headPitch: number;
  headYaw: number;
  leftArmPitch: number;
  leftForearmPitch: number;
  rightArmPitch: number;
  rightForearmPitch: number;
  leftLegPitch: number;
  leftShinPitch: number;
  rightLegPitch: number;
  rightShinPitch: number;
  wingSpread: number;
  capeSweep: number;
  weaponGlow: number;
}

export interface StructureDamageMetrics {
  crownVisible: boolean;
  turretVisible: boolean;
  rubbleCountRatio: number;
  tiltPitch: number;
  tiltRoll: number;
  sinkY: number;
  scorchFactor: number;
  emissiveScale: number;
  smokeIntensity: number;
  portcullisDrop: number;
}

export interface PortalVisualMetrics {
  swirlSpeed: number;
  coreIntensity: number;
  lightIntensity: number;
  shardOrbitSpeed: number;
  shardRadiusScale: number;
}

export function isFocusPreset(value: string | null): value is FocusPreset {
  return value !== null && (FOCUS_PRESETS as readonly string[]).includes(value);
}

export function isAnimSelection(value: string | null): value is AnimSelection {
  return value === "cycle" || (value !== null && (ACTOR_ANIM_STATES as readonly string[]).includes(value));
}

export function isDamageSelection(value: string | null): value is DamageSelection {
  return value === "cycle" || (value !== null && (DAMAGE_STATES as readonly string[]).includes(value));
}

export function createNeutralPose(): ArticulatedPose {
  return {
    pelvisY: 0,
    pelvisPitch: 0,
    pelvisRoll: 0,
    torsoPitch: 0,
    torsoYaw: 0,
    headPitch: 0,
    headYaw: 0,
    leftArmPitch: 0,
    leftForearmPitch: 0,
    rightArmPitch: 0,
    rightForearmPitch: 0,
    leftLegPitch: 0,
    leftShinPitch: 0,
    rightLegPitch: 0,
    rightShinPitch: 0,
    wingSpread: 0,
    capeSweep: 0,
    weaponGlow: 1
  };
}

export function resetPose(out: ArticulatedPose): ArticulatedPose {
  out.pelvisY = 0;
  out.pelvisPitch = 0;
  out.pelvisRoll = 0;
  out.torsoPitch = 0;
  out.torsoYaw = 0;
  out.headPitch = 0;
  out.headYaw = 0;
  out.leftArmPitch = 0;
  out.leftForearmPitch = 0;
  out.rightArmPitch = 0;
  out.rightForearmPitch = 0;
  out.leftLegPitch = 0;
  out.leftShinPitch = 0;
  out.rightLegPitch = 0;
  out.rightShinPitch = 0;
  out.wingSpread = 0;
  out.capeSweep = 0;
  out.weaponGlow = 1;
  return out;
}

export function resolveActiveAnimState(selection: AnimSelection, elapsedSeconds: number): ActorAnimState {
  if (selection !== "cycle") return selection;
  const safeElapsed = Math.max(0, elapsedSeconds);
  const slot = Math.floor(safeElapsed / 3.2) % ACTOR_ANIM_STATES.length;
  return ACTOR_ANIM_STATES[slot] ?? "idle";
}

export function resolveActiveDamageState(selection: DamageSelection, elapsedSeconds: number): DamageState {
  if (selection !== "cycle") return selection;
  const safeElapsed = Math.max(0, elapsedSeconds);
  const slot = Math.floor(safeElapsed / 3.8) % DAMAGE_STATES.length;
  return DAMAGE_STATES[slot] ?? "intact";
}

export function resolvePortalState(damageState: DamageState): PortalState {
  switch (damageState) {
    case "intact":
      return "surging";
    case "damaged":
      return "awakening";
    case "critical":
      return "unstable";
    case "destroyed":
      return "dormant";
  }
}

const MONSTER_TEMPO: Record<MonsterArchetype, number> = {
  imp: 5.4,
  gargoyle: 4.1,
  juggernaut: 2.35,
  necromancer: 2.8,
  behemoth: 1.85
};

const MONSTER_STRIDE: Record<MonsterArchetype, number> = {
  imp: 0.78,
  gargoyle: 0.36,
  juggernaut: 0.56,
  necromancer: 0.42,
  behemoth: 0.5
};

/** حساب وضعية المفاصل لوحوش الظلام دون أي تخصيص للذاكرة أثناء الإطار. */
export function computeMonsterPose(
  archetype: MonsterArchetype,
  state: ActorAnimState,
  elapsedSeconds: number,
  phaseOffset: number,
  out: ArticulatedPose
): ArticulatedPose {
  resetPose(out);
  const tempo = MONSTER_TEMPO[archetype];
  const stride = MONSTER_STRIDE[archetype];
  const phase = elapsedSeconds * tempo + phaseOffset;
  const winged = archetype === "gargoyle";
  const caster = archetype === "necromancer";
  const heavy = archetype === "juggernaut" || archetype === "behemoth";

  if (state === "idle") {
    const breath = Math.sin(phase * 0.55);
    out.pelvisY = winged ? 0.55 + breath * 0.16 : Math.abs(breath) * 0.04;
    out.torsoPitch = archetype === "imp" ? 0.24 + breath * 0.04 : 0.08 + breath * 0.03;
    out.headYaw = Math.sin(phase * 0.38) * 0.22;
    out.headPitch = Math.cos(phase * 0.44) * 0.07;
    out.leftArmPitch = -0.22 + breath * 0.06;
    out.rightArmPitch = caster ? -0.48 + breath * 0.08 : -0.22 - breath * 0.06;
    out.leftForearmPitch = -0.35;
    out.rightForearmPitch = caster ? -0.55 : -0.38;
    out.wingSpread = winged ? 0.38 + breath * 0.28 : 0;
    out.capeSweep = 0.12 + Math.sin(phase * 0.7) * 0.08;
    out.weaponGlow = 1 + breath * 0.22;
    return out;
  }

  if (state === "march") {
    const step = Math.sin(phase);
    const counter = Math.cos(phase);
    const bounce = Math.abs(step);
    out.pelvisY = winged ? 0.72 + Math.sin(phase * 1.4) * 0.22 : bounce * (heavy ? 0.11 : 0.15);
    out.pelvisRoll = step * (heavy ? 0.08 : 0.05);
    out.torsoPitch = (archetype === "imp" ? 0.34 : 0.16) + bounce * 0.05;
    out.torsoYaw = -step * 0.14;
    out.headPitch = -0.06 + bounce * 0.04;
    out.headYaw = step * 0.08;
    out.leftLegPitch = step * stride;
    out.rightLegPitch = -step * stride;
    out.leftShinPitch = Math.max(0, -counter) * stride * 0.85;
    out.rightShinPitch = Math.max(0, counter) * stride * 0.85;
    out.leftArmPitch = -step * stride * 0.78 - 0.18;
    out.rightArmPitch = caster ? -0.56 + step * 0.18 : step * stride * 0.78 - 0.18;
    out.leftForearmPitch = -0.42 - Math.max(0, step) * 0.25;
    out.rightForearmPitch = caster ? -0.62 : -0.42 - Math.max(0, -step) * 0.25;
    out.wingSpread = winged ? 0.52 + Math.sin(phase * 1.4) * 0.42 : 0;
    out.capeSweep = 0.28 + bounce * 0.18;
    out.weaponGlow = 1.15 + bounce * 0.25;
    return out;
  }

  if (state === "attack") {
    const cycle = (((phase * 0.42) % 1) + 1) % 1;
    const windup = cycle < 0.42 ? cycle / 0.42 : 0;
    const strike = cycle >= 0.42 && cycle < 0.68 ? (cycle - 0.42) / 0.26 : 0;
    const recover = cycle >= 0.68 ? 1 - (cycle - 0.68) / 0.32 : 0;
    const lunge = strike > 0 ? Math.sin(strike * Math.PI) : -windup * 0.45 + recover * 0.25;

    out.pelvisY = winged ? 0.86 - lunge * 0.24 : Math.max(0, lunge) * 0.08;
    out.torsoPitch = 0.18 + lunge * (heavy ? 0.46 : 0.36);
    out.torsoYaw = caster ? lunge * 0.22 : -lunge * 0.28;
    out.headPitch = -lunge * 0.18;
    out.leftArmPitch = heavy ? -1.15 + lunge * 1.65 : -0.55 + lunge * 0.95;
    out.rightArmPitch = -1.35 + lunge * 1.95;
    out.leftForearmPitch = -0.58 + Math.max(0, lunge) * 0.35;
    out.rightForearmPitch = caster ? -0.82 + lunge * 0.48 : -0.68 + Math.max(0, lunge) * 0.45;
    out.leftLegPitch = -0.28 * lunge;
    out.rightLegPitch = 0.34 * lunge;
    out.leftShinPitch = 0.22;
    out.rightShinPitch = 0.28;
    out.wingSpread = winged ? 0.72 + lunge * 0.34 : 0;
    out.capeSweep = 0.36 + Math.abs(lunge) * 0.3;
    out.weaponGlow = 1.45 + Math.max(0, lunge) * 0.85;
    return out;
  }

  // حالة الترنح والإصابة ("hit")
  const flinch = Math.sin(phase * 1.15);
  const recoil = 0.5 + 0.5 * Math.sin(phase * 0.65);
  out.pelvisY = winged ? 0.28 + recoil * 0.1 : -0.14 * recoil;
  out.pelvisPitch = -0.24 * recoil;
  out.pelvisRoll = flinch * 0.16;
  out.torsoPitch = -0.34 * recoil;
  out.torsoYaw = flinch * 0.24;
  out.headPitch = -0.28 * recoil;
  out.headYaw = -flinch * 0.3;
  out.leftArmPitch = 0.42 * recoil;
  out.rightArmPitch = 0.5 * recoil;
  out.leftForearmPitch = -0.75;
  out.rightForearmPitch = -0.7;
  out.leftLegPitch = 0.24 * recoil;
  out.rightLegPitch = -0.18 * recoil;
  out.leftShinPitch = 0.48 * recoil;
  out.rightShinPitch = 0.36 * recoil;
  out.wingSpread = winged ? -0.18 + recoil * 0.14 : 0;
  out.capeSweep = 0.08;
  out.weaponGlow = 0.48 + 0.18 * (1 - recoil);
  return out;
}

const PALADIN_TEMPO: Record<PaladinRank, number> = {
  vanguard: 3.2,
  templar: 2.75,
  archmarshal: 2.45
};

/** حساب وضعية المفاصل لفرسان القلعة المدافعين دون تخصيص ذاكرة. */
export function computePaladinPose(
  rank: PaladinRank,
  state: ActorAnimState,
  elapsedSeconds: number,
  phaseOffset: number,
  out: ArticulatedPose
): ArticulatedPose {
  resetPose(out);
  const phase = elapsedSeconds * PALADIN_TEMPO[rank] + phaseOffset;
  const polearm = rank === "templar";

  if (state === "idle") {
    const breath = Math.sin(phase * 0.5);
    out.pelvisY = Math.abs(breath) * 0.025;
    out.torsoPitch = 0.04 + breath * 0.02;
    out.headYaw = Math.sin(phase * 0.35) * 0.18;
    // الذراع اليسرى ترفع الدرع دفاعيًا، واليمنى تمسك السلاح.
    out.leftArmPitch = -0.52 + breath * 0.04;
    out.leftForearmPitch = -0.62;
    out.rightArmPitch = polearm ? -0.38 : -0.24 - breath * 0.04;
    out.rightForearmPitch = polearm ? -0.52 : -0.34;
    out.capeSweep = 0.14 + Math.sin(phase * 0.65) * 0.07;
    out.weaponGlow = 1 + breath * 0.15;
    return out;
  }

  if (state === "march") {
    const step = Math.sin(phase);
    const counter = Math.cos(phase);
    const bounce = Math.abs(step);
    out.pelvisY = bounce * 0.09;
    out.pelvisRoll = step * 0.04;
    out.torsoPitch = 0.09 + bounce * 0.03;
    out.torsoYaw = -step * 0.1;
    out.leftLegPitch = step * 0.52;
    out.rightLegPitch = -step * 0.52;
    out.leftShinPitch = Math.max(0, -counter) * 0.44;
    out.rightShinPitch = Math.max(0, counter) * 0.44;
    out.leftArmPitch = -0.58 - step * 0.16;
    out.leftForearmPitch = -0.68;
    out.rightArmPitch = step * 0.42 - 0.22;
    out.rightForearmPitch = -0.4;
    out.capeSweep = 0.26 + bounce * 0.16;
    out.weaponGlow = 1.1;
    return out;
  }

  if (state === "attack") {
    const cycle = (((phase * 0.46) % 1) + 1) % 1;
    const slash = Math.sin(cycle * Math.PI);
    out.pelvisY = slash * 0.05;
    out.torsoPitch = 0.14 + slash * 0.24;
    out.torsoYaw = -0.22 + slash * 0.48;
    out.leftArmPitch = -0.74 - slash * 0.18;
    out.leftForearmPitch = -0.78;
    out.rightArmPitch = -1.32 + slash * 1.72;
    out.rightForearmPitch = -0.66 + slash * 0.42;
    out.leftLegPitch = -0.24 * slash;
    out.rightLegPitch = 0.28 * slash;
    out.leftShinPitch = 0.18;
    out.rightShinPitch = 0.24;
    out.capeSweep = 0.34 + slash * 0.24;
    out.weaponGlow = 1.35 + slash * 0.65;
    return out;
  }

  // حالة الصد والترنح تحت الهجوم ("hit")
  const brace = 0.5 + 0.5 * Math.sin(phase * 0.8);
  out.pelvisY = -0.16 * brace;
  out.torsoPitch = -0.2 * brace;
  out.torsoYaw = 0.18 * brace;
  out.headPitch = 0.16 * brace;
  out.leftArmPitch = -0.88;
  out.leftForearmPitch = -0.92;
  out.rightArmPitch = 0.26 * brace;
  out.rightForearmPitch = -0.52;
  out.leftLegPitch = -0.32 * brace;
  out.rightLegPitch = 0.38 * brace;
  out.leftShinPitch = 0.42 * brace;
  out.rightShinPitch = 0.54 * brace;
  out.capeSweep = 0.1;
  out.weaponGlow = 0.65;
  return out;
}

const DAMAGE_METRICS: Record<DamageState, StructureDamageMetrics> = {
  intact: {
    crownVisible: true,
    turretVisible: true,
    rubbleCountRatio: 0,
    tiltPitch: 0,
    tiltRoll: 0,
    sinkY: 0,
    scorchFactor: 0,
    emissiveScale: 1,
    smokeIntensity: 0,
    portcullisDrop: 0
  },
  damaged: {
    crownVisible: true,
    turretVisible: true,
    rubbleCountRatio: 0.38,
    tiltPitch: 0.035,
    tiltRoll: -0.028,
    sinkY: -0.18,
    scorchFactor: 0.32,
    emissiveScale: 0.82,
    smokeIntensity: 0.45,
    portcullisDrop: 0.28
  },
  critical: {
    crownVisible: false,
    turretVisible: true,
    rubbleCountRatio: 0.72,
    tiltPitch: 0.085,
    tiltRoll: -0.065,
    sinkY: -0.52,
    scorchFactor: 0.68,
    emissiveScale: 0.54,
    smokeIntensity: 0.85,
    portcullisDrop: 0.64
  },
  destroyed: {
    crownVisible: false,
    turretVisible: false,
    rubbleCountRatio: 1,
    tiltPitch: 0.14,
    tiltRoll: -0.11,
    sinkY: -1.35,
    scorchFactor: 0.92,
    emissiveScale: 0.14,
    smokeIntensity: 1,
    portcullisDrop: 1
  }
};

export function getStructureDamageMetrics(state: DamageState): StructureDamageMetrics {
  return DAMAGE_METRICS[state];
}

const PORTAL_METRICS: Record<PortalState, PortalVisualMetrics> = {
  surging: {
    swirlSpeed: 1.55,
    coreIntensity: 1.35,
    lightIntensity: 68,
    shardOrbitSpeed: 1.15,
    shardRadiusScale: 1
  },
  awakening: {
    swirlSpeed: 1.1,
    coreIntensity: 1.05,
    lightIntensity: 50,
    shardOrbitSpeed: 0.82,
    shardRadiusScale: 0.94
  },
  unstable: {
    swirlSpeed: 2.25,
    coreIntensity: 1.65,
    lightIntensity: 82,
    shardOrbitSpeed: 1.75,
    shardRadiusScale: 1.14
  },
  dormant: {
    swirlSpeed: 0.32,
    coreIntensity: 0.34,
    lightIntensity: 16,
    shardOrbitSpeed: 0.24,
    shardRadiusScale: 0.78
  }
};

export function getPortalVisualMetrics(state: PortalState): PortalVisualMetrics {
  return PORTAL_METRICS[state];
}
