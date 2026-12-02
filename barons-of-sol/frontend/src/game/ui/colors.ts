// Palettes. Player colours are positional so a seat keeps its colour all
// game; group colours come from the board file's own colour names.

export const PLAYER_COLORS = [
  "#ffb02e",
  "#5ac8fa",
  "#4ad991",
  "#c084fc",
  "#ff8f6b",
  "#f472b6",
] as const;

export function playerColor(index: number): string {
  return PLAYER_COLORS[index % PLAYER_COLORS.length];
}

const GROUP_COLORS: Record<string, string> = {
  green: "#3fbf7f",
  gold: "#e0b53c",
  purple: "#9b7bf0",
  red: "#e0574f",
  orange: "#f08a3c",
  yellow: "#e8d44d",
  turquoise: "#35c9c2",
  blue: "#4b8cf5",
  pink: "#ec7ab0",
  grey: "#9aa4b2",
  white: "#e8ecf4",
};

export function groupColor(colorName: string): string {
  return GROUP_COLORS[colorName] ?? "#9aa4b2";
}
