import { describe, expect, it } from "vitest";
import { detectQuality, getQualitySettings, resolveQuality, sceneConfig } from "../../src/config/scene";

describe("scene configuration", () => {
  it("defines a five second cinematic and bloom pipeline", () => {
    const duration = sceneConfig.camera.shots.reduce((total, shot) => total + shot.duration, 0);
    expect(duration).toBe(5);
    expect(sceneConfig.camera.shots.length).toBeGreaterThanOrEqual(4);
    expect(sceneConfig.bloom.strength).toBeGreaterThan(0);
    expect(sceneConfig.seed).toBe(741932);
  });

  it("returns quality presets with capped pixel ratios", () => {
    expect(getQualitySettings("low", 3)).toMatchObject({
      level: "low",
      pixelRatio: 1,
      shadowMapSize: 1024,
      smaa: false
    });
    expect(getQualitySettings("medium", 3)).toMatchObject({
      level: "medium",
      pixelRatio: 1.5,
      shadowMapSize: 2048,
      smaa: true
    });
    expect(getQualitySettings("high", 3)).toMatchObject({
      level: "high",
      pixelRatio: 2,
      shadowMapSize: 2048,
      smaa: true
    });
    expect(getQualitySettings("high", 1).pixelRatio).toBe(1);
    expect(getQualitySettings("low", 1).grassInstances).toBeLessThan(getQualitySettings("high", 1).grassInstances);
    expect(getQualitySettings("low", 1).terrainSegments).toBeLessThan(getQualitySettings("high", 1).terrainSegments);
  });

  it("detects device capability conservatively", () => {
    expect(detectQuality({ hardwareConcurrency: 2, deviceMemory: 2 })).toBe("low");
    expect(detectQuality({ hardwareConcurrency: 2, deviceMemory: 8 })).toBe("low");
    expect(detectQuality({ hardwareConcurrency: 4, deviceMemory: 4 })).toBe("medium");
    expect(detectQuality({ hardwareConcurrency: 4, deviceMemory: 8 })).toBe("medium");
    expect(detectQuality({ hardwareConcurrency: 8, deviceMemory: 8 })).toBe("high");
    expect(detectQuality({ hardwareConcurrency: 0 })).toBe("medium");
    expect(detectQuality({ hardwareConcurrency: 8 })).toBe("medium");
  });

  it("resolves auto or explicit choices", () => {
    const navigatorLike = { hardwareConcurrency: 2, deviceMemory: 2 };
    expect(resolveQuality("auto", navigatorLike)).toBe("low");
    expect(resolveQuality("high", navigatorLike)).toBe("high");
    expect(resolveQuality("medium", navigatorLike)).toBe("medium");
  });
});
