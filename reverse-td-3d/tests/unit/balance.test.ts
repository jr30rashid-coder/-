import { describe, expect, it } from "vitest";
import { balanceConfig, computeStarRating, validateBalance, type BalanceConfig } from "../../src/config/balance";

describe("balanceConfig and validateBalance", () => {
  it("validates the production Stage 3 balance table with zero errors", () => {
    const result = validateBalance(balanceConfig);
    expect(result.errors).toEqual([]);
    expect(result.valid).toBe(true);
    expect(balanceConfig.levels).toHaveLength(10);
  });

  it("rejects malformed balance configurations", () => {
    const broken: BalanceConfig = {
      ...balanceConfig,
      simulation: { ...balanceConfig.simulation, fixedStepSeconds: 0 },
      stars: { twoStarRemainingTimeRatio: 0.6, threeStarRemainingTimeRatio: 0.4 },
      levels: balanceConfig.levels.slice(0, 8)
    };
    const result = validateBalance(broken);
    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThanOrEqual(3);
  });

  it("computes 0, 1, 2, and 3 star ratings deterministically from remaining time ratio", () => {
    expect(computeStarRating("defeat", 50, 100)).toBe(0);
    expect(computeStarRating("playing", 50, 100)).toBe(0);
    expect(computeStarRating("victory", 50, 100)).toBe(3);
    expect(computeStarRating("victory", 72, 100)).toBe(2);
    expect(computeStarRating("victory", 92, 100)).toBe(1);
  });
});
