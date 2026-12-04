// Optional cross-check against the Python engine.
//
// `scripts/differential_playout.py` plays seeded games on `backend/turn.py`
// and writes every state it passed through. This test replays the same
// policy on the TypeScript port and compares state for state. Run it with:
//
//   PYTHONPATH=backend python3 scripts/differential_playout.py /tmp/trace.json
//   DIFFERENTIAL_TRACE=/tmp/trace.json npx vitest run tests/differential.test.ts
//
// It is skipped when the trace is absent so the normal suite needs no Python.

import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { defaultBoard } from "../src/game/engine/boardIndex";
import {
  applyAction,
  chooseDestination,
  currentPlayer,
  declineBuy,
  declineTakeover,
  endTurn,
  newGame,
  buyDeed,
  refuel,
  resolveStranded,
  roll,
  sellDeed,
  sellTokens,
  declareBankruptcy,
} from "../src/game/engine/turn";
import type { GameAction } from "../src/game/engine/turn";
import type { GameState, Pending, TurnError } from "../src/game/engine/types";

const TRACE = process.env.DIFFERENTIAL_TRACE ?? "";
const available = TRACE.length > 0 && fs.existsSync(TRACE);

interface TraceStep {
  state: Record<string, unknown>;
}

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

function dice(rng: () => number): [number, number] {
  for (;;) {
    const a = Math.floor(rng() * 6) + 1;
    const b = Math.floor(rng() * 6) + 1;
    if (a !== b) return [a, b];
  }
}

function serializePending(pending: Pending | null): Record<string, unknown> | null {
  if (!pending) return null;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(pending)) out[key] = value;
  return out;
}

function serialize(state: GameState): Record<string, unknown> {
  return {
    turnIndex: state.turnIndex,
    phase: state.phase,
    stationSupply: state.stationSupply,
    lastRoll: state.lastRoll ? [...state.lastRoll] : null,
    pending: serializePending(state.pending),
    players: state.players.map((player) => ({
      id: player.id,
      name: player.name,
      nodeId: player.nodeId,
      credits: player.credits,
      fuel: player.fuel,
      unplacedStations: player.unplacedStations,
      eliminated: player.eliminated,
    })),
    deeds: Object.fromEntries(
      Object.entries(state.deeds)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([nodeId, deed]) => [nodeId, [deed.ownerId, deed.hasStation]]),
    ),
    log: state.log.map((event) => ({
      kind: event.kind,
      playerId: event.playerId,
      nodeId: event.nodeId ?? null,
      amount: event.amount ?? null,
      otherId: event.otherId ?? null,
      dice: event.dice ? [...event.dice] : null,
      detail: event.detail ?? null,
    })),
  };
}

describe.skipIf(!available)("port matches the Python engine", () => {
  it("replays every seeded game state for state", () => {
    const traces = JSON.parse(fs.readFileSync(TRACE, "utf8")) as {
      seed: number;
      steps: TraceStep[];
    }[];

    for (const trace of traces) {
      const rng = mulberry32(trace.seed);
      let state = newGame(["ada", "bea", "cy"], { board: defaultBoard });
      expect(serialize(state)).toEqual(trace.steps[0].state);

      for (let index = 0; index < trace.steps.length; index += 1) {
        const expected = trace.steps[index].state;
        expect(serialize(state), `seed ${trace.seed} step ${index}`).toEqual(expected);
        if (state.phase === "game_over") break;

        const player = currentPlayer(state);
        let action: GameAction | null = null;
        switch (state.phase) {
          case "pre_roll":
            try {
              state = roll(state, dice(rng), defaultBoard);
            } catch (error) {
              const message = (error as TurnError).message ?? "";
              if (!message.includes("refuel before rolling")) throw error;
              state = refuel(state, Math.max(1, 2 - player.fuel), defaultBoard);
            }
            continue;
          case "choose_move":
            state = chooseDestination(
              state,
              (state.pending as { destinations: string[] }).destinations[0],
              defaultBoard,
            );
            break;
          case "buy":
            state =
              player.credits >= (state.pending as { price: number }).price
                ? buyDeed(state, defaultBoard)
                : declineBuy(state);
            break;
          case "takeover":
            state = declineTakeover(state, defaultBoard);
            break;
          case "debt": {
            if (player.unplacedStations > 0) {
              state = sellTokens(state, 1, defaultBoard);
            } else {
              const owned = Object.entries(state.deeds)
                .filter(([, deed]) => deed.ownerId === player.id)
                .map(([nodeId]) => nodeId)
                .sort();
              state = owned.length
                ? sellDeed(state, owned[0], defaultBoard)
                : declareBankruptcy(state, defaultBoard);
            }
            break;
          }
          case "stranded":
            state = resolveStranded(state, defaultBoard);
            break;
          case "post_roll":
            state = endTurn(state);
            break;
          default:
            action = null;
            break;
        }
        void action;
      }
    }
  });
});
