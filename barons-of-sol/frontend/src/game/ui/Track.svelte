<script lang="ts">
  import { defaultBoard } from "../engine/boardIndex";
  import type { GameState } from "../engine/types";
  import NodeGlyph from "./NodeGlyph.svelte";
  import { playerColor, groupColor } from "./colors";
  import { nodeName } from "./labels";
  import { n, t } from "./lang.svelte";

  let {
    game,
    onpick,
  }: { game: GameState; onpick: (nodeId: string) => void } = $props();

  let strip = $state<HTMLDivElement | null>(null);

  const current = $derived(game.players[game.turnIndex]);

  const ahead = $derived.by(() => {
    const ids: string[] = [current.nodeId];
    let cursor = current.nodeId;
    for (let step = 0; step < 6; step += 1) {
      const here = defaultBoard.byId.get(cursor);
      const nextId = here?.next[0];
      if (!nextId) break;
      ids.push(nextId);
      cursor = nextId;
    }
    return ids;
  });

  const here = $derived(defaultBoard.byId.get(current.nodeId));

  $effect(() => {
    // Keep the ship's space in view when the turn moves.
    void current.nodeId;
    const element = strip?.querySelector<HTMLElement>("[data-current='true']");
    if (element && typeof element.scrollIntoView === "function") {
      element.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
    }
  });

  function ownerAt(nodeId: string): string | null {
    return game.deeds[nodeId]?.ownerId ?? null;
  }

  function ownerName(nodeId: string): string {
    const ownerId = ownerAt(nodeId);
    if (!ownerId) return "";
    return game.players.find((player) => player.id === ownerId)?.name ?? "";
  }

  function shipsAt(nodeId: string) {
    return game.players
      .map((player, index) => ({ player, index }))
      .filter((entry) => !entry.player.eliminated && entry.player.nodeId === nodeId);
  }
</script>

<div class="track" bind:this={strip} aria-label={t("hud.turn", { n: game.turnIndex + 1 })}>
  {#each ahead as nodeId, index (nodeId)}
    {@const node = defaultBoard.byId.get(nodeId)}
    {@const ownerId = ownerAt(nodeId)}
    {@const colorName = node?.deed ? defaultBoard.data.groups[node.deed.group].color : ""}
    <button
      type="button"
      class="stop"
      class:now={index === 0}
      class:branch={(node?.next.length ?? 0) > 1}
      data-current={index === 0 ? "true" : "false"}
      aria-label={`${nodeName(nodeId)} · ${t(`kind.${node?.kind ?? "space"}`)}`}
      onclick={() => onpick(nodeId)}
    >
      <span class="glyph" style="--tone: {colorName ? groupColor(colorName) : 'var(--muted)'}">
        <NodeGlyph kind={node?.kind ?? "space"} size={18} />
      </span>
      <span class="label">{nodeName(nodeId)}</span>
      {#if node?.deed}
        <span class="price num">{n(node.deed.price)}</span>
      {/if}
      {#if ownerId}
        <span class="owner" style="background: {groupColor(colorName)}" aria-hidden="true"></span>
      {/if}
      {#if (node?.next.length ?? 0) > 1}
        <span class="fork" aria-hidden="true">⋔</span>
      {/if}
      <span class="ships">
        {#each shipsAt(nodeId) as entry (entry.player.id)}
          <span
            class="ship"
            class:me={entry.player.id === current.id}
            style="background: {playerColor(entry.index)}"
            title={entry.player.name}
          >{entry.player.name.slice(0, 1)}</span>
        {/each}
      </span>
      {#if index === 0}
        <span class="badge">{t("space.here")}</span>
      {/if}
    </button>
  {/each}
  <div class="fade" aria-hidden="true"></div>
</div>

{#if (here?.next.length ?? 0) > 1}
  <p class="hint">
    ⋔ {nodeName(here?.next[1] ?? "")}
  </p>
{/if}

<style>
  .track {
    display: flex;
    gap: 8px;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scroll-snap-type: x proximity;
    padding: 6px 14px 8px;
    padding-inline: max(14px, var(--safe-left)) max(14px, var(--safe-right));
    scrollbar-width: none;
    -webkit-overflow-scrolling: touch;
  }

  .track::-webkit-scrollbar {
    display: none;
  }

  .stop {
    position: relative;
    flex: 0 0 auto;
    width: 84px;
    min-height: 92px;
    scroll-snap-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    padding: 8px 6px 10px;
    border-radius: 14px;
    border: 1px solid var(--line);
    background: rgba(255, 255, 255, 0.035);
    color: var(--text);
    text-align: center;
  }

  .stop.now {
    border-color: var(--accent);
    background: linear-gradient(180deg, rgba(255, 176, 46, 0.2), rgba(255, 176, 46, 0.05));
    box-shadow: 0 0 0 1px rgba(255, 176, 46, 0.35), 0 8px 20px rgba(255, 176, 46, 0.14);
  }

  .glyph {
    width: 30px;
    height: 30px;
    border-radius: 10px;
    display: grid;
    place-items: center;
    color: var(--tone);
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid var(--line);
  }

  .now .glyph {
    background: rgba(255, 176, 46, 0.18);
    border-color: rgba(255, 176, 46, 0.4);
  }

  .label {
    font-size: 0.68rem;
    line-height: 1.15;
    font-weight: 600;
    color: #dbe5fb;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    min-height: 2.3em;
  }

  .price {
    font-size: 0.64rem;
    color: var(--muted-2);
  }

  .owner {
    position: absolute;
    inset-inline: 8px;
    top: 4px;
    height: 3px;
    border-radius: 999px;
    opacity: 0.9;
  }

  .fork {
    position: absolute;
    top: 5px;
    inset-inline-end: 6px;
    font-size: 0.7rem;
    color: var(--cyan);
  }

  .ships {
    display: flex;
    gap: 2px;
    min-height: 15px;
  }

  .ship {
    width: 15px;
    height: 15px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    font-size: 0.58rem;
    font-weight: 800;
    color: #10131d;
    border: 1px solid rgba(0, 0, 0, 0.35);
  }

  .ship.me {
    outline: 2px solid rgba(255, 255, 255, 0.75);
    outline-offset: 1px;
  }

  .badge {
    position: absolute;
    bottom: -1px;
    font-size: 0.55rem;
    letter-spacing: 0.02em;
    color: #2a1a00;
    background: var(--accent);
    border-radius: 999px;
    padding: 1px 6px;
    font-weight: 700;
  }

  .fade {
    flex: 0 0 6px;
  }

  .hint {
    padding: 0 16px 6px;
    font-size: 0.72rem;
    color: var(--cyan);
    padding-inline: max(16px, var(--safe-left)) max(16px, var(--safe-right));
  }
</style>
