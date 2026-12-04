import { describe, expect, it } from "vitest";
import {
  distanceToPath,
  fbm,
  isInsideWorld,
  pathCenterZ,
  sampleTerrainHeight,
  valueNoise,
  WORLD_HALF,
  WORLD_SIZE
} from "../../src/world/heightfield";

describe("heightfield", () => {
  it("generates deterministic bounded noise", () => {
    expect(valueNoise(1.25, 3.5, 7)).toBe(valueNoise(1.25, 3.5, 7));
    expect(valueNoise(1.25, 3.5, 7)).not.toBe(valueNoise(1.25, 3.5, 8));
    for (let index = 0; index < 50; index++) {
      const value = fbm(index * 0.3, index * 0.17, 42, 4);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
    }
  });

  it("defines a continuous road and positive distance", () => {
    expect(pathCenterZ(20)).toBe(pathCenterZ(20));
    expect(distanceToPath(20, pathCenterZ(20))).toBe(0);
    expect(distanceToPath(20, pathCenterZ(20) + 5)).toBe(5);
  });

  it("flattens gameplay-critical positions", () => {
    const road = sampleTerrainHeight(-20, pathCenterZ(-20), 123);
    const gate = sampleTerrainHeight(-80, pathCenterZ(-80), 123);
    const castle = sampleTerrainHeight(73, pathCenterZ(73), 123);
    expect(road).toBeCloseTo(1.2, 5);
    expect(gate).toBeCloseTo(1.2, 5);
    expect(castle).toBeCloseTo(2.1, 5);
  });

  it("raises terrain near world borders and varies open land", () => {
    const edge = sampleTerrainHeight(0, WORLD_HALF - 0.1, 321);
    const inner = sampleTerrainHeight(0, WORLD_HALF - 20, 321);
    expect(edge).toBeGreaterThan(inner);
    const samples = new Set<number>();
    for (let index = 0; index < 40; index++) samples.add(sampleTerrainHeight(index - 20, index * 0.7 - 14, 55));
    expect(samples.size).toBeGreaterThan(20);
  });

  it("checks world bounds with margins", () => {
    expect(WORLD_SIZE).toBe(210);
    expect(isInsideWorld(0, 0)).toBe(true);
    expect(isInsideWorld(WORLD_HALF, 0)).toBe(true);
    expect(isInsideWorld(WORLD_HALF + 0.1, 0)).toBe(false);
    expect(isInsideWorld(0, -WORLD_HALF - 1)).toBe(false);
    expect(isInsideWorld(WORLD_HALF - 5, 0, 6)).toBe(false);
  });
});
