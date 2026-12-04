import { describe, expect, it } from "vitest";
import { hashSeed, SeededRng } from "../../src/utils/rng";

describe("SeededRng", () => {
  it("hashes strings deterministically", () => {
    expect(hashSeed("dawnwood")).toBe(hashSeed("dawnwood"));
    expect(hashSeed("dawnwood")).not.toBe(hashSeed("volcano"));
    expect(hashSeed("")).toBe(2166136261);
  });

  it("produces repeatable sequences for numeric and string seeds", () => {
    const a = new SeededRng(12345);
    const b = new SeededRng(12345);
    const c = new SeededRng("12345");
    const sequenceA = Array.from({ length: 12 }, () => a.next());
    const sequenceB = Array.from({ length: 12 }, () => b.next());
    expect(sequenceA).toEqual(sequenceB);
    expect(sequenceA).not.toEqual(Array.from({ length: 12 }, () => c.next()));
    for (const value of sequenceA) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it("supports ranges, inclusive integers and picks", () => {
    const rng = new SeededRng(99);
    for (let index = 0; index < 100; index++) {
      expect(rng.range(-3, 7)).toBeGreaterThanOrEqual(-3);
      expect(rng.range(-3, 7)).toBeLessThan(7);
      expect(rng.int(2, 5)).toBeGreaterThanOrEqual(2);
      expect(rng.int(2, 5)).toBeLessThanOrEqual(5);
    }
    expect(rng.pick(["only"])).toBe("only");
    expect(() => rng.pick([])).toThrow(/فارغة/);
  });

  it("forks independent deterministic streams", () => {
    const parent = new SeededRng(42);
    const first = parent.fork("terrain");
    const second = parent.fork("terrain");
    const other = parent.fork("loot");
    expect(first.next()).toBe(second.next());
    expect(first.next()).not.toBe(other.next());
  });
});
