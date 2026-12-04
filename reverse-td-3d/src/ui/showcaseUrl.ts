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
