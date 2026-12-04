import type { GameModeId } from "../config/balance";
import {
  ANIM_SELECTIONS,
  DAMAGE_SELECTIONS,
  FOCUS_PRESETS,
  isAnimSelection,
  isDamageSelection,
  isFocusPreset,
  type AnimSelection,
  type DamageSelection,
  type FocusPreset
} from "../entities/poseMath";

export interface ShowcaseQueryState {
  focus: FocusPreset;
  anim: AnimSelection;
  damage: DamageSelection;
}

export interface Stage3QueryState {
  mode: GameModeId;
  focus: FocusPreset;
  bot: boolean;
  skipIntro: boolean;
}

export const GAME_MODE_SEQUENCE: readonly GameModeId[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, "endless"];

export function parseGameModeParam(value: string | null): GameModeId {
  if (value === "endless") return "endless";
  if (value !== null) {
    const parsed = Number.parseInt(value, 10);
    if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 10) {
      return parsed as GameModeId;
    }
  }
  return 1;
}

export function parseStage3Query(search: string): Stage3QueryState {
  const params = new URLSearchParams(search);
  const focusParam = params.get("focus");
  const botParam = params.get("bot");
  const skipParam = params.get("skipIntro");
  return {
    mode: parseGameModeParam(params.get("mode")),
    focus: isFocusPreset(focusParam) ? focusParam : "overview",
    bot: botParam === "0" || botParam === "false" ? false : true,
    skipIntro: skipParam === "1" || skipParam === "true"
  };
}

export function buildStage3Search(
  currentSearch: string,
  next: { mode: GameModeId; focus: FocusPreset; bot: boolean }
): string {
  const params = new URLSearchParams(currentSearch);
  if (next.mode === 1) {
    params.delete("mode");
  } else {
    params.set("mode", String(next.mode));
  }
  if (next.focus === "overview") {
    params.delete("focus");
  } else {
    params.set("focus", next.focus);
  }
  if (next.bot) {
    params.delete("bot");
  } else {
    params.set("bot", "0");
  }
  const serialized = params.toString();
  return serialized.length > 0 ? `?${serialized}` : "";
}

export function cycleGameMode(current: GameModeId, delta: 1 | -1): GameModeId {
  const index = GAME_MODE_SEQUENCE.indexOf(current);
  const safeIndex = index >= 0 ? index : 0;
  const nextIndex = (safeIndex + delta + GAME_MODE_SEQUENCE.length) % GAME_MODE_SEQUENCE.length;
  return GAME_MODE_SEQUENCE[nextIndex] ?? 1;
}

export function parseShowcaseQuery(search: string): ShowcaseQueryState {
  const params = new URLSearchParams(search);
  const focusParam = params.get("focus");
  const animParam = params.get("anim");
  const damageParam = params.get("damage");
  return {
    focus: isFocusPreset(focusParam) ? focusParam : "overview",
    anim: isAnimSelection(animParam) ? animParam : "march",
    damage: isDamageSelection(damageParam) ? damageParam : "intact"
  };
}

export function buildShowcaseSearch(currentSearch: string, next: ShowcaseQueryState): string {
  const params = new URLSearchParams(currentSearch);
  if (next.focus === "overview") {
    params.delete("focus");
  } else {
    params.set("focus", next.focus);
  }
  if (next.anim === "march") {
    params.delete("anim");
  } else {
    params.set("anim", next.anim);
  }
  if (next.damage === "intact") {
    params.delete("damage");
  } else {
    params.set("damage", next.damage);
  }
  const serialized = params.toString();
  return serialized.length > 0 ? `?${serialized}` : "";
}

export function stepOption<T extends string>(options: readonly T[], current: T, delta: 1 | -1): T {
  const index = options.indexOf(current);
  const safeIndex = index >= 0 ? index : 0;
  const nextIndex = (safeIndex + delta + options.length) % options.length;
  return options[nextIndex] ?? current;
}

export function cycleFocusPreset(current: FocusPreset, delta: 1 | -1): FocusPreset {
  return stepOption(FOCUS_PRESETS, current, delta);
}

export function cycleAnimSelection(current: AnimSelection): AnimSelection {
  return stepOption(ANIM_SELECTIONS, current, 1);
}

export function cycleDamageSelection(current: DamageSelection): DamageSelection {
  return stepOption(DAMAGE_SELECTIONS, current, 1);
}
