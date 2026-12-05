import { describe, expect, it } from "vitest";
import { AdService } from "../../src/ads/AdService";

describe("Stage 4 AdService fail-safe abstraction", () => {
  it("defaults safely to 'none' without blocking gameplay", async () => {
    const events: string[] = [];
    const ads = new AdService(undefined, {
      onBeforeAd: () => events.push("before"),
      onAfterAd: () => events.push("after")
    });
    expect(ads.provider).toBe("none");
    expect(ads.isAvailable).toBe(false);

    const interstitial = await ads.showInterstitial();
    expect(interstitial.shown).toBe(false);

    const rewarded = await ads.showRewarded();
    expect(rewarded.rewarded).toBe(false);
    expect(events).toEqual([]);
  });

  it("supports mock and host SDK providers while guaranteeing onBeforeAd/onAfterAd cleanup", async () => {
    const events: string[] = [];
    const mockAds = new AdService("mock", {
      onBeforeAd: () => events.push("before"),
      onAfterAd: () => events.push("after")
    });
    expect(mockAds.isAvailable).toBe(true);
    expect((await mockAds.showInterstitial()).shown).toBe(true);
    expect((await mockAds.showRewarded()).rewarded).toBe(true);
    expect(events).toEqual(["before", "after", "before", "after"]);

    const win = globalThis as unknown as {
      gdsdk?: { showAd: (adType?: string) => Promise<void> };
    };
    win.gdsdk = {
      showAd: () => Promise.resolve()
    };
    const gdAds = new AdService("gamedistribution");
    expect(gdAds.isAvailable).toBe(true);
    expect((await gdAds.showInterstitial()).shown).toBe(true);
    expect((await gdAds.showRewarded()).rewarded).toBe(true);

    win.gdsdk = {
      showAd: () => Promise.reject(new Error("blocked"))
    };
    expect((await gdAds.showRewarded()).rewarded).toBe(false);
    delete win.gdsdk;
    expect(gdAds.isAvailable).toBe(false);
    expect((await gdAds.showInterstitial()).shown).toBe(false);
  });
});
