// Where a roll lands. A line-by-line port of `backend/movement.py`.
//
// The map is a loop with four branch points. A pull-well never holds a
// ship: a roll that would end there lands on the body in front of it. An
// orbit-well a roll ends on sends the ship along the orbit lane instead.
//
// `legalMoves` is pure. It does not roll dice, charge a player, or decide
// rent. Callers pass the distance and, when they know it, the pellet tank.

import {
  consumesFuel,
  isLandable,
  type BoardIndex,
  defaultBoard,
  node as boardNode,
} from "./boardIndex";

export const STAY_INSUFFICIENT_FUEL = "insufficient_fuel";
export const STAY_BLOCKED_BY_WELLS = "blocked_by_wells";
export const STAY_ARRIVAL_FUEL = "arrival_fuel";
export const STAY_NO_LANDING = "no_landing";

export type StayReason =
  | typeof STAY_INSUFFICIENT_FUEL
  | typeof STAY_BLOCKED_BY_WELLS
  | typeof STAY_ARRIVAL_FUEL
  | typeof STAY_NO_LANDING;

export interface MoveOption {
  destinationId: string;
  /** Origin and destination included. */
  path: string[];
  passesEarth: boolean;
  landsOnEarth: boolean;
  pulledBack: boolean;
}

export interface MovePlan {
  originId: string;
  distance: number;
  /** 0 (stay), 1 (fly there), or 2 (the player picks). */
  options: MoveOption[];
  fuelCost: number;
  reason: StayReason | null;
}

export function stayed(plan: MovePlan): boolean {
  return plan.options.length === 0;
}

export function requiresChoice(plan: MovePlan): boolean {
  return plan.options.length > 1;
}

export function destinations(plan: MovePlan): string[] {
  return plan.options.map((option) => option.destinationId);
}

/** Pellets spent to resolve a move that leaves `origin`. */
export function departureFuelCost(
  origin: { kind: string },
  distance: number,
  { moved }: { moved: boolean },
): number {
  if (!moved || !consumesFuel(origin.kind)) return 0;
  return distance;
}

export function legalMoves(
  originId: string,
  distance: number,
  options: { fuel?: number | null; board?: BoardIndex } = {},
): MovePlan {
  const board = options.board ?? defaultBoard;
  const distanceValue = requireDistance(distance);
  const fuel = options.fuel === undefined || options.fuel === null ? null : requireFuel(options.fuel);
  const origin = boardNode(board, originId);

  if (fuel !== null && consumesFuel(origin) && fuel < distanceValue) {
    return stay(originId, distanceValue, STAY_INSUFFICIENT_FUEL);
  }

  const { raws, blocked } = rawDestinations(board, originId, distanceValue);
  if (raws.length === 0) {
    return stay(originId, distanceValue, blocked ?? STAY_NO_LANDING);
  }

  let plans = raws.map((raw) => toOption(board, raw));
  if (fuel !== null) {
    plans = plans.filter((option) => arrivalAllowed(board, option.destinationId, fuel));
    if (plans.length === 0) {
      return stay(originId, distanceValue, STAY_ARRIVAL_FUEL);
    }
  }

  return {
    originId,
    distance: distanceValue,
    options: plans,
    fuelCost: departureFuelCost(origin, distanceValue, { moved: true }),
    reason: null,
  };
}

/** Shortest directed path, both ends included. */
export function shortestPath(
  originId: string,
  destinationId: string,
  board: BoardIndex = defaultBoard,
): string[] {
  boardNode(board, originId);
  boardNode(board, destinationId);
  if (originId === destinationId) return [originId];

  const previous = new Map<string, string | null>([[originId, null]]);
  const queue: string[] = [originId];
  while (queue.length > 0) {
    const current = queue.shift() as string;
    for (const next of boardNode(board, current).next) {
      if (previous.has(next)) continue;
      previous.set(next, current);
      if (next === destinationId) {
        const path = [next];
        let cursor: string | null = previous.get(path[path.length - 1]) ?? null;
        while (cursor !== null) {
          path.push(cursor);
          cursor = previous.get(cursor) ?? null;
        }
        path.reverse();
        return path;
      }
      queue.push(next);
    }
  }
  throw new Error(`no directed path from ${originId} to ${destinationId}`);
}

/** Earth strictly between the ends, and the path does not land there. */
export function pathPassesEarth(path: string[], startId: string): boolean {
  if (path.length < 3 || path[path.length - 1] === startId) return false;
  return path.slice(1, -1).includes(startId);
}

export function routePassesEarth(
  originId: string,
  destinationId: string,
  board: BoardIndex = defaultBoard,
): boolean {
  return pathPassesEarth(shortestPath(originId, destinationId, board), board.startId);
}

interface RawLanding {
  path: string[];
  pulledBack: boolean;
}

function rawDestinations(
  board: BoardIndex,
  originId: string,
  distance: number,
): { raws: RawLanding[]; blocked: StayReason | null } {
  let lastBranch: string | null = null;
  let remainAtBranch = 0;
  let branchPath: string[] = [];
  let current = originId;
  let remain = distance;
  let path = [originId];
  const seen = new Set<string>();
  const limit = (distance + 2) * (board.nodes.length + 1);

  for (let index = 0; index < limit; index += 1) {
    const stateKey = `${current}|${remain}|${lastBranch ?? ""}`;
    if (seen.has(stateKey)) return { raws: [], blocked: STAY_NO_LANDING };
    seen.add(stateKey);

    const here = boardNode(board, current);
    const dests = here.next;
    if (dests.length === 0) return { raws: [], blocked: STAY_NO_LANDING };

    if (remain <= 0) {
      if (isLandable(here)) {
        return { raws: [{ path, pulledBack: false }], blocked: null };
      }
      if (lastBranch === null) return { raws: [], blocked: STAY_BLOCKED_BY_WELLS };
      current = boardNode(board, lastBranch).next[1];
      remain = remainAtBranch - 1;
      path = [...branchPath, current];
      continue;
    }

    if (remain === 1 && dests.length > 1) {
      const choices = dests
        .filter((destinationId) => isLandable(boardNode(board, destinationId)))
        .map((destinationId) => ({ path: [...path, destinationId], pulledBack: false }));
      if (choices.length === 0) return { raws: [], blocked: STAY_NO_LANDING };
      return { raws: choices, blocked: null };
    }

    if (remain === 1 && boardNode(board, dests[0]).kind === "well_pull" && isLandable(here)) {
      return { raws: [{ path, pulledBack: true }], blocked: null };
    }

    if (dests.length > 1) {
      lastBranch = current;
      remainAtBranch = remain;
      branchPath = path;
    }

    current = dests[0];
    remain -= 1;
    path = [...path, current];
  }

  return { raws: [], blocked: STAY_NO_LANDING };
}

function toOption(board: BoardIndex, raw: RawLanding): MoveOption {
  const destination = raw.path[raw.path.length - 1];
  return {
    destinationId: destination,
    path: raw.path,
    passesEarth: pathPassesEarth(raw.path, board.startId),
    landsOnEarth: destination === board.startId,
    pulledBack: raw.pulledBack,
  };
}

function arrivalAllowed(board: BoardIndex, destinationId: string, fuel: number): boolean {
  const minimum = boardNode(board, destinationId).arrivalMinFuel;
  if (minimum === undefined || minimum === null) return true;
  return fuel >= minimum;
}

function stay(originId: string, distance: number, reason: StayReason): MovePlan {
  return { originId, distance, options: [], fuelCost: 0, reason };
}

function requireDistance(distance: number): number {
  if (!Number.isInteger(distance) || distance < 1) {
    throw new Error(`distance must be a positive integer, got ${distance}`);
  }
  return distance;
}

function requireFuel(fuel: number): number {
  if (!Number.isInteger(fuel) || fuel < 0) {
    throw new Error(`fuel must be a non-negative integer, got ${fuel}`);
  }
  return fuel;
}
