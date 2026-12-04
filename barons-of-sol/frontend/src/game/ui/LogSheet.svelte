<script lang="ts">
  import type { GameState } from "../engine/types";
  import { playerColor } from "./colors";
  import { describeEvent } from "./labels";
  import { t } from "./lang.svelte";

  let { game }: { game: GameState } = $props();

  const entries = $derived(
    game.log
      .map((event, index) => ({ event, index }))
      .slice(-60)
      .reverse(),
  );

  function colorFor(playerId: string): string {
    const index = game.players.findIndex((player) => player.id === playerId);
    return index === -1 ? "var(--muted-2)" : playerColor(index);
  }
</script>

{#if entries.length === 0}
  <p class="empty">{t("log.empty")}</p>
{:else}
  <ol>
    {#each entries as entry (entry.index)}
      <li class:major={entry.event.kind === "game_over"}>
        <span class="dot" style="background: {colorFor(entry.event.playerId)}"></span>
        <span class="text">{describeEvent(entry.event, game)}</span>
      </li>
    {/each}
  </ol>
{/if}

<style>
  ol {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 7px;
  }

  li {
    display: flex;
    gap: 9px;
    align-items: flex-start;
    padding: 8px 10px;
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.028);
    border: 1px solid rgba(255, 255, 255, 0.05);
  }

  li.major {
    border-color: rgba(255, 176, 46, 0.45);
    background: rgba(255, 176, 46, 0.1);
  }

  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    margin-top: 5px;
    flex: 0 0 auto;
  }

  .text {
    font-size: 0.82rem;
    line-height: 1.5;
    color: #dbe4f7;
  }

  .empty {
    color: var(--muted-2);
    font-size: 0.85rem;
    text-align: center;
    padding: 16px 0;
  }
</style>
