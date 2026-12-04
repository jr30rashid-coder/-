// Dice. The engine never rolls by itself; the phone passes the result in.

import type { Dice } from "./types";

export type Rng = () => number;

/** Two d6. A d6 is 1..6 inclusive, so floor(rng * 6) + 1. */
export function rollDie(rng: Rng = Math.random): number {
  return Math.floor(rng() * 6) + 1;
}

export function rollDice(rng: Rng = Math.random): Dice {
  return [rollDie(rng), rollDie(rng)];
}
