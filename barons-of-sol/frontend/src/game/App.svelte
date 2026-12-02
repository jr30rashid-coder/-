<script lang="ts">
  import { onMount } from "svelte";
  import Setup from "./ui/Setup.svelte";
  import Game from "./ui/Game.svelte";
  import { applyDocumentLanguage, ui } from "./ui/lang.svelte";
  import { newGame } from "./engine/turn";
  import { clearSave, loadGame, saveGame } from "./engine/storage";
  import type { GameState } from "./engine/types";

  let game = $state<GameState | null>(null);
  let saved = $state<GameState | null>(null);
  let installEvent = $state<{ prompt: () => Promise<void> } | null>(null);

  onMount(() => {
    applyDocumentLanguage(ui.lang);
    saved = loadGame();
    const installed = () => {
      installEvent = null;
    };
    window.addEventListener("appinstalled", installed);
    return () => window.removeEventListener("appinstalled", installed);
  });

  function start(names: string[]): void {
    const ids = names.map((_, index) => `seat-${index + 1}`);
    const mapping = Object.fromEntries(ids.map((id, index) => [id, names[index]]));
    game = newGame(ids, { names: mapping });
    saved = game;
    saveGame(game);
    vibrate(12);
  }

  function resume(): void {
    if (saved) game = saved;
  }

  function changed(next: GameState): void {
    game = next;
    saved = next;
    saveGame(next);
  }

  function restart(): void {
    clearSave();
    game = null;
    saved = null;
  }

  async function install(): Promise<void> {
    if (!installEvent) return;
    try {
      await installEvent.prompt();
    } catch {
      // The browser can withdraw the prompt; the menu hint stays visible.
    }
    installEvent = null;
  }

  function vibrate(pattern: number | number[]): void {
    try {
      navigator.vibrate?.(pattern);
    } catch {
      // Not supported, or blocked by the browser. Never fatal.
    }
  }
</script>

<svelte:window
  onbeforeinstallprompt={(event) => {
    event.preventDefault?.();
    installEvent = event as unknown as { prompt: () => Promise<void> };
  }}
/>

{#if game}
  <Game {game} onchange={changed} onnewgame={restart} oninstall={install} />
{:else}
  <Setup {saved} onstart={start} onresume={resume} oninstall={installEvent ? install : null} />
{/if}
