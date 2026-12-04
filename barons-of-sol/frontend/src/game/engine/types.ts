// Plain-data state for one game of Barons of Sol.
//
// This mirrors `backend/turn.py` field for field, in the same shape the
// Python engine returns. The browser runs the rules locally so the game
// plays on a phone with no server and no network; the Python engine stays
// the reference implementation and both suites check the same tables.

export type Phase =
  | "pre_roll"
  | "choose_move"
  | "buy"
  | "takeover"
  | "post_roll"
  | "solar_flare"
  | "debt"
  | "stranded"
  | "game_over";

export const PRE_ROLL: Phase = "pre_roll";
export const CHOOSE_MOVE: Phase = "choose_move";
export const BUY: Phase = "buy";
export const TAKEOVER: Phase = "takeover";
export const POST_ROLL: Phase = "post_roll";
export const SOLAR_FLARE: Phase = "solar_flare";
export const DEBT: Phase = "debt";
export const STRANDED: Phase = "stranded";
export const GAME_OVER: Phase = "game_over";

export type Dice = [number, number];

export interface Player {
  id: string;
  name: string;
  nodeId: string;
  credits: number;
  fuel: number;
  unplacedStations: number;
  eliminated: boolean;
}

export interface DeedState {
  /** null means The Syndicate still holds the deed. */
  ownerId: string | null;
  hasStation: boolean;
}

export interface ChooseMovePending {
  kind: "choose_move";
  destinations: string[];
}

export interface BuyOfferPending {
  kind: "buy";
  nodeId: string;
  price: number;
}

export interface TakeoverOfferPending {
  kind: "takeover";
  nodeId: string;
  price: number;
  ownerId: string;
}

export interface SolarFlarePending {
  kind: "solar_flare";
}

export interface DebtDuePending {
  kind: "debt";
  debtorId: string;
  creditorId: string;
  amount: number;
  nodeId: string;
}

export interface StrandedPending {
  kind: "stranded";
  playerId: string;
}

export type Pending =
  | ChooseMovePending
  | BuyOfferPending
  | TakeoverOfferPending
  | SolarFlarePending
  | DebtDuePending
  | StrandedPending;

export interface GameEvent {
  kind: string;
  playerId: string;
  nodeId?: string;
  amount?: number;
  otherId?: string;
  dice?: Dice;
  detail?: string;
}

export interface GameState {
  players: Player[];
  turnIndex: number;
  phase: Phase;
  deeds: Record<string, DeedState>;
  stationSupply: number;
  pending: Pending | null;
  lastRoll: Dice | null;
  log: GameEvent[];
}

/** Thrown when an action does not fit the phase, or the arguments are wrong. */
export class TurnError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TurnError";
  }
}

export function isFreeAction(phase: Phase): boolean {
  return phase === PRE_ROLL || phase === POST_ROLL;
}

export function cloneState(state: GameState): GameState {
  return {
    players: state.players.map((player) => ({ ...player })),
    turnIndex: state.turnIndex,
    phase: state.phase,
    deeds: Object.fromEntries(
      Object.entries(state.deeds).map(([nodeId, deed]) => [nodeId, { ...deed }]),
    ),
    stationSupply: state.stationSupply,
    pending: state.pending === null ? null : { ...state.pending },
    lastRoll: state.lastRoll === null ? null : [state.lastRoll[0], state.lastRoll[1]],
    log: state.log.slice(),
  };
}
