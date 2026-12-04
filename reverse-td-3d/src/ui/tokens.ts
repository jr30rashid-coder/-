export const tokens = {
  colors: {
    ink: "#0b1014",
    panel: "rgba(12, 19, 23, 0.72)",
    panelBorder: "rgba(222, 238, 220, 0.16)",
    text: "#edf4ed",
    muted: "#a7b7ae",
    accent: "#d8ff72",
    accentWarm: "#ffc875",
    danger: "#ff7b72"
  },
  spacing: [0, 4, 8, 12, 16, 24, 32, 48] as const,
  motion: { fast: 120, normal: 240, slow: 400 },
  radius: { small: 10, medium: 16, pill: 999 },
  font: {
    family: '"Cairo", system-ui, sans-serif',
    body: 14,
    title: 32
  }
} as const;

export function applyTokens(root: HTMLElement = document.documentElement): void {
  root.style.setProperty("--color-ink", tokens.colors.ink);
  root.style.setProperty("--color-panel", tokens.colors.panel);
  root.style.setProperty("--color-border", tokens.colors.panelBorder);
  root.style.setProperty("--color-text", tokens.colors.text);
  root.style.setProperty("--color-muted", tokens.colors.muted);
  root.style.setProperty("--color-accent", tokens.colors.accent);
  root.style.setProperty("--color-warm", tokens.colors.accentWarm);
  root.style.setProperty("--motion-fast", `${tokens.motion.fast}ms`);
  root.style.setProperty("--motion-normal", `${tokens.motion.normal}ms`);
  root.style.setProperty("--motion-slow", `${tokens.motion.slow}ms`);
  root.style.setProperty("--font-family", tokens.font.family);
}
