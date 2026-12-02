// Indexed view of `backend/data/board.json` for the client-side rules.
//
// The Python side has `backend/board.py` for the same job. The JSON file is
// still the only copy of the map; this module only adds lookups and the
// derived flags the movement rules ask for.

import { board as canonical, type BoardData, type BoardNode, type BoardRules } from "../board";

export interface BoardIndex {
  data: BoardData;
  rules: BoardRules;
  nodes: BoardNode[];
  byId: Map<string, BoardNode>;
  startId: string;
}

export function indexBoard(data: BoardData = canonical): BoardIndex {
  const byId = new Map(data.nodes.map((node) => [node.id, node]));
  const start = data.nodes.find((node) => node.start);
  if (!start) throw new Error("board.json has no start node");
  return { data, rules: data.rules, nodes: data.nodes, byId, startId: start.id };
}

export const defaultBoard: BoardIndex = indexBoard();

export function node(board: BoardIndex, nodeId: string): BoardNode {
  const found = board.byId.get(nodeId);
  if (!found) throw new Error(`unknown node ${nodeId}`);
  return found;
}

/** Pellets burn only when the ship leaves a planet or moon. */
export function consumesFuel(nodeOrKind: BoardNode | string): boolean {
  const kind = typeof nodeOrKind === "string" ? nodeOrKind : nodeOrKind.kind;
  return kind === "body";
}

/** Gravity wells are flown through, never landed on. */
export function isLandable(nodeOrKind: BoardNode | string): boolean {
  const kind = typeof nodeOrKind === "string" ? nodeOrKind : nodeOrKind.kind;
  return kind !== "well_orbit" && kind !== "well_pull";
}
