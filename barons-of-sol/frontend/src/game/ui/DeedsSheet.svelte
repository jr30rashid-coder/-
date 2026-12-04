<script lang="ts">
  import { defaultBoard } from "../engine/boardIndex";
  import { buybackPrice, currentPlayer } from "../engine/turn";
  import type { GameAction } from "../engine/turn";
  import type { GameState } from "../engine/types";
  import { groupColor } from "./colors";
  import { nodeName, playerName } from "./labels";
  import { n, t } from "./lang.svelte";

  let {
    game,
    onaction,
  }: { game: GameState; onaction: (action: GameAction) => void } = $props();

  const me = $derived(currentPlayer(game));
  const groups = $derived(
    Object.entries(defaultBoard.data.groups).map(([id, group]) => ({
      id,
      group,
      nodes: defaultBoard.nodes.filter((node) => node.deed?.group === id),
    })),
  );

  const canSellDeeds = $derived(
    game.phase === "pre_roll" ||
      game.phase === "post_roll" ||
      (game.phase === "debt" && me.unplacedStations === 0),
  );

  const owned = $derived(
    Object.entries(game.deeds).filter(([, deed]) => deed.ownerId !== null).length,
  );

  function sellPrice(nodeId: string): number {
    try {
      return buybackPrice(game, nodeId, defaultBoard);
    } catch {
      return 0;
    }
  }

  function tierRent(nodeId: string, group: string): number {
    const node = defaultBoard.byId.get(nodeId);
    if (!node?.deed) return 0;
    const ownerId = game.deeds[nodeId]?.ownerId;
    if (!ownerId) return node.deed.rent[0] ?? 0;
    const count = Object.entries(game.deeds).filter(([id, deed]) => {
      if (deed.ownerId !== ownerId) return false;
      return defaultBoard.byId.get(id)?.deed?.group === group;
    }).length;
    return node.deed.rent[Math.min(Math.max(count - 1, 0), node.deed.rent.length - 1)] ?? 0;
  }
</script>

<div class="summary">
  <span class="chip">{t("deeds.count", { n: n(owned), total: n(Object.keys(game.deeds).length) })}</span>
</div>

{#each groups as entry (entry.id)}
  <section class="group">
    <header>
      <span class="swatch" style="background: {groupColor(entry.group.color)}"></span>
      <h3>{entry.group.name}</h3>
      <span class="muted num">{entry.nodes.length}</span>
    </header>
    <ul>
      {#each entry.nodes as node (node.id)}
        {@const deed = game.deeds[node.id]}
        {@const ownerId = deed?.ownerId ?? null}
        <li class:mine={ownerId === me.id}>
          <div class="main">
            <span class="name">{node.name}</span>
            <span class="meta">
              <span class="num">{t("space.price", { price: n(node.deed?.price ?? 0) })}</span>
              <span class="sep">·</span>
              <span class="num">{t("space.rent", { rent: n(tierRent(node.id, entry.id)) })}</span>
              {#if deed?.hasStation}
                <span class="station" title={t("space.station")}>⛽</span>
              {/if}
            </span>
            <span class="owner" class:mine={ownerId === me.id}>
              {ownerId ? playerName(game, ownerId) : t("space.empty")}
            </span>
          </div>
          {#if ownerId === me.id && canSellDeeds}
            <button
              class="sell"
              type="button"
              onclick={() => onaction({ type: "sellDeed", nodeId: node.id })}
            >
              {t("btn.sell", { price: n(sellPrice(node.id)) })}
            </button>
          {/if}
        </li>
      {/each}
    </ul>
  </section>
{/each}

{#if owned === 0}
  <p class="empty">{t("deeds.empty")}</p>
{/if}

<style>
  .summary {
    display: flex;
    justify-content: flex-end;
    padding-bottom: 8px;
  }

  .group {
    margin-bottom: 16px;
  }

  .group header {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 2px 6px;
  }

  h3 {
    font-size: 0.86rem;
    font-weight: 700;
    letter-spacing: 0.01em;
    flex: 1;
  }

  .swatch {
    width: 11px;
    height: 11px;
    border-radius: 3px;
  }

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  li {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 9px 11px;
    border-radius: 12px;
    border: 1px solid var(--line);
    background: rgba(255, 255, 255, 0.028);
  }

  li.mine {
    border-color: rgba(255, 176, 46, 0.35);
    background: rgba(255, 176, 46, 0.07);
  }

  .main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .name {
    font-size: 0.88rem;
    font-weight: 620;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .meta {
    font-size: 0.7rem;
    color: var(--muted-2);
    display: flex;
    gap: 4px;
    align-items: center;
  }

  .sep {
    opacity: 0.5;
  }

  .owner {
    font-size: 0.7rem;
    color: var(--muted);
  }

  .owner.mine {
    color: var(--accent);
  }

  .sell {
    flex: 0 0 auto;
    min-height: 38px;
    padding: 0 12px;
    border-radius: 999px;
    border: 1px solid rgba(74, 217, 145, 0.4);
    background: rgba(74, 217, 145, 0.12);
    color: #b8f5d5;
    font-size: 0.76rem;
    font-weight: 650;
  }

  .empty {
    text-align: center;
    color: var(--muted-2);
    font-size: 0.85rem;
    padding: 12px 0 4px;
  }
</style>
