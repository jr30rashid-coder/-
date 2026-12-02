// Text built from game state: node names, player names, and one line per
// logged event. Everything goes through `t`, so both languages stay in
// step with the log's vocabulary.

import { defaultBoard } from "../engine/boardIndex";
import type { BoardNode, NodeKind } from "../board";
import type { GameEvent, GameState } from "../engine/types";
import { n, t } from "./lang.svelte";

export function nodeById(nodeId: string): BoardNode | undefined {
  return defaultBoard.byId.get(nodeId);
}

export function nodeName(nodeId: string): string {
  return nodeById(nodeId)?.name ?? nodeId;
}

export function playerName(state: GameState, playerId: string | undefined): string {
  if (!playerId) return t("space.empty");
  return state.players.find((player) => player.id === playerId)?.name ?? playerId;
}

export function kindLabel(kind: NodeKind): string {
  return t(`kind.${kind}`);
}

export function describeEvent(event: GameEvent, state: GameState): string {
  const name = playerName(state, event.playerId);
  const node = event.nodeId ? nodeName(event.nodeId) : "";
  const other = event.otherId ? playerName(state, event.otherId) : "";
  const amount = event.amount === undefined ? "" : String(event.amount);
  const params: Record<string, string> = { name, node, other, amount };

  switch (event.kind) {
    case "game_started":
      return t("ev.game_started", params);
    case "moved":
      return t("ev.moved", params);
    case "stayed":
      return t("ev.stayed", params);
    case "passed_earth":
      return t("ev.passed_earth", params);
    case "landed_earth":
      return t("ev.landed_earth", params);
    case "station_bonus":
      return t("ev.station_bonus", params);
    case "station_unavailable":
      return t("ev.station_unavailable", params);
    case "buy_offer":
      return t("ev.buy_offer", params);
    case "bought":
      return t("ev.bought", params);
    case "declined_buy":
      return t("ev.declined_buy", params);
    case "rent_paid":
      return t("ev.rent_paid", params);
    case "debt":
      return t("ev.debt", params);
    case "debt_paid":
      return t("ev.debt_paid", params);
    case "takeover_offer":
      return t("ev.takeover_offer", params);
    case "takeover":
      return t("ev.takeover", params);
    case "declined_takeover":
      return t("ev.declined_takeover", params);
    case "refueled":
      return t("ev.refueled", params);
    case "bought_stations":
      return t("ev.bought_stations", params);
    case "placed_station":
      return t("ev.placed_station", params);
    case "sold_tokens":
      return t("ev.sold_tokens", params);
    case "sold_deed":
      return t("ev.sold_deed", params);
    case "bankrupt":
      return t("ev.bankrupt", params);
    case "eliminated":
      return t("ev.eliminated", params);
    case "solar_flare":
      return t("ev.solar_flare", params);
    case "solar_flare_acknowledged":
      return t("ev.solar_flare_acknowledged", params);
    case "turn_ended":
      return t("ev.turn_ended", params);
    case "game_over":
      return t("ev.game_over", params);
    default:
      return `${event.kind}${node ? ` · ${node}` : ""}${
        event.amount === undefined ? "" : ` · ${n(event.amount)}`
      }`;
  }
}

export function credits(value: number): string {
  return n(value);
}
