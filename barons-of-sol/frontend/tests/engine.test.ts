// The phone engine against the same numbers the Python suite checks.

import { describe, expect, it } from "vitest";
import {
  acceptTakeover,
  acknowledgeSolarFlare,
  buyDeed,
  buyStations,
  buybackPrice,
  chooseDestination,
  currentPlayer,
  declineBuy,
  declareBankruptcy,
  endTurn,
  newGame,
  placeStation,
  purchasePrice,
  refuel,
  rentDue,
  resolveStranded,
  roll,
  sellDeed,
  sellTokens,
} from "../src/game/engine/turn";
import { forSale, takeoverEligible } from "../src/game/engine/fuel";
import { legalMoves } from "../src/game/engine/movement";
import { indexBoard } from "../src/game/engine/boardIndex";
import { board } from "../src/game/board";
import type { GameState, Player } from "../src/game/engine/types";
import { saveGame, loadGame, clearSave, type StorageLike } from "../src/game/engine/storage";

const boardIndex = indexBoard(board);

function seat(state: GameState, playerId: string, changes: Partial<Player>): GameState {
  return {
    ...state,
    players: state.players.map((player) =>
      player.id === playerId ? { ...player, ...changes } : player,
    ),
  };
}

function own(
  state: GameState,
  nodeId: string,
  ownerId: string | null,
  hasStation = false,
): GameState {
  return { ...state, deeds: { ...state.deeds, [nodeId]: { ownerId, hasStation } } };
}

function kinds(state: GameState): string[] {
  return state.log.map((event) => event.kind);
}

function mercuryDebt(changes: Partial<Player> = {}, seats = 2): GameState {
  const state = own(newGame(["ada", "bea", "cy"].slice(0, seats), { board: boardIndex }), "Mercury", "bea");
  const dealt = seat(state, "ada", changes);
  const rolled = roll(dealt, [1, 3], boardIndex);
  expect(rolled.phase).toBe("debt");
  return rolled;
}

describe("setup", () => {
  it("deals the 1986 opening hand", () => {
    const state = newGame(["ada", "bea"], { names: { ada: "Ada" }, board: boardIndex });
    expect(state.phase).toBe("pre_roll");
    expect(state.turnIndex).toBe(0);
    expect(currentPlayer(state).name).toBe("Ada");
    expect(currentPlayer(state).nodeId).toBe("Earth");
    expect(currentPlayer(state).credits).toBe(1995);
    expect(currentPlayer(state).fuel).toBe(25);
    expect(currentPlayer(state).unplacedStations).toBe(3);
    expect(state.stationSupply).toBe(40);
    expect(Object.keys(state.deeds)).toHaveLength(48);
    expect(Object.values(state.deeds).every((deed) => deed.ownerId === null)).toBe(true);
  });

  it("wants two to six seats", () => {
    expect(() => newGame(["only"])).toThrow(/2 to 6/);
    expect(() => newGame(Array.from({ length: 7 }, (_, index) => `p${index}`))).toThrow(/2 to 6/);
    expect(() => newGame(["ada", "ada"])).toThrow(/unique/);
  });
});

describe("movement", () => {
  const fresh = newGame(["ada", "bea"], { board: boardIndex });

  it("leaves Earth, spends pips, and collects Station I", () => {
    const state = roll(fresh, [2, 3], boardIndex);
    const ada = currentPlayer(state);
    expect(ada.nodeId).toBe("Station_1");
    expect(ada.fuel).toBe(20);
    expect(ada.credits).toBe(1995 + 450);
    expect(state.phase).toBe("post_roll");
    expect(kinds(state)).toContain("station_bonus");
    expect(kinds(state)).not.toContain("passed_earth");
  });

  it("offers the branch at Ganymede and flies the pick", () => {
    let state = seat(fresh, "ada", { nodeId: "Space_Jupiter_2", fuel: 5 });
    state = roll(state, [1, 2], boardIndex);
    expect(state.phase).toBe("choose_move");
    expect(state.pending).toMatchObject({
      destinations: ["Jupiter_Sinope", "Lab_Jupiter"],
    });
    expect(currentPlayer(state).nodeId).toBe("Space_Jupiter_2");
    expect(() => chooseDestination(state, "Jupiter_Io", boardIndex)).toThrow();
    const chosen = chooseDestination(state, "Lab_Jupiter", boardIndex);
    expect(currentPlayer(chosen).nodeId).toBe("Lab_Jupiter");
    expect(currentPlayer(chosen).fuel).toBe(5);
    expect(chosen.phase).toBe("buy");
    expect(chosen.pending).toMatchObject({ price: 250 });
  });

  it("withholds Sinope below five pellets", () => {
    let state = seat(fresh, "ada", { nodeId: "Space_Jupiter_2", fuel: 4 });
    state = roll(state, [1, 2], boardIndex);
    expect(currentPlayer(state).nodeId).toBe("Lab_Jupiter");
    expect(state.phase).toBe("buy");
  });

  it("keeps a gravity well from holding the ship", () => {
    const plan = legalMoves("Jupiter_Sinope", 3, { fuel: 10, board: boardIndex });
    expect(plan.options).toHaveLength(0);
    expect(plan.reason).toBe("blocked_by_wells");
  });
});

describe("bonuses", () => {
  const fresh = newGame(["ada", "bea"], { board: boardIndex });

  it("pays 1000 for landing on Earth and not the pass as well", () => {
    const state = roll(seat(fresh, "ada", { nodeId: "Space_Neptune_4" }), [2, 3], boardIndex);
    expect(currentPlayer(state).nodeId).toBe("Earth");
    expect(currentPlayer(state).credits).toBe(1995 + 1000);
    expect(kinds(state)).toContain("landed_earth");
    expect(kinds(state)).not.toContain("passed_earth");
  });

  it("pays the pass and the station bonus", () => {
    const state = roll(seat(fresh, "ada", { nodeId: "Lab_Earth" }), [1, 5], boardIndex);
    expect(currentPlayer(state).nodeId).toBe("Station_1");
    expect(currentPlayer(state).credits).toBe(1995 + 500 + 450);
    expect(kinds(state)).toContain("passed_earth");
  });

  it("grants one token at Station IV from the supply", () => {
    const state = roll(seat(fresh, "ada", { nodeId: "Lab_Uranus" }), [1, 2], boardIndex);
    expect(currentPlayer(state).nodeId).toBe("Station_4");
    expect(currentPlayer(state).unplacedStations).toBe(4);
    expect(state.stationSupply).toBe(39);
  });
});

describe("rent", () => {
  const fresh = newGame(["ada", "bea"], { board: boardIndex });

  it("indexes the rent table by deeds held", () => {
    let state = own(fresh, "Jupiter_Io", "bea");
    expect(rentDue(state, "Jupiter_Io", "ada", boardIndex)).toBe(110);
    state = own(state, "Jupiter_Elara", "bea");
    state = own(state, "Jupiter_Callisto", "bea");
    expect(rentDue(state, "Jupiter_Io", "ada", boardIndex)).toBe(255);
    expect(rentDue(state, "Jupiter_Io", "bea", boardIndex)).toBe(0);
    expect(rentDue(state, "Earth", "ada", boardIndex)).toBe(0);
  });

  it("pays the owner on landing", () => {
    const state = roll(own(fresh, "Mercury", "bea"), [1, 3], boardIndex);
    expect(currentPlayer(state).nodeId).toBe("Mercury");
    expect(currentPlayer(state).credits).toBe(1995 - 1035);
    expect(currentPlayer(state).fuel).toBe(21);
    expect(state.players[1].credits).toBe(1995 + 1035);
    expect(state.phase).toBe("post_roll");
  });

  it("counts the pass bonus before the rent", () => {
    let state = seat(fresh, "ada", { nodeId: "Lab_Earth", credits: 0 });
    state = own(state, "Earth_Moon", "bea");
    state = roll(state, [1, 2], boardIndex);
    expect(currentPlayer(state).nodeId).toBe("Earth_Moon");
    expect(currentPlayer(state).credits).toBe(500 - 440);
    expect(kinds(state)).not.toContain("debt");
  });

  it("charges rent again when the ship cannot leave", () => {
    let state = seat(fresh, "ada", { nodeId: "Jupiter_Ganymede", fuel: 3 });
    state = own(state, "Jupiter_Ganymede", "bea");
    state = roll(state, [4, 3], boardIndex);
    expect(currentPlayer(state).credits).toBe(1995 - 125);
    expect(kinds(state)).not.toContain("buy_offer");
  });

  it("opens a debt hook when the rent cannot be paid", () => {
    let state = own(fresh, "Mercury", "bea");
    state = seat(state, "ada", { credits: 50 });
    state = roll(state, [1, 3], boardIndex);
    expect(state.phase).toBe("debt");
    expect(state.pending).toMatchObject({
      kind: "debt",
      debtorId: "ada",
      creditorId: "bea",
      amount: 1035,
      nodeId: "Mercury",
    });
    expect(() => endTurn(state)).toThrow();
  });
});

describe("buying", () => {
  const fresh = newGame(["ada", "bea"], { board: boardIndex });

  it("offers the deed, then buys or declines", () => {
    const offered = roll(fresh, [1, 3], boardIndex);
    expect(offered.phase).toBe("buy");
    expect(offered.pending).toMatchObject({ nodeId: "Mercury", price: 375 });
    const bought = buyDeed(offered, boardIndex);
    expect(bought.phase).toBe("post_roll");
    expect(bought.deeds.Mercury.ownerId).toBe("ada");
    expect(currentPlayer(bought).credits).toBe(1995 - 375);
    const declined = declineBuy(offered);
    expect(declined.deeds.Mercury.ownerId).toBeNull();
    expect(currentPlayer(declined).credits).toBe(1995);
  });

  it("adds a station still on the deed to the price", () => {
    const offered = roll(fresh, [1, 3], boardIndex);
    const withStation: GameState = {
      ...offered,
      deeds: { ...offered.deeds, Mercury: { ownerId: null, hasStation: true } },
      pending: { kind: "buy", nodeId: "Mercury", price: 875 },
    };
    expect(purchasePrice(withStation, "Mercury", boardIndex)).toBe(875);
    const bought = buyDeed(withStation, boardIndex);
    expect(currentPlayer(bought).credits).toBe(1995 - 875);
    expect(bought.deeds.Mercury.hasStation).toBe(true);
  });
});

describe("fuel", () => {
  const fresh = newGame(["ada", "bea"], { board: boardIndex });

  it("prices Earth, docks, and a station on a body", () => {
    expect(forSale(fresh.deeds, "Earth", "ada", boardIndex)).toEqual({ price: 25, payeeId: null });
    expect(forSale(fresh.deeds, "Dock_Solar", "ada", boardIndex)).toEqual({ price: 10, payeeId: null });
    expect(forSale(fresh.deeds, "Lab_Earth", "ada", boardIndex)).toBeNull();
    expect(forSale(fresh.deeds, "Mercury", "ada", boardIndex)).toBeNull();
    const owned = own(fresh, "Mercury", "ada", true);
    expect(forSale(owned.deeds, "Mercury", "ada", boardIndex)).toEqual({ price: 0, payeeId: "ada" });
  });

  it("uses the owner's tier", () => {
    let state = own(fresh, "Jupiter_Io", "bea", true);
    expect(forSale(state.deeds, "Jupiter_Io", "ada", boardIndex)).toEqual({ price: 15, payeeId: "bea" });
    state = own(state, "Jupiter_Elara", "bea");
    state = own(state, "Jupiter_Callisto", "bea");
    expect(forSale(state.deeds, "Jupiter_Io", "ada", boardIndex)?.price).toBe(25);
  });

  it("refuels an exact count and pays the owner", () => {
    let state = own(fresh, "Dock_Solar", "bea");
    state = seat(state, "ada", { nodeId: "Dock_Solar", fuel: 22 });
    const filled = refuel(state, 2, boardIndex);
    expect(currentPlayer(filled).fuel).toBe(24);
    expect(currentPlayer(filled).credits).toBe(1995 - 20);
    expect(filled.players[1].credits).toBe(1995 + 20);
    expect(() => refuel(filled, 5, boardIndex)).toThrow(/past full/);
  });

  it("places a station on a body and then sells pellets", () => {
    let state = own(fresh, "Mercury", "ada");
    state = seat(state, "ada", { nodeId: "Mercury", fuel: 10 });
    const placed = placeStation(state, "Mercury", boardIndex);
    expect(placed.deeds.Mercury.hasStation).toBe(true);
    expect(currentPlayer(placed).unplacedStations).toBe(2);
    const filled = refuel(placed, 2, boardIndex);
    expect(currentPlayer(filled).fuel).toBe(12);
    expect(currentPlayer(filled).credits).toBe(1995);
  });

  it("marks a bare body in the gray band for takeover", () => {
    const state = own(fresh, "Mercury", "bea");
    expect(takeoverEligible(state.deeds, "Mercury", "ada", 11, boardIndex)).toBe(true);
    expect(takeoverEligible(state.deeds, "Mercury", "ada", 12, boardIndex)).toBe(false);
    expect(takeoverEligible(state.deeds, "Mercury", "bea", 0, boardIndex)).toBe(false);
    expect(takeoverEligible(own(state, "Mercury", "bea", true).deeds, "Mercury", "ada", 5, boardIndex)).toBe(false);
  });

  it("buys stations only at a Trader Station", () => {
    expect(() => buyStations(fresh, 1, boardIndex)).toThrow(/Trader Station/);
    const atStation = roll(fresh, [2, 3], boardIndex);
    const bought = buyStations(atStation, 1, boardIndex);
    expect(currentPlayer(bought).unplacedStations).toBe(4);
    expect(bought.stationSupply).toBe(39);
    expect(currentPlayer(bought).credits).toBe(1995 + 450 - 500);
  });
});

describe("debt", () => {
  it("settles with one token", () => {
    const state = mercuryDebt({ credits: 535 });
    const paid = sellTokens(state, 1, boardIndex);
    expect(paid.phase).toBe("post_roll");
    expect(currentPlayer(paid).credits).toBe(0);
    expect(currentPlayer(paid).unplacedStations).toBe(2);
    expect(paid.players[1].credits).toBe(1995 + 1035);
    expect(kinds(paid)).toContain("debt_paid");
  });

  it("sells tokens before deeds", () => {
    let state = mercuryDebt({ credits: 0, unplacedStations: 1 });
    state = own(state, "Venus", "ada", true);
    expect(() => sellDeed(state, "Venus", boardIndex)).toThrow(/before deeds/);
    state = sellTokens(state, 1, boardIndex);
    expect(state.phase).toBe("debt");
    expect(currentPlayer(state).credits).toBe(500);
    state = sellDeed(state, "Venus", boardIndex);
    expect(state.phase).toBe("post_roll");
    expect(currentPlayer(state).credits).toBe(500 + 975 - 1035);
    expect(state.deeds.Venus.hasStation).toBe(true);
  });

  it("gives the creditor what is left on bankruptcy", () => {
    let state = mercuryDebt({ credits: 100, unplacedStations: 2 });
    state = own(state, "Venus", "ada", true);
    const done = declareBankruptcy(state, boardIndex);
    expect(done.phase).toBe("game_over");
    expect(currentPlayer(done).id).toBe("bea");
    expect(done.players[0].eliminated).toBe(true);
    expect(done.players[0].nodeId).toBe("");
    expect(done.deeds.Venus.ownerId).toBe("bea");
    expect(done.players[1].credits).toBe(1995 + 100);
    expect(done.players[1].unplacedStations).toBe(5);
    expect(done.log.at(-1)?.kind).toBe("game_over");
  });

  it("keeps a third seat playing", () => {
    const done = declareBankruptcy(mercuryDebt({ credits: 0, unplacedStations: 0 }, 3), boardIndex);
    expect(done.phase).toBe("pre_roll");
    expect(currentPlayer(done).id).toBe("bea");
    expect(done.players[2].eliminated).toBe(false);
  });
});

describe("buyback", () => {
  it("sells a deed from anywhere and pays for a station", () => {
    const state = own(newGame(["ada", "bea"]), "Venus", "ada", true);
    expect(buybackPrice(state, "Venus", boardIndex)).toBe(475 + 500);
    const sold = sellDeed(state, "Venus", boardIndex);
    expect(sold.deeds.Venus.ownerId).toBeNull();
    expect(sold.deeds.Venus.hasStation).toBe(true);
    expect(currentPlayer(sold).credits).toBe(1995 + 975);
  });

  it("sells tokens only at a Trader Station outside a debt", () => {
    const fresh = newGame(["ada", "bea"], { board: boardIndex });
    expect(() => sellTokens(fresh, 1, boardIndex)).toThrow(/Trader Station/);
    const atStation = roll(fresh, [2, 3], boardIndex);
    const sold = sellTokens(atStation, 1, boardIndex);
    expect(currentPlayer(sold).unplacedStations).toBe(2);
    expect(currentPlayer(sold).credits).toBe(1995 + 450 + 500);
  });
});

describe("stranding", () => {
  const fresh = newGame(["ada", "bea"], { board: boardIndex });

  it("stops a ship with too few pellets", () => {
    const state = roll(seat(fresh, "ada", { nodeId: "Mars", fuel: 1, credits: 80 }), [2, 2], boardIndex);
    expect(state.phase).toBe("stranded");
    const done = resolveStranded(state, boardIndex);
    expect(done.phase).toBe("game_over");
    expect(currentPlayer(done).id).toBe("bea");
    expect(done.players[0].eliminated).toBe(true);
    expect(done.stationSupply).toBe(43);
  });

  it("refuses to strand a ship that can refuel first", () => {
    const state = seat(fresh, "ada", { nodeId: "Earth", fuel: 1, credits: 1995 });
    expect(() => roll(state, [1, 2], boardIndex)).toThrow(/refuel before rolling/);
  });
});

describe("turn loop", () => {
  const fresh = newGame(["ada", "bea"], { board: boardIndex });

  it("passes the turn to the next seat", () => {
    const after = endTurn(roll(fresh, [2, 3], boardIndex), boardIndex);
    expect(after.phase).toBe("pre_roll");
    expect(currentPlayer(after).id).toBe("bea");
    expect(after.lastRoll).toBeNull();
  });

  it("stops on doubles for a Solar Flare", () => {
    const flare = roll(fresh, [3, 3], boardIndex);
    expect(flare.phase).toBe("solar_flare");
    expect(currentPlayer(flare).nodeId).toBe("Earth");
    const after = acknowledgeSolarFlare(flare);
    expect(after.phase).toBe("pre_roll");
    expect(currentPlayer(after).id).toBe("bea");
    expect(currentPlayer(after).credits).toBe(1995);
  });

  it("ends the game when one seat is left", () => {
    const done = declareBankruptcy(mercuryDebt({ credits: 0, unplacedStations: 0 }), boardIndex);
    expect(done.phase).toBe("game_over");
  });
});

describe("save file", () => {
  function memoryStorage(): StorageLike & { data: Map<string, string> } {
    const data = new Map<string, string>();
    return {
      data,
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => void data.set(key, value),
      removeItem: (key) => void data.delete(key),
    };
  }

  it("round-trips a game", () => {
    const storage = memoryStorage();
    const state = roll(newGame(["ada", "bea"], { board: boardIndex }), [2, 3], boardIndex);
    expect(saveGame(state, storage)).toBe(true);
    expect(loadGame(storage)).toEqual(state);
    clearSave(storage);
    expect(loadGame(storage)).toBeNull();
  });

  it("refuses a save from another version", () => {
    const storage = memoryStorage();
    storage.setItem("barons-of-sol/save/v1", JSON.stringify({ version: 99, state: {} }));
    expect(loadGame(storage)).toBeNull();
  });
});
