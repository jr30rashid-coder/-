// Local save. A phone game has to survive a lock screen, a call, or a
// browser restart, so every resolved action is written to localStorage.
//
// The save is the plain JSON the engine already speaks — no Python, no
// server, no account. Nothing leaves the device.

import type { GameState } from "./types";

const KEY = "barons-of-sol/save/v1";
const VERSION = 1;

export interface SaveFile {
  version: number;
  savedAt: string;
  state: GameState;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function defaultStorage(): StorageLike | null {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage;
  } catch {
    return null;
  }
}

export function saveGame(state: GameState, storage: StorageLike | null = defaultStorage()): boolean {
  if (storage === null) return false;
  try {
    const file: SaveFile = { version: VERSION, savedAt: new Date().toISOString(), state };
    storage.setItem(KEY, JSON.stringify(file));
    return true;
  } catch {
    // Private mode, quota, or a locked-down webview: play on without a save.
    return false;
  }
}

export function loadGame(storage: StorageLike | null = defaultStorage()): GameState | null {
  if (storage === null) return null;
  try {
    const raw = storage.getItem(KEY);
    if (raw === null) return null;
    const parsed = JSON.parse(raw) as SaveFile;
    if (!isSaveFile(parsed)) return null;
    return parsed.state;
  } catch {
    return null;
  }
}

export function clearSave(storage: StorageLike | null = defaultStorage()): void {
  if (storage === null) return;
  try {
    storage.removeItem(KEY);
  } catch {
    // Nothing to do.
  }
}

function isSaveFile(value: unknown): value is SaveFile {
  if (typeof value !== "object" || value === null) return false;
  const file = value as Partial<SaveFile>;
  if (file.version !== VERSION) return false;
  const state = file.state as Partial<GameState> | undefined;
  if (typeof state !== "object" || state === null) return false;
  if (!Array.isArray(state.players) || state.players.length < 2) return false;
  if (typeof state.phase !== "string") return false;
  if (typeof state.deeds !== "object" || state.deeds === null) return false;
  if (typeof state.turnIndex !== "number") return false;
  if (!Number.isInteger(state.turnIndex) || state.turnIndex < 0) return false;
  if (state.turnIndex >= state.players.length) return false;
  return true;
}

export const SAVE_VERSION = VERSION;
