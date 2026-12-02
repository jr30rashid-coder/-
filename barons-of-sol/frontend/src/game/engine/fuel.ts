// What a Fusion pellet costs at the space a ship is on.
// A port of `backend/fuel.py`; the pricing rules live there first.

import type { BoardNode } from "../board";
import { type BoardIndex, defaultBoard, node as boardNode } from "./boardIndex";
import type { DeedState } from "./types";

export class FuelError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FuelError";
  }
}

/** Price of one pellet. `payeeId` null means The Syndicate. */
export interface FuelSale {
  price: number;
  payeeId: string | null;
}

/** The pellet on offer at `nodeId`, or null when this space sells none. */
export function forSale(
  deeds: Record<string, DeedState>,
  nodeId: string,
  buyerId: string,
  board: BoardIndex = defaultBoard,
): FuelSale | null {
  const here = boardNode(board, nodeId);
  if (here.start) {
    return { price: board.rules.earthFuelPrice, payeeId: null };
  }
  if (here.deed === undefined || (here.kind !== "dock" && here.kind !== "body")) {
    return null;
  }
  const held = deeds[nodeId];
  if (!held) return null;
  if (here.kind === "body" && !held.hasStation) return null;
  if (here.deed.fuel.length === 0) return null;
  if (held.ownerId === buyerId) return { price: 0, payeeId: buyerId };
  if (held.ownerId === null) return { price: here.deed.fuel[0], payeeId: null };
  return { price: tierPrice(here, deeds, board, held.ownerId), payeeId: held.ownerId };
}

/** Whether `fuel` can be brought up to `target` by one purchase here. */
export function canReach(
  sale: FuelSale | null,
  options: { credits: number; fuel: number; target: number; maxFuel: number },
): boolean {
  if (options.fuel >= options.target) return true;
  if (sale === null || options.target > options.maxFuel) return false;
  const need = options.target - options.fuel;
  return options.credits >= sale.price * need;
}

/** Low tank on someone else's planet or moon with no fuel station. */
export function takeoverEligible(
  deeds: Record<string, DeedState>,
  nodeId: string,
  visitorId: string,
  fuel: number,
  board: BoardIndex = defaultBoard,
): boolean {
  const here = boardNode(board, nodeId);
  if (here.kind !== "body" || here.deed === undefined) return false;
  const held = deeds[nodeId];
  if (!held || held.ownerId === null || held.ownerId === visitorId || held.hasStation) {
    return false;
  }
  return fuel <= board.rules.lowFuelThreshold;
}

/** How many deeds in `group` `ownerId` holds. */
export function ownersInGroup(
  deeds: Record<string, DeedState>,
  board: BoardIndex,
  ownerId: string,
  group: string,
): number {
  let count = 0;
  for (const [nodeId, held] of Object.entries(deeds)) {
    if (held.ownerId !== ownerId) continue;
    const here = board.byId.get(nodeId);
    if (here?.deed !== undefined && here.deed.group === group) count += 1;
  }
  return count;
}

function tierPrice(
  here: BoardNode,
  deeds: Record<string, DeedState>,
  board: BoardIndex,
  ownerId: string,
): number {
  const table = here.deed?.fuel ?? [];
  const count = ownersInGroup(deeds, board, ownerId, here.deed?.group ?? "");
  if (count < 1 || count > table.length) {
    throw new FuelError(`fuel table does not cover ${count} deeds in ${here.deed?.group}`);
  }
  return table[count - 1];
}
