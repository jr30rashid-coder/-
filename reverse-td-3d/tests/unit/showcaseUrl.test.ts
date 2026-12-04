import { describe, expect, it } from "vitest";
import {
  buildShowcaseSearch,
  cycleAnimSelection,
  cycleDamageSelection,
  cycleFocusPreset,
  parseShowcaseQuery
} from "../../src/ui/showcaseUrl";

describe("showcaseUrl query synchronization and keyboard cycling", () => {
  it("parses valid showcase parameters and falls back safely for unknown values", () => {
    expect(parseShowcaseQuery("")).toEqual({
      focus: "overview",
      anim: "march",
      damage: "intact"
    });
    expect(parseShowcaseQuery("?focus=monsters&anim=attack&damage=destroyed")).toEqual({
      focus: "monsters",
      anim: "attack",
      damage: "destroyed"
    });
    expect(parseShowcaseQuery("?focus=invalid&anim=nope&damage=unknown")).toEqual({
      focus: "overview",
      anim: "march",
      damage: "intact"
    });
  });

  it("serializes non-default state while preserving unrelated query parameters", () => {
    expect(
      buildShowcaseSearch("?quality=high&skipIntro=1", {
        focus: "towers",
        anim: "attack",
        damage: "critical"
      })
    ).toBe("?quality=high&skipIntro=1&focus=towers&anim=attack&damage=critical");

    expect(
      buildShowcaseSearch("?focus=towers&anim=attack&damage=critical", {
        focus: "overview",
        anim: "march",
        damage: "intact"
      })
    ).toBe("");
  });

  it("cycles focus, animation, and damage selections deterministically with wrap-around", () => {
    expect(cycleFocusPreset("overview", 1)).toBe("portal");
    expect(cycleFocusPreset("overview", -1)).toBe("castle");
    expect(cycleAnimSelection("march")).toBe("attack");
    expect(cycleAnimSelection("hit")).toBe("cycle");
    expect(cycleDamageSelection("intact")).toBe("damaged");
    expect(cycleDamageSelection("destroyed")).toBe("cycle");
  });
});
