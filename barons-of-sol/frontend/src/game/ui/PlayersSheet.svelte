<script lang="ts">
  import type { GameState } from "../engine/types";
  import { playerColor } from "./colors";
  import { nodeName } from "./labels";
  import { n, t } from "./lang.svelte";

  let { game }: { game: GameState } = $props();

  function deedsOf(playerId: string): number {
    return Object.values(game.deeds).filter((deed) => deed.ownerId === playerId).length;
  }
</script>

<ul>
  {#each game.players as player, index (player.id)}
    <li class:turn={index === game.turnIndex} class:out={player.eliminated}>
      <span class="avatar" style="background: {playerColor(index)}">
        {player.name.slice(0, 1)}
      </span>
      <div class="who">
        <span class="name">{player.name}</span>
        <span class="where">
          {#if player.eliminated}
            {t("players.out")}
          {:else}
            {t("players.here", { name: nodeName(player.nodeId) })}
          {/if}
        </span>
      </div>
      <div class="stats">
        <span class="num credits">{n(player.credits)}</span>
        <span class="num small">{n(player.fuel)} ⛽ · {n(player.unplacedStations)} ⌂</span>
        <span class="num small">{t("players.deeds", { n: n(deedsOf(player.id)) })}</span>
      </div>
      {#if index === game.turnIndex}
        <span class="badge">{t("players.turn")}</span>
      {/if}
    </li>
  {/each}
</ul>

<style>
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  li {
    position: relative;
    display: flex;
    align-items: center;
    gap: 11px;
    padding: 11px 12px;
    border-radius: 14px;
    border: 1px solid var(--line);
    background: rgba(255, 255, 255, 0.03);
  }

  li.turn {
    border-color: rgba(255, 176, 46, 0.5);
    background: rgba(255, 176, 46, 0.09);
  }

  li.out {
    opacity: 0.5;
  }

  .avatar {
    width: 38px;
    height: 38px;
    flex: 0 0 auto;
    border-radius: 50%;
    display: grid;
    place-items: center;
    font-weight: 800;
    color: #11141d;
    font-size: 1rem;
  }

  .who {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .name {
    font-weight: 650;
    font-size: 0.95rem;
  }

  .where {
    font-size: 0.72rem;
    color: var(--muted);
  }

  .stats {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 1px;
    font-size: 0.7rem;
    color: var(--muted);
  }

  .credits {
    font-size: 0.95rem;
    font-weight: 700;
    color: var(--text);
  }

  .badge {
    position: absolute;
    top: -7px;
    inset-inline-end: 12px;
    font-size: 0.6rem;
    background: var(--accent);
    color: var(--accent-ink);
    border-radius: 999px;
    padding: 2px 7px;
    font-weight: 750;
  }
</style>
