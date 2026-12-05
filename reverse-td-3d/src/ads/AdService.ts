export type AdProviderId = "none" | "mock" | "gamedistribution";

export interface AdCallbacks {
  onBeforeAd?: (() => void) | undefined;
  onAfterAd?: (() => void) | undefined;
}

export interface AdResult {
  shown: boolean;
  rewarded: boolean;
  provider: AdProviderId;
}

interface HostGdSdk {
  showAd?: (adType?: string) => Promise<unknown>;
}

export function resolveAdProvider(rawValue: string | undefined): AdProviderId {
  if (rawValue === "mock") return "mock";
  if (rawValue === "gamedistribution") return "gamedistribution";
  return "none";
}

export class AdService {
  readonly provider: AdProviderId;
  private readonly callbacks: AdCallbacks;
  private busy = false;

  constructor(providerRaw: string | undefined, callbacks: AdCallbacks = {}) {
    this.provider = resolveAdProvider(providerRaw);
    this.callbacks = callbacks;
  }

  get isAvailable(): boolean {
    if (this.provider === "mock") return true;
    if (this.provider === "gamedistribution") {
      const host = globalThis as unknown as { gdsdk?: HostGdSdk };
      return typeof host.gdsdk?.showAd === "function";
    }
    return false;
  }

  async showInterstitial(): Promise<AdResult> {
    if (this.busy || this.provider === "none") {
      return { shown: false, rewarded: false, provider: this.provider };
    }
    this.busy = true;
    this.callbacks.onBeforeAd?.();
    try {
      if (this.provider === "mock") {
        await new Promise<void>((resolve) => globalThis.setTimeout(resolve, 25));
        return { shown: true, rewarded: false, provider: "mock" };
      }
      const host = globalThis as unknown as { gdsdk?: HostGdSdk };
      if (typeof host.gdsdk?.showAd === "function") {
        await host.gdsdk.showAd("interstitial");
        return { shown: true, rewarded: false, provider: "gamedistribution" };
      }
      return { shown: false, rewarded: false, provider: "gamedistribution" };
    } catch {
      return { shown: false, rewarded: false, provider: this.provider };
    } finally {
      this.busy = false;
      this.callbacks.onAfterAd?.();
    }
  }

  async showRewarded(): Promise<AdResult> {
    if (this.busy) {
      return { shown: false, rewarded: false, provider: this.provider };
    }
    if (this.provider === "none") {
      // في الوضع المحلي الافتراضي بدون إعلانات، لا يتم استدعاء أي شبكة خارجية ويفشل الإعلان بأمان دون تعطيل الواجهة
      return { shown: false, rewarded: false, provider: "none" };
    }
    this.busy = true;
    this.callbacks.onBeforeAd?.();
    try {
      if (this.provider === "mock") {
        await new Promise<void>((resolve) => globalThis.setTimeout(resolve, 25));
        return { shown: true, rewarded: true, provider: "mock" };
      }
      const host = globalThis as unknown as { gdsdk?: HostGdSdk };
      if (typeof host.gdsdk?.showAd === "function") {
        await host.gdsdk.showAd("rewarded");
        return { shown: true, rewarded: true, provider: "gamedistribution" };
      }
      return { shown: false, rewarded: false, provider: "gamedistribution" };
    } catch {
      return { shown: false, rewarded: false, provider: this.provider };
    } finally {
      this.busy = false;
      this.callbacks.onAfterAd?.();
    }
  }
}
