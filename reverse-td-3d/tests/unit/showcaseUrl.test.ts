import { describe, expect, it } from "vitest";
import {
  buildShowcaseSearch,
  buildStage3Search,
  cycleAnimSelection,
  cycleDamageSelection,
  cycleFocusPreset,
  cycleGameMode,
  parseShowcaseQuery,
  parseStage3Query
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

  it("parses, serializes, and cycles Stage 3 campaign/endless combat query parameters", () => {
    expect(parseStage3Query("")).toEqual({
      mode: 1,
      focus: "overview",
      bot: true,
      skipIntro: false
    });
    expect(parseStage3Query("?mode=10&focus=paladins&bot=0&skipIntro=1")).toEqual({
      mode: 10,
      focus: "paladins",
      bot: false,
      skipIntro: true
    });
    expect(parseStage3Query("?mode=endless&bot=false")).toEqual({
      mode: "endless",
      focus: "overview",
      bot: false,
      skipIntro: false
    });
    expect(parseStage3Query("?mode=99")).toEqual({
      mode: 1,
      focus: "overview",
      bot: true,
      skipIntro: false
    });

    expect(
      buildStage3Search("?quality=high&skipIntro=1", {
        mode: "endless",
        focus: "towers",
        bot: false
      })
    ).toBe("?quality=high&skipIntro=1&mode=endless&focus=towers&bot=0");

    expect(
      buildStage3Search("?mode=endless&focus=towers&bot=0", {
        mode: 1,
        focus: "overview",
        bot: true
      })
    ).toBe("");

    expect(cycleGameMode(1, 1)).toBe(2);
    expect(cycleGameMode(10, 1)).toBe("endless");
    expect(cycleGameMode("endless", 1)).toBe(1);
    expect(cycleGameMode(1, -1)).toBe("endless");
  });
});
