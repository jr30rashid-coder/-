// Random playouts: the whole turn loop, not one landing at a time.
//
// A seeded generator drives every phase to a legal action. The point is not
// the strategy -- it is that no reachable sequence of legal actions can
// break an invariant or wedge the phase machine. The Python suite covers
// the same rules one case at a time; this covers the joins.

import { describe, expect, it } from "vitest";
import { defaultBoard } from "../src/game/engine/boardIndex";
import {
  applyAction,
  currentPlayer,
  fuelSaleAt,
  newGame,
  type GameAction,
} from "../src/game/engine/turn";
import type { GameState } from "../src/game/engine/types";

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rng: () => number, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)];
}

function nextAction(state: GameState, rng: () => number): GameAction | null {
  const player = currentPlayer(state);
  const sale = fuelSaleAt(state, player, defaultBoard);
  const dice = (): [number, number] => [
    Math.floor(rng() * 6) + 1,
    Math.floor(rng() * 6) + 1,
  ];

  switch (state.phase) {
    case "pre_roll": {
      const roomToKeepFlying = player.fuel < 6;
      if (roomToKeepFlying && sale && sale.price * 6 <= player.credits && player.fuel < defaultBoard.rules.maxFuel) {
        return { type: "refuel", pellets: 1 };
      }
      return { type: "roll", dice: dice() };
    }
    case "choose_move": {
      const pending = state.pending;
      if (pending?.kind !== "choose_move") return null;
      return { type: "choose", destinationId: pick(rng, pending.destinations) };
    }
    case "buy": {
      const pending = state.pending;
      if (pending?.kind !== "buy") return null;
      const affordable = player.credits >= pending.price;
      return affordable && rng() < 0.6 ? { type: "buy" } : { type: "declineBuy" };
    }
    case "takeover": {
      const pending = state.pending;
      if (pending?.kind !== "takeover") return null;
      return player.credits >= pending.price && rng() < 0.5
        ? { type: "acceptTakeover" }
        : { type: "declineTakeover" };
    }
    case "debt": {
      if (player.unplacedStations > 0) return { type: "sellTokens", count: 1 };
      const owned = Object.entries(state.deeds).filter(([, deed]) => deed.ownerId === player.id);
      if (owned.length > 0) return { type: "sellDeed", nodeId: pick(rng, owned)[0] };
      return { type: "bankrupt" };
    }
    case "stranded":
      return { type: "resolveStranded" };
    case "solar_flare":
      return { type: "acknowledgeFlare" };
    case "post_roll":
      return { type: "endTurn" };
    default:
      return null;
  }
}

function checkInvariants(state: GameState): void {
  expect(state.players.length).toBeGreaterThanOrEqual(2);
  expect(state.stationSupply).toBeGreaterThanOrEqual(0);
  for (const player of state.players) {
    expect(player.credits).toBeGreaterThanOrEqual(0);
    expect(player.fuel).toBeGreaterThanOrEqual(0);
    expect(player.fuel).toBeLessThanOrEqual(defaultBoard.rules.maxFuel);
    expect(player.unplacedStations).toBeGreaterThanOrEqual(0);
    if (!player.eliminated) {
      expect(defaultBoard.byId.has(player.nodeId)).toBe(true);
    }
  }
  for (const [nodeId, deed] of Object.entries(state.deeds)) {
    expect(defaultBoard.byId.get(nodeId)?.deed).toBeDefined();
    if (deed.ownerId !== null) {
      expect(state.players.some((player) => player.id === deed.ownerId)).toBe(true);
    }
  }
  if (state.phase === "pre_roll" || state.phase === "post_roll") {
    expect(state.pending).toBeNull();
  }
}

describe("random playouts", () => {
  const seeds = Array.from({ length: 10 }, (_, index) => index + 1);
  const STEP_BUDGET = 1500;

  it("never wedges, never breaks an invariant", () => {
    let finished = 0;
    for (const seed of seeds) {
      const rng = mulberry32(seed);
      let state: GameState = newGame(["ada", "bea", "cy"], { board: defaultBoard });
      let steps = 0;
      while (state.phase !== "game_over" && steps < STEP_BUDGET) {
        const action = nextAction(state, rng);
        expect(action, `seed ${seed}: no action for phase ${state.phase}`).not.toBeNull();
        state = applyAction(state, action as GameAction, defaultBoard);
        if (steps % 5 === 0) checkInvariants(state);
        steps += 1;
      }
      checkInvariants(state);
      expect(state.log.length).toBeGreaterThan(10);
      if (state.phase === "game_over") {
        finished += 1;
        expect(state.players.filter((player) => !player.eliminated).length).toBe(1);
      }
    }
    // The loop must be able to end: a budget of 1500 actions with these
    // seeds finishes at least one table.
    expect(finished).toBeGreaterThan(0);
  });
});
