import { describe, expect, it } from "vitest";
import {
  ACTOR_ANIM_STATES,
  computeMonsterPose,
  computePaladinPose,
  createNeutralPose,
  DAMAGE_STATES,
  FOCUS_PRESETS,
  getPortalVisualMetrics,
  getStructureDamageMetrics,
  isAnimSelection,
  isDamageSelection,
  isFocusPreset,
  MONSTER_ARCHETYPES,
  PALADIN_RANKS,
  PORTAL_STATES,
  resolveActiveAnimState,
  resolveActiveDamageState,
  resolvePortalState
} from "../../src/entities/poseMath";

describe("Stage 2 poseMath & visual state logic", () => {
  it("validates focus, animation, and damage query guards", () => {
    for (const focus of FOCUS_PRESETS) {
      expect(isFocusPreset(focus)).toBe(true);
    }
    expect(isFocusPreset("invalid")).toBe(false);
    expect(isFocusPreset(null)).toBe(false);

    for (const anim of ACTOR_ANIM_STATES) {
      expect(isAnimSelection(anim)).toBe(true);
    }
    expect(isAnimSelection("cycle")).toBe(true);
    expect(isAnimSelection("dance")).toBe(false);
    expect(isAnimSelection(null)).toBe(false);

    for (const dmg of DAMAGE_STATES) {
      expect(isDamageSelection(dmg)).toBe(true);
    }
    expect(isDamageSelection("cycle")).toBe(true);
    expect(isDamageSelection("broken")).toBe(false);
    expect(isDamageSelection(null)).toBe(false);
  });

  it("cycles animation and damage states deterministically over time", () => {
    expect(resolveActiveAnimState("attack", 99)).toBe("attack");
    expect(resolveActiveAnimState("cycle", 0)).toBe("idle");
    expect(resolveActiveAnimState("cycle", 3.3)).toBe("march");
    expect(resolveActiveAnimState("cycle", 6.5)).toBe("attack");
    expect(resolveActiveAnimState("cycle", 9.7)).toBe("hit");

    expect(resolveActiveDamageState("critical", 42)).toBe("critical");
    expect(resolveActiveDamageState("cycle", 0)).toBe("intact");
    expect(resolveActiveDamageState("cycle", 4.0)).toBe("damaged");
    expect(resolveActiveDamageState("cycle", 7.8)).toBe("critical");
    expect(resolveActiveDamageState("cycle", 11.6)).toBe("destroyed");
  });

  it("maps structure damage states to monotonic degradation and portal states", () => {
    const intact = getStructureDamageMetrics("intact");
    const damaged = getStructureDamageMetrics("damaged");
    const critical = getStructureDamageMetrics("critical");
    const destroyed = getStructureDamageMetrics("destroyed");

    expect(intact.crownVisible).toBe(true);
    expect(intact.turretVisible).toBe(true);
    expect(damaged.crownVisible).toBe(true);
    expect(critical.crownVisible).toBe(false);
    expect(critical.turretVisible).toBe(true);
    expect(destroyed.crownVisible).toBe(false);
    expect(destroyed.turretVisible).toBe(false);

    expect(intact.scorchFactor).toBeLessThan(damaged.scorchFactor);
    expect(damaged.scorchFactor).toBeLessThan(critical.scorchFactor);
    expect(critical.scorchFactor).toBeLessThan(destroyed.scorchFactor);

    expect(intact.sinkY).toBeGreaterThan(damaged.sinkY);
    expect(damaged.sinkY).toBeGreaterThan(critical.sinkY);
    expect(critical.sinkY).toBeGreaterThan(destroyed.sinkY);

    expect(resolvePortalState("intact")).toBe("surging");
    expect(resolvePortalState("damaged")).toBe("awakening");
    expect(resolvePortalState("critical")).toBe("unstable");
    expect(resolvePortalState("destroyed")).toBe("dormant");

    for (const portalState of PORTAL_STATES) {
      const portalMetrics = getPortalVisualMetrics(portalState);
      expect(portalMetrics.coreIntensity).toBeGreaterThan(0);
      expect(portalMetrics.lightIntensity).toBeGreaterThan(0);
    }
  });

  it("computes deterministic zero-allocation poses for all 5 monster archetypes and 4 states", () => {
    const pose = createNeutralPose();
    for (const archetype of MONSTER_ARCHETYPES) {
      for (const state of ACTOR_ANIM_STATES) {
        for (const t of [0.15, 0.55, 1.25, 2.1]) {
          const returned = computeMonsterPose(archetype, state, t, 0.4, pose);
          expect(returned).toBe(pose);
          expect(Number.isFinite(pose.pelvisY)).toBe(true);
          expect(Number.isFinite(pose.torsoPitch)).toBe(true);
          expect(Number.isFinite(pose.leftArmPitch)).toBe(true);
          expect(Number.isFinite(pose.rightArmPitch)).toBe(true);
          expect(Number.isFinite(pose.leftLegPitch)).toBe(true);
          expect(Number.isFinite(pose.rightLegPitch)).toBe(true);
          if (archetype === "gargoyle") {
            expect(pose.pelvisY).toBeGreaterThan(0.2);
          } else {
            expect(pose.wingSpread).toBe(0);
          }
        }
      }
    }
  });

  it("computes deterministic zero-allocation poses for all 3 paladin ranks and 4 states", () => {
    const pose = createNeutralPose();
    for (const rank of PALADIN_RANKS) {
      for (const state of ACTOR_ANIM_STATES) {
        const returned = computePaladinPose(rank, state, 0.85, 0.25, pose);
        expect(returned).toBe(pose);
        expect(Number.isFinite(pose.leftArmPitch)).toBe(true);
        expect(Number.isFinite(pose.rightArmPitch)).toBe(true);
        expect(Number.isFinite(pose.capeSweep)).toBe(true);
      }
    }
  });
});
