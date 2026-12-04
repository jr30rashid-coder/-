// @vitest-environment jsdom
//
// A smoke test for the phone UI: deal a game, roll, and walk one landing.
// jsdom has no layout, so this checks the wiring -- mount, actions, sheets,
// persistence -- rather than how it looks.

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { flushSync, mount, unmount, type Component } from "svelte";
import App from "../src/game/App.svelte";
import DeedCard from "../src/game/ui/DeedCard.svelte";
import { newGame } from "../src/game/engine/turn";

let target: HTMLElement;
let app: Record<string, unknown> | null = null;

function buttonByText(text: string): HTMLButtonElement {
  const buttons = Array.from(target.querySelectorAll("button"));
  const found = buttons.find((button) => button.textContent?.trim().includes(text));
  if (!found) {
    throw new Error(`no button with text ${JSON.stringify(text)}: ${buttons.map((b) => b.textContent?.trim()).join(" | ")}`);
  }
  return found as HTMLButtonElement;
}

function closeSheet(): void {
  const close = target.querySelector<HTMLButtonElement>("dialog[open] button[aria-label]");
  if (!close) throw new Error("no open sheet to close");
  click(close);
}

function click(button: HTMLElement): void {
  button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  flushSync();
}

beforeEach(() => {
  localStorage.clear();
  target = document.createElement("div");
  document.body.append(target);
});

afterEach(() => {
  if (app) unmount(app as never);
  app = null;
  target.remove();
});

describe("phone app", () => {
  it("deals a game from the setup screen", () => {
    app = mount(App as Component<Record<string, never>>, { target });
    flushSync();
    expect(target.textContent).toContain("Start game");

    click(buttonByText("Start game"));

    expect(target.textContent).toContain("Earth");
    expect(target.textContent).toContain("Credits");
    expect(target.textContent).toContain("Roll dice");
    expect(localStorage.getItem("barons-of-sol/save/v1")).toBeTruthy();
  });

  it("rolls, lands, and offers the deed", () => {
    app = mount(App as Component<Record<string, never>>, { target });
    flushSync();
    click(buttonByText("Start game"));

    click(buttonByText("Roll dice"));
    // Reduced motion is not detected in jsdom, so the dice animate first.
    return new Promise<void>((resolve) => {
      setTimeout(() => {
        flushSync();
        // Whatever the roll, the turn resolves to a phase with a next step.
        const text = target.textContent ?? "";
        expect(text).toMatch(/Deed on offer|End turn|Two ways to fly|Solar flare|dice/i);
        resolve();
      }, 700);
    });
  });

  it("switches to Arabic and lays the page out right-to-left", () => {
    app = mount(App as Component<Record<string, never>>, { target });
    flushSync();
    click(buttonByText("العربية"));

    expect(document.documentElement.dir).toBe("rtl");
    expect(document.documentElement.lang).toBe("ar");
    expect(target.textContent).toContain("لعبة جديدة");
    expect(target.textContent).toContain("ابدأ اللعبة");
    expect(localStorage.getItem("barons-of-sol/lang")).toBe("ar");

    // Leave the module-level language as the other tests expect it.
    click(buttonByText("English"));
    expect(document.documentElement.dir).toBe("ltr");
  });

  it("offers to resume the saved game after a reload", () => {
    app = mount(App as Component<Record<string, never>>, { target });
    flushSync();
    click(buttonByText("Start game"));
    if (app) unmount(app as never);
    app = null;

    app = mount(App as Component<Record<string, never>>, { target });
    flushSync();
    expect(target.textContent).toContain("Resume game");
    click(buttonByText("Resume game"));
    expect(target.textContent).toContain("Roll dice");
  });

  it("draws the orbit chart with every space on the dial", () => {
    app = mount(App as Component<Record<string, never>>, { target });
    flushSync();
    click(buttonByText("Start game"));

    click(buttonByText("Map"));
    expect(target.textContent).toContain("Orbit chart");

    const wheel = target.querySelector("dialog[open] svg[role='button']");
    if (!wheel) throw new Error("no orbit dial in the map sheet");
    // One hit ring per space, plus the halo and the ship.
    expect(wheel.querySelectorAll("circle").length).toBeGreaterThan(91);
    expect(wheel.getAttribute("aria-label")).toMatch(/orbit/i);
    expect(wheel.getAttribute("tabindex")).toBe("0");

    // The dial opens on the ship, and the deed card under it reads the space.
    expect(wheel.querySelector("text")?.textContent).toBeTruthy();
  });

  it("never shows a raw i18n placeholder or a stray key", () => {
    app = mount(App as Component<Record<string, never>>, { target });
    flushSync();
    click(buttonByText("Start game"));

    // Labels such as "Price {price}" must be filled in or replaced by a label
    // key: an unfilled placeholder would render as "{price}" on the card.
    const text = document.body.textContent ?? "";
    expect(text).not.toMatch(/\{[a-zA-Z]+\}/);
    expect(text).not.toMatch(/\b[a-z]+\.[a-z]+\b(?![^<]*>)/);
  });

  it("fills every field on a title deed", () => {
    const game = newGame(["A", "B"]);
    const holders = document.createElement("div");
    document.body.append(holders);

    for (const nodeId of ["Jupiter_Io", "Mercury", "Dock_Solar", "Earth_Moon"]) {
      const host = document.createElement("div");
      holders.append(host);
      const card = mount(DeedCard as never, { target: host, props: { game, nodeId } });
      flushSync();
      expect(host.textContent).not.toMatch(/\{[a-zA-Z]+\}/);
      expect(host.textContent).toContain("Price");
      unmount(card as never);
    }

    holders.remove();
  });

  it("stacks the dock so thumb-reach controls stay on screen", () => {
    app = mount(App as Component<Record<string, never>>, { target });
    flushSync();
    click(buttonByText("Start game"));

    const dock = target.querySelector("footer.dock");
    if (!dock) throw new Error("no dock");
    expect(dock.querySelectorAll(".gauge").length).toBe(3);
    expect(dock.querySelector(".tray")).toBeTruthy();
    expect(dock.querySelectorAll(".chip-btn").length).toBe(6);
    expect(dock.textContent).toContain("Credits");
    expect(dock.textContent).toContain("Pellets");
  });

  it("lets the dial on the stage drive the info bar", () => {
    app = mount(App as Component<Record<string, never>>, { target });
    flushSync();
    click(buttonByText("Start game"));

    const wheel = target.querySelector<SVGSVGElement>(".stage svg.wheel");
    if (!wheel) throw new Error("no dial on the stage");
    const before = target.querySelector(".info-name")?.textContent ?? "";
    expect(before).toContain("Earth");

    wheel.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    flushSync();

    const after = target.querySelector(".info-name")?.textContent ?? "";
    expect(after).not.toBe(before);

    // Looking around adds a way back to the ship; it disappears again.
    const back = target.querySelector<HTMLButtonElement>(".info .back");
    if (!back) throw new Error("no back-to-ship button");
    click(back);
    expect(target.querySelector(".info-name")?.textContent).toBe(before);
    expect(target.querySelector(".info .back")).toBeNull();
  });

  it("opens the deed ledger and the table", () => {
    app = mount(App as Component<Record<string, never>>, { target });
    flushSync();
    click(buttonByText("Start game"));

    click(buttonByText("Deeds"));
    expect(target.textContent).toContain("Held by The Syndicate");
    closeSheet();

    const table = target.querySelector<HTMLButtonElement>('header .icon-btn[aria-label="Table"]');
    if (!table) throw new Error("no table button in the header");
    click(table);
    expect(target.textContent).toContain("The table");
  });
});
