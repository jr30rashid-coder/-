#!/usr/bin/env python3
"""Write a reference trace from the Python engine for the TypeScript port.

The browser runs its own copy of the rules. This script plays seeded games
on the Python engine and dumps every state it passes through, so
`frontend/tests/differential.test.ts` can replay the identical action
sequence on the port and compare field by field.

    PYTHONPATH=backend python3 scripts/differential_playout.py /tmp/trace.json

The policy below is deliberately simple and deterministic; it is not a
strategy. Doubles are redrawn because the Solar Flare deck does not exist
in either engine (`solar_flare` is a documented stopping point).
"""

from __future__ import annotations

import json
import sys
from dataclasses import asdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

import turn  # noqa: E402
from turn import (  # noqa: E402
    TurnError,
    buy_deed,
    choose_destination,
    current_player,
    declare_bankruptcy,
    decline_buy,
    decline_takeover,
    end_turn,
    new_game,
    refuel,
    resolve_stranded,
    roll,
    sell_deed,
    sell_tokens,
)

STEP_BUDGET = 400
MIN_FUEL = 2


def mulberry32(seed: int):
    state = seed & 0xFFFFFFFF

    def nxt() -> float:
        nonlocal state
        state = (state + 0x6D2B79F5) & 0xFFFFFFFF
        t = state
        t = ((t ^ (t >> 15)) * (t | 1)) & 0xFFFFFFFF
        t ^= (t + ((t ^ (t >> 7)) * (t | 61))) & 0xFFFFFFFF
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296

    return nxt


def dice(rng) -> tuple:
    while True:
        a = int(rng() * 6) + 1
        b = int(rng() * 6) + 1
        if a != b:
            return (a, b)


PENDING_KEYS = {
    "node_id": "nodeId",
    "owner_id": "ownerId",
    "debtor_id": "debtorId",
    "creditor_id": "creditorId",
    "player_id": "playerId",
}


def serialize_pending(pending):
    if pending is None:
        return None
    data = asdict(pending)
    return {PENDING_KEYS.get(key, key): value for key, value in data.items()}


def serialize(state) -> dict:
    pending = state.pending
    return {
        "turnIndex": state.turn_index,
        "phase": state.phase,
        "stationSupply": state.station_supply,
        "lastRoll": list(state.last_roll) if state.last_roll else None,
        "pending": serialize_pending(pending),
        "players": [
            {
                "id": p.id,
                "name": p.name,
                "nodeId": p.node_id,
                "credits": p.credits,
                "fuel": p.fuel,
                "unplacedStations": p.unplaced_stations,
                "eliminated": p.eliminated,
            }
            for p in state.players
        ],
        "deeds": {node_id: [d.owner_id, d.has_station] for node_id, d in sorted(state.deeds.items())},
        "log": [
            {
                "kind": e.kind,
                "playerId": e.player_id,
                "nodeId": e.node_id,
                "amount": e.amount,
                "otherId": e.other_id,
                "dice": list(e.dice) if e.dice else None,
                "detail": e.detail,
            }
            for e in state.log
        ],
    }


def play(seed: int) -> dict:
    rng = mulberry32(seed)
    state = new_game(("ada", "bea", "cy"))
    steps = []

    for _ in range(STEP_BUDGET):
        steps.append({"action": None, "state": serialize(state)})
        if state.phase == turn.GAME_OVER:
            break
        player = current_player(state)
        try:
            if state.phase == turn.PRE_ROLL:
                try:
                    state = roll(state, dice(rng))
                except TurnError as exc:
                    if "refuel before rolling" not in str(exc):
                        raise
                    need = max(1, MIN_FUEL - player.fuel)
                    state = refuel(state, need)
                continue
            if state.phase == turn.CHOOSE_MOVE:
                state = choose_destination(state, state.pending.destinations[0])
            elif state.phase == turn.BUY:
                state = buy_deed(state) if player.credits >= state.pending.price else decline_buy(state)
            elif state.phase == turn.TAKEOVER:
                state = decline_takeover(state)
            elif state.phase == turn.DEBT:
                if player.unplaced_stations > 0:
                    state = sell_tokens(state, 1)
                else:
                    owned = sorted(n for n, d in state.deeds.items() if d.owner_id == player.id)
                    state = sell_deed(state, owned[0]) if owned else declare_bankruptcy(state)
            elif state.phase == turn.STRANDED:
                state = resolve_stranded(state)
            elif state.phase == turn.POST_ROLL:
                state = end_turn(state)
            else:
                raise SystemExit(f"unexpected phase {state.phase}")
        except TurnError as exc:
            raise SystemExit(f"seed {seed}: {state.phase}: {exc}") from exc

    return {"seed": seed, "steps": steps}


def main() -> None:
    out = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/trace.json")
    seeds = int(sys.argv[2]) if len(sys.argv) > 2 else 25
    traces = [play(seed) for seed in range(1, seeds + 1)]
    out.write_text(json.dumps(traces, indent=0))
    states = sum(len(trace["steps"]) for trace in traces)
    print(f"{len(traces)} games, {states} states -> {out}")


if __name__ == "__main__":
    main()
