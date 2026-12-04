<script lang="ts">
  import { defaultBoard } from "../engine/boardIndex";
  import { currentPlayer } from "../engine/turn";
  import type { GameAction } from "../engine/turn";
  import type { GameState } from "../engine/types";
  import { nodeName } from "./labels";
  import { n, t } from "./lang.svelte";

  let {
    game,
    onaction,
  }: { game: GameState; onaction: (action: GameAction) => void } = $props();

  const me = $derived(currentPlayer(game));
  const here = $derived(defaultBoard.byId.get(me.nodeId));
  const atTrader = $derived(here?.kind === "station");
  const rules = $derived(defaultBoard.rules);

  const bareOwned = $derived(
    Object.entries(game.deeds)
      .filter(([nodeId, deed]) => {
        if (deed.ownerId !== me.id || deed.hasStation) return false;
        return defaultBoard.byId.get(nodeId)?.kind === "body";
      })
      .map(([nodeId]) => nodeId),
  );

  const canBuy = $derived(
    atTrader &&
      game.stationSupply > 0 &&
      me.credits >= rules.stationPrice &&
      (game.phase === "pre_roll" || game.phase === "post_roll"),
  );

  const canSellToken = $derived(
    me.unplacedStations > 0 &&
      (game.phase === "debt" ||
        (atTrader && (game.phase === "pre_roll" || game.phase === "post_roll"))),
  );
</script>

<div class="row">
  <div class="stat">
    <span class="label">{t("hud.stations")}</span>
    <span class="value num">{n(me.unplacedStations)}</span>
  </div>
  <div class="stat">
    <span class="label">{t("stations.supply")}</span>
    <span class="value num">{n(game.stationSupply)}</span>
  </div>
</div>

{#if atTrader}
  <p class="hint">{t("stations.atTrader")}</p>
{:else}
  <p class="hint">{t("stations.onlyTrader")}</p>
{/if}

<div class="actions">
  <button
    class="btn btn--primary"
    type="button"
    disabled={!canBuy}
    onclick={() => onaction({ type: "buyStations", count: 1 })}
  >
    {t("stations.buy", { price: n(rules.stationPrice) })}
  </button>
  {#if canSellToken}
    <button
      class="btn"
      type="button"
      onclick={() => onaction({ type: "sellTokens", count: 1 })}
    >
      {t("stations.sellToken", { price: n(rules.stationPrice) })}
    </button>
  {/if}
</div>

<h3>{t("stations.placeTitle")}</h3>
{#if bareOwned.length === 0}
  <p class="empty">{t("stations.placeEmpty")}</p>
{:else}
  <ul>
    {#each bareOwned as nodeId (nodeId)}
      <li>
        <span class="name">{nodeName(nodeId)}</span>
        <button
          class="place"
          type="button"
          onclick={() => onaction({ type: "placeStation", nodeId })}
        >
          {t("btn.place")}
        </button>
      </li>
    {/each}
  </ul>
{/if}

<style>
  .row {
    display: flex;
    gap: 10px;
    margin-bottom: 10px;
  }

  .stat {
    flex: 1;
    padding: 10px 12px;
    border-radius: 12px;
    border: 1px solid var(--line);
    background: rgba(255, 255, 255, 0.03);
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .label {
    font-size: 0.7rem;
    color: var(--muted);
  }

  .value {
    font-size: 1.25rem;
    font-weight: 750;
  }

  .hint {
    font-size: 0.76rem;
    color: var(--muted-2);
    margin-bottom: 12px;
    line-height: 1.5;
  }

  .actions {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-bottom: 16px;
  }

  h3 {
    font-size: 0.9rem;
    margin-bottom: 8px;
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
    padding: 8px 11px;
    border-radius: 11px;
    background: rgba(255, 255, 255, 0.03);
    border: 1px solid var(--line);
  }

  .name {
    flex: 1;
    font-size: 0.86rem;
  }

  .place {
    min-height: 36px;
    padding: 0 12px;
    border-radius: 999px;
    border: 1px solid rgba(90, 200, 250, 0.45);
    background: rgba(90, 200, 250, 0.12);
    color: #ccefff;
    font-size: 0.76rem;
    font-weight: 650;
  }

  .empty {
    font-size: 0.82rem;
    color: var(--muted-2);
  }
</style>
