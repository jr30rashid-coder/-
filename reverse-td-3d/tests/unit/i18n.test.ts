import { describe, expect, it } from "vitest";
import {
  applyTranslations,
  isLocale,
  readStoredLocale,
  storeLocale,
  translate,
  translations,
  type TranslationKey
} from "../../src/i18n/translations";

class MemoryStorage {
  private readonly values = new Map<string, string>();
  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

describe("i18n", () => {
  it("keeps Arabic and English dictionaries complete", () => {
    const arabicKeys = Object.keys(translations.ar);
    const englishKeys = Object.keys(translations.en);
    expect(englishKeys.sort()).toEqual(arabicKeys.sort());
    for (const key of arabicKeys) {
      const typed = key as TranslationKey;
      expect(translate("ar", typed).length).toBeGreaterThan(0);
      expect(translate("en", typed).length).toBeGreaterThan(0);
    }
  });

  it("recognizes supported locales", () => {
    expect(isLocale("ar")).toBe(true);
    expect(isLocale("en")).toBe(true);
    expect(isLocale("fr")).toBe(false);
    expect(isLocale(null)).toBe(false);
  });

  it("interpolates repeated placeholders", () => {
    expect(translate("en", "loading.progress", { current: 3, total: 27 })).toBe("Material 3 of 27");
    expect(translate("ar", "loading.progress", { current: 3, total: 27 })).toContain("3");
    expect(translate("ar", "loading.progress", { current: 3, total: 27 })).toContain("27");
  });

  it("persists and restores locale with fail-safe storage", () => {
    const storage = new MemoryStorage();
    expect(readStoredLocale(storage)).toBe("ar");
    storeLocale(storage, "en");
    expect(readStoredLocale(storage)).toBe("en");
    storage.setItem("rtd3d.locale", "fr");
    expect(readStoredLocale(storage)).toBe("ar");
    expect(readStoredLocale(null)).toBe("ar");
    const broken = {
      getItem(): string | null {
        throw new Error("denied");
      },
      setItem(): void {
        throw new Error("denied");
      }
    };
    expect(readStoredLocale(broken)).toBe("ar");
    expect(() => storeLocale(broken, "en")).not.toThrow();
    expect(() => storeLocale(null, "ar")).not.toThrow();
  });

  it("applies text and ARIA translations and ignores unknown keys", () => {
    const root = document.createElement("div");
    root.innerHTML = `
      <span id="title" data-i18n="app.title"></span>
      <button id="button" data-i18n-aria="camera.replay"></button>
      <span id="unknown" data-i18n="not.real">unchanged</span>
      <span id="unknown-aria" data-i18n-aria="not.real"></span>
    `;
    applyTranslations(root, "en");
    expect(root.querySelector("#title")?.textContent).toBe(translations.en["app.title"]);
    expect(root.querySelector("#button")?.getAttribute("aria-label")).toBe(translations.en["camera.replay"]);
    expect(root.querySelector("#unknown")?.textContent).toBe("unchanged");
    expect(root.querySelector("#unknown-aria")?.hasAttribute("aria-label")).toBe(false);
  });
});
