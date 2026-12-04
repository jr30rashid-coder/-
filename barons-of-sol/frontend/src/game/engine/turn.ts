// One turn, as plain data. A port of `backend/turn.py`.
//
// Callers pass the dice. Nothing here reads a clock or a random source and
// nothing here writes storage. `newGame` deals the 1986 starting Credits,
// Fusion pellets, and fuel-station tokens; the action functions then play
// the turn: move, choose a branch, buy or decline, refuel, place stations,
// pay rent, settle a debt, or lose the ship.
//
// The Python engine remains the reference. The rule set is the 1986
// printing; every number comes from `backend/data/board.json`.

import type { BoardNode } from "../board";
import {
  type BoardIndex,
  defaultBoard,
  isLandable,
  node as boardNode,
} from "./boardIndex";
import {
  FuelError,
  canReach,
  forSale,
  ownersInGroup,
  takeoverEligible,
  type FuelSale,
} from "./fuel";
import {
  type MoveOption,
  type MovePlan,
  legalMoves,
  requiresChoice,
  stayed,
} from "./movement";
import {
  BUY,
  CHOOSE_MOVE,
  DEBT,
  GAME_OVER,
  POST_ROLL,
  PRE_ROLL,
  SOLAR_FLARE,
  STRANDED,
  TAKEOVER,
  TurnError,
  cloneState,
  isFreeAction,
  type BuyOfferPending,
  type DeedState,
  type Dice,
  type GameEvent,
  type GameState,
  type Player,
  type TakeoverOfferPending,
} from "./types";

const MIN_PLAYERS = 2;
const MAX_PLAYERS = 6;

export function newGame(
  playerIds: string[],
  options: { names?: Record<string, string>; board?: BoardIndex } = {},
): GameState {
  const board = options.board ?? defaultBoard;
  const ids = playerIds.slice();
  if (ids.length < MIN_PLAYERS || ids.length > MAX_PLAYERS) {
    throw new TurnError(`a game has ${MIN_PLAYERS} to ${MAX_PLAYERS} players`);
  }
  if (new Set(ids).size !== ids.length || ids.some((id) => typeof id !== "string" || id.length === 0)) {
    throw new TurnError("player ids must be unique non-empty strings");
  }
  const names = options.names ?? {};
  const rules = board.rules;
  const supply = rules.totalStations - rules.startStations * ids.length;
  if (supply < 0) throw new TurnError("not enough fuel stations for this table");
  const players: Player[] = ids.map((id) => ({
    id,
    name: typeof names[id] === "string" && names[id] ? names[id] : id,
    nodeId: board.startId,
    credits: rules.startCredits,
    fuel: rules.startFuel,
    unplacedStations: rules.startStations,
    eliminated: false,
  }));
  const deeds: Record<string, DeedState> = {};
  for (const entry of board.nodes) {
    if (entry.deed !== undefined) deeds[entry.id] = { ownerId: null, hasStation: false };
  }
  return {
    players,
    turnIndex: 0,
    phase: PRE_ROLL,
    deeds,
    stationSupply: supply,
    pending: null,
    lastRoll: null,
    log: [{ kind: "game_started", playerId: ids[0] }],
  };
}

export function currentPlayer(state: GameState): Player {
  return state.players[state.turnIndex];
}

export function roll(
  state: GameState,
  dice: Dice,
  board: BoardIndex = defaultBoard,
): GameState {
  requirePhase(state, PRE_ROLL);
  const value = requireDice(dice);
  const player = currentPlayer(state);
  if (player.eliminated) throw new TurnError("an eliminated player cannot roll");
  const here = boardNode(board, player.nodeId);

  if (
    here.kind === "body" &&
    player.fuel < board.rules.minFuelToDepart
  ) {
    if (canEscapeStranding(state, player, board)) {
      throw new TurnError("refuel before rolling; this space sells Fusion pellets");
    }
    return withLog(
      {
        ...state,
        phase: STRANDED,
        pending: { kind: "stranded", playerId: player.id },
        lastRoll: null,
      },
      {
        kind: "stranded",
        playerId: player.id,
        nodeId: player.nodeId,
        amount: player.fuel,
      },
    );
  }

  const next: GameState = { ...state, lastRoll: value };
  if (value[0] === value[1]) {
    return withLog(
      { ...next, phase: SOLAR_FLARE, pending: { kind: "solar_flare" } },
      { kind: "solar_flare", playerId: player.id, nodeId: player.nodeId, dice: value },
    );
  }

  let plan: MovePlan;
  try {
    plan = legalMoves(player.nodeId, value[0] + value[1], {
      fuel: player.fuel,
      board,
    });
  } catch (error) {
    throw asTurnError(error);
  }

  if (requiresChoice(plan)) {
    return withLog(
      {
        ...next,
        phase: CHOOSE_MOVE,
        pending: { kind: "choose_move", destinations: plan.options.map((option) => option.destinationId) },
      },
      {
        kind: "choose_move",
        playerId: player.id,
        dice: value,
        detail: plan.options.map((option) => option.destinationId).join(","),
      },
    );
  }
  return applyPlan(next, plan, board, player);
}

export function chooseDestination(
  state: GameState,
  destinationId: string,
  board: BoardIndex = defaultBoard,
): GameState {
  requirePhase(state, CHOOSE_MOVE);
  const pending = state.pending;
  if (pending === null || pending.kind !== "choose_move" || !pending.destinations.includes(destinationId)) {
    throw new TurnError(`${JSON.stringify(destinationId)} is not one of the offered destinations`);
  }
  const player = currentPlayer(state);
  const distance = (state.lastRoll as Dice)[0] + (state.lastRoll as Dice)[1];
  let plan: MovePlan;
  try {
    plan = legalMoves(player.nodeId, distance, { fuel: player.fuel, board });
  } catch (error) {
    throw asTurnError(error);
  }
  const option = plan.options.find((item) => item.destinationId === destinationId);
  if (option === undefined) {
    throw new TurnError(`${JSON.stringify(destinationId)} is not a legal destination`);
  }
  return applyOption(state, plan, option, board, player);
}

export function buyDeed(state: GameState, board: BoardIndex = defaultBoard): GameState {
  requirePhase(state, BUY);
  const offer = state.pending;
  if (offer === null || offer.kind !== "buy") throw new TurnError("no deed is on offer");
  const player = currentPlayer(state);
  const price = purchasePrice(state, offer.nodeId, board);
  if (price !== offer.price) throw new TurnError("the offered price no longer matches the deed");
  if (player.credits < price) throw new TurnError("not enough Credits");
  const deed = state.deeds[offer.nodeId];
  const deeds = { ...state.deeds, [offer.nodeId]: { ownerId: player.id, hasStation: deed.hasStation } };
  const buyer = { ...player, credits: player.credits - price };
  return enterPost(putPlayer({ ...state, deeds }, buyer), [
    { kind: "bought", playerId: buyer.id, nodeId: offer.nodeId, amount: price },
  ]);
}

export function declineBuy(state: GameState): GameState {
  requirePhase(state, BUY);
  const offer = state.pending;
  if (offer === null || offer.kind !== "buy") throw new TurnError("no deed is on offer");
  return enterPost(state, [
    {
      kind: "declined_buy",
      playerId: currentPlayer(state).id,
      nodeId: offer.nodeId,
      amount: offer.price,
    },
  ]);
}

export function refuel(
  state: GameState,
  pellets: number,
  board: BoardIndex = defaultBoard,
): GameState {
  requireFreeAction(state);
  const count = requireCount(pellets, "pellets");
  const player = currentPlayer(state);
  if (player.fuel + count > board.rules.maxFuel) {
    throw new TurnError("that fills the tank past full");
  }
  const sale = saleAt(state, player, board);
  if (sale === null) throw new TurnError("Fusion pellets are not sold here");
  const cost = sale.price * count;
  if (player.credits < cost) throw new TurnError("not enough Credits");
  const buyer = { ...player, fuel: player.fuel + count, credits: player.credits - cost };
  let next = putPlayer(state, buyer);
  if (cost > 0 && sale.payeeId !== null && sale.payeeId !== player.id) {
    const payee = playerById(next, sale.payeeId);
    next = putPlayer(next, { ...payee, credits: payee.credits + cost });
  }
  return withLog(next, {
    kind: "refueled",
    playerId: buyer.id,
    nodeId: buyer.nodeId,
    amount: count,
    otherId: sale.payeeId ?? undefined,
    detail: String(cost),
  });
}

export function buyStations(
  state: GameState,
  count = 1,
  board: BoardIndex = defaultBoard,
): GameState {
  requireFreeAction(state);
  const quantity = requireCount(count, "stations");
  const player = currentPlayer(state);
  if (boardNode(board, player.nodeId).kind !== "station") {
    throw new TurnError("fuel stations are bought at a Trader Station");
  }
  if (state.stationSupply < quantity) throw new TurnError("the supply is short");
  const cost = board.rules.stationPrice * quantity;
  if (player.credits < cost) throw new TurnError("not enough Credits");
  const buyer = {
    ...player,
    credits: player.credits - cost,
    unplacedStations: player.unplacedStations + quantity,
  };
  const next = putPlayer(state, buyer);
  return withLog(
    { ...next, stationSupply: next.stationSupply - quantity },
    { kind: "bought_stations", playerId: buyer.id, nodeId: buyer.nodeId, amount: quantity },
  );
}

export function placeStation(
  state: GameState,
  nodeId: string,
  board: BoardIndex = defaultBoard,
): GameState {
  requireFreeAction(state);
  const player = currentPlayer(state);
  if (player.unplacedStations < 1) throw new TurnError("no fuel station to place");
  const here = boardNode(board, nodeId);
  const held = state.deeds[nodeId];
  if (here.kind !== "body" || here.deed === undefined || !held || held.ownerId !== player.id) {
    throw new TurnError("a fuel station goes on a planet or moon you own");
  }
  if (held.hasStation) throw new TurnError("that body already has a fuel station");
  const deeds = { ...state.deeds, [nodeId]: { ownerId: player.id, hasStation: true } };
  const owner = { ...player, unplacedStations: player.unplacedStations - 1 };
  return withLog(putPlayer({ ...state, deeds }, owner), {
    kind: "placed_station",
    playerId: owner.id,
    nodeId,
  });
}

export function acceptTakeover(state: GameState, board: BoardIndex = defaultBoard): GameState {
  requirePhase(state, TAKEOVER);
  const offer = state.pending;
  if (offer === null || offer.kind !== "takeover") throw new TurnError("no takeover is on offer");
  const player = currentPlayer(state);
  if (player.credits < offer.price) throw new TurnError("not enough Credits");
  const held = state.deeds[offer.nodeId];
  if (held.ownerId !== offer.ownerId) throw new TurnError("that deed changed hands");
  const owner = playerById(state, offer.ownerId);
  const buyer = { ...player, credits: player.credits - offer.price };
  const seller = { ...owner, credits: owner.credits + offer.price };
  const deeds = {
    ...state.deeds,
    [offer.nodeId]: { ownerId: buyer.id, hasStation: held.hasStation },
  };
  let next = putPlayer(state, buyer);
  next = putPlayer(next, seller);
  next = { ...next, deeds };
  return enterPost(next, [
    {
      kind: "takeover",
      playerId: buyer.id,
      otherId: offer.ownerId,
      nodeId: offer.nodeId,
      amount: offer.price,
    },
  ]);
}

export function declineTakeover(state: GameState, board: BoardIndex = defaultBoard): GameState {
  requirePhase(state, TAKEOVER);
  const offer = state.pending;
  if (offer === null || offer.kind !== "takeover") throw new TurnError("no takeover is on offer");
  const player = currentPlayer(state);
  return chargeRent(state, player, board, [
    {
      kind: "declined_takeover",
      playerId: player.id,
      otherId: offer.ownerId,
      nodeId: offer.nodeId,
      amount: offer.price,
    },
  ]);
}

export function sellTokens(
  state: GameState,
  count = 1,
  board: BoardIndex = defaultBoard,
): GameState {
  const quantity = requireCount(count, "tokens");
  const player = currentPlayer(state);
  if (state.phase === DEBT) {
    // Selling tokens is the first way out of a debt.
  } else if (isFreeAction(state.phase)) {
    if (boardNode(board, player.nodeId).kind !== "station") {
      throw new TurnError("unplaced fuel stations are sold at a Trader Station");
    }
  } else {
    throw new TurnError(`tokens cannot be sold during ${state.phase}`);
  }
  if (quantity > player.unplacedStations) throw new TurnError("not enough unplaced fuel stations");
  const proceeds = board.rules.stationPrice * quantity;
  const seller = {
    ...player,
    credits: player.credits + proceeds,
    unplacedStations: player.unplacedStations - quantity,
  };
  let next = putPlayer(state, seller);
  next = { ...next, stationSupply: next.stationSupply + quantity };
  next = withLog(next, { kind: "sold_tokens", playerId: seller.id, amount: quantity, detail: String(proceeds) });
  return settleDebtIfPaid(next);
}

export function sellDeed(
  state: GameState,
  nodeId: string,
  board: BoardIndex = defaultBoard,
): GameState {
  if (!isFreeAction(state.phase) && state.phase !== DEBT) {
    throw new TurnError(`deeds cannot be sold during ${state.phase}`);
  }
  const player = currentPlayer(state);
  if (state.phase === DEBT && player.unplacedStations > 0) {
    throw new TurnError("sell unplaced fuel stations before deeds");
  }
  const held = state.deeds[nodeId];
  if (!held || held.ownerId !== player.id) throw new TurnError("you do not own that deed");
  const price = buybackPrice(state, nodeId, board);
  const deeds = { ...state.deeds, [nodeId]: { ownerId: null, hasStation: held.hasStation } };
  const seller = { ...player, credits: player.credits + price };
  let next = putPlayer({ ...state, deeds }, seller);
  next = withLog(next, { kind: "sold_deed", playerId: seller.id, nodeId, amount: price });
  return settleDebtIfPaid(next);
}

export function declareBankruptcy(state: GameState, board: BoardIndex = defaultBoard): GameState {
  requirePhase(state, DEBT);
  const pending = state.pending;
  if (pending === null || pending.kind !== "debt") throw new TurnError("no debt is owed");
  const player = currentPlayer(state);
  if (player.credits >= pending.amount) throw new TurnError("the debt can be paid");
  const creditor = playerById(state, pending.creditorId);
  const deeds = { ...state.deeds };
  for (const [nodeId, held] of Object.entries(deeds)) {
    if (held.ownerId === player.id) {
      deeds[nodeId] = { ownerId: creditor.id, hasStation: held.hasStation };
    }
  }
  const winner = {
    ...creditor,
    credits: creditor.credits + player.credits,
    unplacedStations: creditor.unplacedStations + player.unplacedStations,
  };
  const bankrupt = {
    ...player,
    credits: 0,
    unplacedStations: 0,
    eliminated: true,
    nodeId: "",
  };
  let next = putPlayer({ ...state, deeds }, winner);
  next = putPlayer(next, bankrupt);
  next = withLog(next, {
    kind: "bankrupt",
    playerId: bankrupt.id,
    otherId: creditor.id,
    amount: pending.amount,
    nodeId: pending.nodeId,
  });
  return finishElimination(next, player.id, board);
}

export function resolveStranded(state: GameState, board: BoardIndex = defaultBoard): GameState {
  requirePhase(state, STRANDED);
  const pending = state.pending;
  if (pending === null || pending.kind !== "stranded") throw new TurnError("no ship is stranded");
  const player = playerById(state, pending.playerId);
  const deeds = { ...state.deeds };
  for (const [nodeId, held] of Object.entries(deeds)) {
    if (held.ownerId === player.id) {
      deeds[nodeId] = { ownerId: null, hasStation: held.hasStation };
    }
  }
  const returned = player.unplacedStations;
  const gone = {
    ...player,
    credits: 0,
    unplacedStations: 0,
    eliminated: true,
    nodeId: "",
  };
  let next = putPlayer(
    { ...state, deeds, stationSupply: state.stationSupply + returned },
    gone,
  );
  next = withLog(next, { kind: "eliminated", playerId: gone.id, detail: "stranded" });
  return finishElimination(next, player.id, board);
}

export function endTurn(state: GameState): GameState {
  requirePhase(state, POST_ROLL);
  return advance(state);
}

/**
 * Solar Flare, mobile resolution.
 *
 * The Python engine stops on `solar_flare` because the card deck is a later
 * slice. A phone game cannot stop, so this acknowledgement keeps the
 * documented part of the rule: the ship stays where it is, collects no
 * bonus, and pays no rent. The turn then passes. Card effects are not
 * invented here.
 */
export function acknowledgeSolarFlare(state: GameState): GameState {
  requirePhase(state, SOLAR_FLARE);
  const next = withLog(state, {
    kind: "solar_flare_acknowledged",
    playerId: currentPlayer(state).id,
    nodeId: currentPlayer(state).nodeId,
  });
  return advance({ ...next, pending: null });
}

export function groupCount(
  state: GameState,
  ownerId: string,
  group: string,
  board: BoardIndex = defaultBoard,
): number {
  return ownersInGroup(state.deeds, board, ownerId, group);
}

/** Credits owed for landing on, or failing to leave, `nodeId`. */
export function rentDue(
  state: GameState,
  nodeId: string,
  payerId: string,
  board: BoardIndex = defaultBoard,
): number {
  const here = boardNode(board, nodeId);
  const held = state.deeds[nodeId];
  if (here.deed === undefined || held === undefined) return 0;
  const ownerId = held.ownerId;
  if (ownerId === null || ownerId === payerId) return 0;
  const count = groupCount(state, ownerId, here.deed.group, board);
  if (count < 1 || count > here.deed.rent.length) {
    throw new TurnError(`rent table does not cover ${count} deeds in ${here.deed.group}`);
  }
  return here.deed.rent[count - 1];
}

export function buybackPrice(
  state: GameState,
  nodeId: string,
  board: BoardIndex = defaultBoard,
): number {
  const here = boardNode(board, nodeId);
  const held = state.deeds[nodeId];
  if (here.deed === undefined || held === undefined) throw new TurnError(`${nodeId} is not a deed`);
  if (held.ownerId === null) throw new TurnError(`${nodeId} is already held by The Syndicate`);
  return here.deed.price + (held.hasStation ? board.rules.stationPrice : 0);
}

export function purchasePrice(
  state: GameState,
  nodeId: string,
  board: BoardIndex = defaultBoard,
): number {
  const here = boardNode(board, nodeId);
  const deed = state.deeds[nodeId];
  if (here.deed === undefined || deed === undefined) throw new TurnError(`${nodeId} is not for sale`);
  if (deed.ownerId !== null) throw new TurnError(`${nodeId} is already owned`);
  return here.deed.price + (deed.hasStation ? board.rules.stationPrice : 0);
}

/** The pellet on offer where the current ship is, or null. */
export function fuelSaleAt(
  state: GameState,
  player: Player,
  board: BoardIndex = defaultBoard,
): FuelSale | null {
  return forSale(state.deeds, player.nodeId, player.id, board);
}

// -- turn resolution -------------------------------------------------------

function applyPlan(
  state: GameState,
  plan: MovePlan,
  board: BoardIndex,
  player: Player,
): GameState {
  if (stayed(plan)) return resolveStay(state, plan, board, player);
  if (plan.options.length !== 1) throw new TurnError("the roll needs a destination choice");
  return applyOption(state, plan, plan.options[0], board, player);
}

function applyOption(
  state: GameState,
  plan: MovePlan,
  option: MoveOption,
  board: BoardIndex,
  player: Player,
): GameState {
  if (plan.fuelCost > player.fuel) throw new TurnError("tank cannot pay this move");
  const arrived = option.destinationId !== plan.originId;
  const moved = {
    ...player,
    nodeId: option.destinationId,
    fuel: player.fuel - plan.fuelCost,
  };
  let next = putPlayer(state, moved);
  const events: GameEvent[] = [
    {
      kind: "moved",
      playerId: moved.id,
      nodeId: option.destinationId,
      amount: plan.fuelCost,
      dice: state.lastRoll ?? undefined,
    },
  ];
  let current = moved;
  if (arrived) {
    const bonuses = arrivalBonuses(next, current, option, board);
    next = bonuses.state;
    current = bonuses.player;
    events.push(...bonuses.events);
  }
  return resolveLanding(next, current, board, events, { arrived, stayed: false });
}

function resolveStay(
  state: GameState,
  plan: MovePlan,
  board: BoardIndex,
  player: Player,
): GameState {
  const events: GameEvent[] = [
    {
      kind: "stayed",
      playerId: player.id,
      nodeId: player.nodeId,
      dice: state.lastRoll ?? undefined,
      detail: plan.reason ?? undefined,
    },
  ];
  return resolveLanding(state, player, board, events, { arrived: false, stayed: true });
}

function arrivalBonuses(
  state: GameState,
  player: Player,
  option: MoveOption,
  board: BoardIndex,
): { state: GameState; player: Player; events: GameEvent[] } {
  const events: GameEvent[] = [];
  const rules = board.rules;
  let next = state;
  let current = player;

  if (option.landsOnEarth) {
    current = { ...current, credits: current.credits + rules.landEarthCredits };
    next = putPlayer(next, current);
    events.push({ kind: "landed_earth", playerId: current.id, amount: rules.landEarthCredits });
  } else if (option.passesEarth) {
    current = { ...current, credits: current.credits + rules.passEarthCredits };
    next = putPlayer(next, current);
    events.push({ kind: "passed_earth", playerId: current.id, amount: rules.passEarthCredits });
  }

  const here = boardNode(board, current.nodeId);
  if (here.bonus === undefined) return { state: next, player: current, events };

  if (here.bonus.type === "credits") {
    current = { ...current, credits: current.credits + here.bonus.amount };
    next = putPlayer(next, current);
    events.push({
      kind: "station_bonus",
      playerId: current.id,
      nodeId: here.id,
      amount: here.bonus.amount,
      detail: "credits",
    });
    return { state: next, player: current, events };
  }

  if (here.bonus.type !== "free_station") {
    throw new TurnError(`unknown station bonus ${here.bonus.type}`);
  }
  const grant = here.bonus.amount;
  if (next.stationSupply < grant) {
    events.push({
      kind: "station_unavailable",
      playerId: current.id,
      nodeId: here.id,
      amount: grant,
    });
    return { state: next, player: current, events };
  }
  current = { ...current, unplacedStations: current.unplacedStations + grant };
  next = putPlayer(next, current);
  next = { ...next, stationSupply: next.stationSupply - grant };
  events.push({
    kind: "station_bonus",
    playerId: current.id,
    nodeId: here.id,
    amount: grant,
    detail: "free_station",
  });
  return { state: next, player: current, events };
}

function resolveLanding(
  state: GameState,
  player: Player,
  board: BoardIndex,
  events: GameEvent[],
  options: { arrived: boolean; stayed: boolean },
): GameState {
  const here = boardNode(board, player.nodeId);
  const deed = state.deeds[player.nodeId];
  const ownedByOther =
    here.deed !== undefined && deed !== undefined && deed.ownerId !== null && deed.ownerId !== player.id;

  if (
    options.arrived &&
    takeoverEligible(state.deeds, player.nodeId, player.id, player.fuel, board)
  ) {
    const price = here.deed?.price ?? 0;
    events.push({
      kind: "takeover_offer",
      playerId: player.id,
      otherId: deed.ownerId ?? undefined,
      nodeId: player.nodeId,
      amount: price,
    });
    const pending: TakeoverOfferPending = {
      kind: "takeover",
      nodeId: player.nodeId,
      price,
      ownerId: deed.ownerId as string,
    };
    return withLog({ ...state, phase: TAKEOVER, pending }, ...events);
  }

  if (ownedByOther && (options.arrived || options.stayed)) {
    return chargeRent(state, player, board, events);
  }

  if (options.arrived && here.deed !== undefined && deed !== undefined && deed.ownerId === null) {
    const price = purchasePrice(state, player.nodeId, board);
    events.push({ kind: "buy_offer", playerId: player.id, nodeId: player.nodeId, amount: price });
    const pending: BuyOfferPending = { kind: "buy", nodeId: player.nodeId, price };
    return withLog({ ...state, phase: BUY, pending }, ...events);
  }
  return enterPost(state, events);
}

function chargeRent(
  state: GameState,
  player: Player,
  board: BoardIndex,
  events: GameEvent[],
): GameState {
  const nodeId = player.nodeId;
  const amount = rentDue(state, nodeId, player.id, board);
  const ownerId = state.deeds[nodeId].ownerId;
  if (player.credits < amount) {
    events.push({
      kind: "debt",
      playerId: player.id,
      otherId: ownerId ?? undefined,
      nodeId,
      amount,
    });
    return withLog(
      {
        ...state,
        phase: DEBT,
        pending: {
          kind: "debt",
          debtorId: player.id,
          creditorId: ownerId as string,
          amount,
          nodeId,
        },
      },
      ...events,
    );
  }
  const owner = playerById(state, ownerId as string);
  const payer = { ...player, credits: player.credits - amount };
  const paid = { ...owner, credits: owner.credits + amount };
  let next = putPlayer(state, payer);
  next = putPlayer(next, paid);
  events.push({
    kind: "rent_paid",
    playerId: payer.id,
    otherId: paid.id,
    nodeId,
    amount,
  });
  return enterPost(next, events);
}

function advance(state: GameState): GameState {
  const active = state.players
    .map((player, index) => ({ player, index }))
    .filter((entry) => !entry.player.eliminated)
    .map((entry) => entry.index);
  const previous = currentPlayer(state).id;
  if (active.length < 2) {
    const winner = active.length > 0 ? state.players[active[0]].id : previous;
    return withLog(
      { ...state, phase: GAME_OVER, pending: null },
      { kind: "game_over", playerId: winner },
    );
  }
  let next = (state.turnIndex + 1) % state.players.length;
  while (state.players[next].eliminated) {
    next = (next + 1) % state.players.length;
  }
  return withLog(
    { ...state, turnIndex: next, phase: PRE_ROLL, pending: null, lastRoll: null },
    { kind: "turn_ended", playerId: previous, otherId: state.players[next].id },
  );
}

function enterPost(state: GameState, events: GameEvent[]): GameState {
  return withLog({ ...state, phase: POST_ROLL, pending: null }, ...events);
}

function settleDebtIfPaid(state: GameState): GameState {
  if (state.phase !== DEBT || state.pending === null || state.pending.kind !== "debt") return state;
  const pending = state.pending;
  const player = currentPlayer(state);
  if (player.credits < pending.amount) return state;
  const creditor = playerById(state, pending.creditorId);
  const payer = { ...player, credits: player.credits - pending.amount };
  const paid = { ...creditor, credits: creditor.credits + pending.amount };
  let next = putPlayer(state, payer);
  next = putPlayer(next, paid);
  next = withLog(next, {
    kind: "debt_paid",
    playerId: payer.id,
    otherId: paid.id,
    nodeId: pending.nodeId,
    amount: pending.amount,
  });
  return enterPost(next, []);
}

function finishElimination(state: GameState, playerId: string, board: BoardIndex): GameState {
  void board;
  const active = state.players
    .map((player, index) => ({ player, index }))
    .filter((entry) => !entry.player.eliminated)
    .map((entry) => entry.index);
  if (active.length < 2) {
    const winner = active.length > 0 ? active[0] : state.turnIndex;
    return withLog(
      { ...state, phase: GAME_OVER, pending: null, turnIndex: winner },
      { kind: "game_over", playerId: state.players[winner].id },
    );
  }
  let next = (state.turnIndex + 1) % state.players.length;
  while (state.players[next].eliminated) {
    next = (next + 1) % state.players.length;
  }
  return withLog(
    { ...state, turnIndex: next, phase: PRE_ROLL, pending: null, lastRoll: null },
    { kind: "turn_ended", playerId, otherId: state.players[next].id },
  );
}

function withLog(state: GameState, ...events: GameEvent[]): GameState {
  return { ...state, log: [...state.log, ...events] };
}

function putPlayer(state: GameState, player: Player): GameState {
  return {
    ...state,
    players: state.players.map((item) => (item.id === player.id ? player : item)),
  };
}

function playerById(state: GameState, playerId: string): Player {
  const found = state.players.find((player) => player.id === playerId);
  if (!found) throw new TurnError(`unknown player ${playerId}`);
  return found;
}

function requirePhase(state: GameState, phase: GameState["phase"]): void {
  if (state.phase !== phase) {
    throw new TurnError(`action requires phase ${phase}, currently ${state.phase}`);
  }
}

function requireFreeAction(state: GameState): void {
  if (!isFreeAction(state.phase)) {
    throw new TurnError(
      `that action is available before the roll and after landing, currently ${state.phase}`,
    );
  }
}

function requireCount(value: number, label: string): number {
  if (!Number.isInteger(value) || value < 1) {
    throw new TurnError(`${label} must be a positive integer`);
  }
  return value;
}

function canEscapeStranding(state: GameState, player: Player, board: BoardIndex): boolean {
  let sale: FuelSale | null;
  try {
    sale = forSale(state.deeds, player.nodeId, player.id, board);
  } catch (error) {
    throw asTurnError(error);
  }
  return canReach(sale, {
    credits: player.credits,
    fuel: player.fuel,
    target: board.rules.minFuelToDepart,
    maxFuel: board.rules.maxFuel,
  });
}

function saleAt(state: GameState, player: Player, board: BoardIndex): FuelSale | null {
  try {
    return forSale(state.deeds, player.nodeId, player.id, board);
  } catch (error) {
    throw asTurnError(error);
  }
}

function requireDice(dice: Dice): Dice {
  if (!Array.isArray(dice) || dice.length !== 2) {
    throw new TurnError("dice must be two integers from 1 to 6");
  }
  const [first, second] = dice;
  if (
    !Number.isInteger(first) ||
    !Number.isInteger(second) ||
    first < 1 ||
    first > 6 ||
    second < 1 ||
    second > 6
  ) {
    throw new TurnError("dice must be two integers from 1 to 6");
  }
  return [first, second];
}

function asTurnError(error: unknown): TurnError {
  if (error instanceof TurnError) return error;
  if (error instanceof FuelError) return new TurnError(error.message);
  if (error instanceof Error) return new TurnError(error.message);
  return new TurnError(String(error));
}

// -- phone-side action wrapper --------------------------------------------

export type GameAction =
  | { type: "roll"; dice: Dice }
  | { type: "choose"; destinationId: string }
  | { type: "buy" }
  | { type: "declineBuy" }
  | { type: "refuel"; pellets: number }
  | { type: "buyStations"; count: number }
  | { type: "placeStation"; nodeId: string }
  | { type: "acceptTakeover" }
  | { type: "declineTakeover" }
  | { type: "sellTokens"; count: number }
  | { type: "sellDeed"; nodeId: string }
  | { type: "bankrupt" }
  | { type: "resolveStranded" }
  | { type: "acknowledgeFlare" }
  | { type: "endTurn" };

export function applyAction(
  state: GameState,
  action: GameAction,
  board: BoardIndex = defaultBoard,
): GameState {
  switch (action.type) {
    case "roll":
      return roll(state, action.dice, board);
    case "choose":
      return chooseDestination(state, action.destinationId, board);
    case "buy":
      return buyDeed(state, board);
    case "declineBuy":
      return declineBuy(state);
    case "refuel":
      return refuel(state, action.pellets, board);
    case "buyStations":
      return buyStations(state, action.count, board);
    case "placeStation":
      return placeStation(state, action.nodeId, board);
    case "acceptTakeover":
      return acceptTakeover(state, board);
    case "declineTakeover":
      return declineTakeover(state, board);
    case "sellTokens":
      return sellTokens(state, action.count, board);
    case "sellDeed":
      return sellDeed(state, action.nodeId, board);
    case "bankrupt":
      return declareBankruptcy(state, board);
    case "resolveStranded":
      return resolveStranded(state, board);
    case "acknowledgeFlare":
      return acknowledgeSolarFlare(state);
    case "endTurn":
      return endTurn(state);
    default:
      throw new TurnError("unknown action");
  }
}

export { TurnError, cloneState };
export type { BoardNode, MovePlan };
export { legalMoves };
