import { describe, expect, it } from "vitest";
import {
  fbmTiled,
  generateMaterialBuffers,
  getMaterialDefinition,
  luminance,
  MATERIAL_DEFINITIONS,
  meanAbsoluteDifference,
  sampleMaterial,
  tileNoise,
  wrapCoordinate,
  type MapKind,
  type MaterialId
} from "../../src/materials/proceduralPixels";

const ids = MATERIAL_DEFINITIONS.map((definition) => definition.id);
const kinds: readonly MapKind[] = ["albedo", "height", "roughness", "normal"];

describe("procedural material pixels", () => {
  it("registers all nine requested materials", () => {
    expect(ids).toEqual(["stone", "volcanic", "grass", "snow", "sand", "metal", "wood", "dirt", "lava"]);
    for (const id of ids) expect(getMaterialDefinition(id).id).toBe(id);
    expect(() => getMaterialDefinition("missing" as MaterialId)).toThrow(/غير معروفة/);
  });

  it("wraps coordinates including negative values", () => {
    expect(wrapCoordinate(5, 8)).toBe(5);
    expect(wrapCoordinate(9, 8)).toBe(1);
    expect(wrapCoordinate(-1, 8)).toBe(7);
    expect(wrapCoordinate(-9, 8)).toBe(7);
  });

  it("produces deterministic tileable noise", () => {
    expect(tileNoise(10, 20, 512, 8, 1)).toBe(tileNoise(522, 20, 512, 8, 1));
    expect(tileNoise(10, 20, 512, 8, 1)).toBe(tileNoise(10, 20, 512, 8, 1));
    expect(fbmTiled(12, 33, 512, 5)).toBe(fbmTiled(12, 33, 512, 5));
    const value = fbmTiled(12, 33, 512, 5);
    expect(value).toBeGreaterThanOrEqual(0);
    expect(value).toBeLessThanOrEqual(1);
  });

  it("returns bounded deterministic channels for every map kind", () => {
    for (const id of ids) {
      for (const kind of kinds) {
        const first = sampleMaterial(id, kind, 37, 91, 512);
        const second = sampleMaterial(id, kind, 37, 91, 512);
        expect(first).toEqual(second);
        expect(first).toHaveLength(3);
        for (const channel of first) {
          expect(channel).toBeGreaterThanOrEqual(0);
          expect(channel).toBeLessThanOrEqual(255);
          expect(Number.isInteger(channel)).toBe(true);
        }
        if (kind === "height" || kind === "roughness") {
          expect(first[0]).toBe(first[1]);
          expect(first[1]).toBe(first[2]);
        }
        if (kind === "normal") {
          expect(first[2]).toBeGreaterThan(128);
        }
      }
    }
  });

  it("covers all material patterns and wrapped samples", () => {
    for (const id of ids) {
      expect(sampleMaterial(id, "albedo", -3, 620, 512)).toBeDefined();
      expect(sampleMaterial(id, "albedo", 511, 0, 512)).toBeDefined();
      expect(sampleMaterial(id, "height", 256, 256, 512)).toBeDefined();
    }
    expect(sampleMaterial("lava", "albedo", 100, 100, 512)).not.toEqual(
      sampleMaterial("stone", "albedo", 100, 100, 512)
    );
    expect(() => generateMaterialBuffers("stone", 2)).toThrow(/غير صالح/);
  });

  it("computes luminance and mean absolute difference", () => {
    expect(luminance([0, 0, 0])).toBe(0);
    expect(luminance([255, 255, 255])).toBeCloseTo(1, 8);
    expect(luminance([255, 0, 0])).toBeCloseTo(0.2126, 8);
    const a = new Uint8ClampedArray([0, 10, 20, 255]);
    const b = new Uint8ClampedArray([0, 20, 10, 255]);
    expect(meanAbsoluteDifference(a, a)).toBe(0);
    expect(meanAbsoluteDifference(a, b)).toBe(5);
    expect(() => meanAbsoluteDifference(a, new Uint8ClampedArray(2))).toThrow(/غير متوافقتين/);
    expect(() => meanAbsoluteDifference(new Uint8ClampedArray(), new Uint8ClampedArray())).toThrow(/غير متوافقتين/);
  });
});
