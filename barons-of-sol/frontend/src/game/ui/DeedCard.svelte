<script lang="ts">
  // The title deed, drawn the way a board game prints one: a colour band for
  // the group, the price, the rent ladder, and the pellet column. The tier
  // that applies right now is lit, so a glance answers "what does this cost me".

  import { defaultBoard } from "../engine/boardIndex";
  import { fuelSaleAt } from "../engine/turn";
  import type { GameState } from "../engine/types";
  import { groupColor } from "./colors";
  import { kindLabel, nodeName } from "./labels";
  import { n, t } from "./lang.svelte";

  let {
    game,
    nodeId,
    compact = false,
  }: { game: GameState; nodeId: string; compact?: boolean } = $props();

  const node = $derived(defaultBoard.byId.get(nodeId) ?? null);
  const deed = $derived(game.deeds[nodeId] ?? null);
  const ownerId = $derived(deed?.ownerId ?? null);
  const owner = $derived(ownerId ? game.players.find((p) => p.id === ownerId) ?? null : null);
  const player = $derived(game.players[game.turnIndex]);
  const group = $derived(node?.deed ? defaultBoard.data.groups[node.deed.group] : null);
  const band = $derived(group ? groupColor(group.color) : "var(--muted-2)");

  const tierIndex = $derived.by(() => {
    if (!node?.deed) return 0;
    if (!ownerId) return 0;
    const count = Object.entries(game.deeds).filter(([id, held]) => {
      if (held.ownerId !== ownerId) return false;
      return defaultBoard.byId.get(id)?.deed?.group === node.deed?.group;
    }).length;
    return Math.min(Math.max(count - 1, 0), Math.max(node.deed.rent.length - 1, 0));
  });

  const rentNow = $derived.by(() => {
    if (!node?.deed) return 0;
    if (!ownerId) return node.deed.rent[0] ?? 0;
    return node.deed.rent[tierIndex] ?? node.deed.rent[0] ?? 0;
  });

  const fuelHere = $derived.by(() => {
    if (!node?.deed || node.kind !== "dock" && node.kind !== "body") return null;
    if (node.kind === "body" && !deed?.hasStation) return null;
    try {
      return fuelSaleAt(game, { ...player, nodeId }, defaultBoard);
    } catch {
      return null;
    }
  });

  const fuelTier = $derived.by(() => {
    if (!node?.deed || node.deed.fuel.length === 0) return null;
    if (!ownerId) return node.deed.fuel[0] ?? null;
    return node.deed.fuel[tierIndex] ?? node.deed.fuel[0] ?? null;
  });
</script>

<article class="deed" class:compact style="--band: {band}">
  <header>
    <div class="band" aria-hidden="true"></div>
    <div class="head-text">
      <span class="group micro">{group?.name ?? kindLabel(node?.kind ?? "space")}</span>
      <h3>{nodeName(nodeId)}</h3>
    </div>
    {#if node?.arrivalMinFuel}
      <span class="ticket" title={t("space.arrival", { n: n(node.arrivalMinFuel) })}>
        ⚑ {n(node.arrivalMinFuel)}
      </span>
    {/if}
  </header>

  {#if node?.deed}
    <div class="ledger">
      <div class="price">
        <span class="micro">{t("label.price")}</span>
        <strong class="num">{n(node.deed.price)}</strong>
      </div>
      <div class="now">
        <span class="micro">{t("label.rent")}</span>
        <strong class="num">{ownerId ? n(rentNow) : "—"}</strong>
      </div>
      <div class="now">
        <span class="micro">{t("hud.pellets")}</span>
        <strong class="num">
          {#if fuelHere === null}
            —
          {:else if fuelHere.price === 0}
            0
          {:else}
            {n(fuelHere.price)}
          {/if}
        </strong>
      </div>
    </div>

    <div class="ladder">
      <span class="micro">{t("space.rentTable")}</span>
      <ol>
        {#each node.deed.rent as rent, index (index)}
          <li class:on={index === tierIndex && ownerId !== null}>{n(rent)}</li>
        {/each}
      </ol>
    </div>

    {#if !compact && node.deed.fuel.length > 0}
      <div class="ladder">
        <span class="micro">{t("space.fuelTable")}</span>
        <ol class="fuel">
          {#each node.deed.fuel as price, index (index)}
            <li class:on={index === tierIndex && ownerId !== null}>{n(price)}</li>
          {/each}
        </ol>
      </div>
    {/if}
  {:else if node?.bonus}
    <p class="bonus">
      {node.bonus.type === "free_station"
        ? t("space.freeStation")
        : t("space.bonus", { amount: n(node.bonus.amount) })}
    </p>
  {:else if node?.start}
    <p class="bonus">
      {t("space.land", { amount: n(defaultBoard.rules.landEarthCredits) })} ·
      {t("space.pass", { amount: n(defaultBoard.rules.passEarthCredits) })}
    </p>
  {:else}
    <p class="bonus muted">{kindLabel(node?.kind ?? "space")}</p>
  {/if}

  <footer>
    <span class="stamp" class:mine={ownerId === player.id}>
      {#if owner}
        {ownerId === player.id ? t("space.yours") : owner.name}
      {:else}
        {t("space.empty")}
      {/if}
    </span>
    <span class="marks">
      {#if deed?.hasStation}
        <span class="mark" title={t("space.station")}>⛽ {t("space.station")}</span>
      {:else if node?.kind === "body" && node?.deed}
        <span class="mark dim">{t("space.bare")}</span>
      {/if}
      {#if fuelTier !== null && !compact}
        <span class="mark dim num">{t("space.fuel", { price: n(fuelTier) })}</span>
      {/if}
    </span>
  </footer>
</article>

<style>
  .deed {
    position: relative;
    border-radius: var(--radius-lg);
    border: 1px solid var(--line-strong);
    background: linear-gradient(170deg, rgba(26, 36, 62, 0.94), rgba(9, 14, 26, 0.96));
    box-shadow: var(--inner-top), var(--shadow-lift);
    overflow: hidden;
    animation: rise-in 220ms ease both;
  }

  header {
    position: relative;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 12px 14px 11px;
    background: linear-gradient(180deg, color-mix(in srgb, var(--band) 34%, #0b1120), rgba(11, 17, 32, 0.2));
    border-bottom: 1px solid color-mix(in srgb, var(--band) 40%, transparent);
  }

  .band {
    position: absolute;
    inset-inline: 0;
    top: 0;
    height: 3px;
    background: var(--band);
    box-shadow: 0 0 18px color-mix(in srgb, var(--band) 70%, transparent);
  }

  .head-text {
    flex: 1;
    min-width: 0;
  }

  .group {
    color: color-mix(in srgb, var(--band) 70%, #ffffff);
  }

  h3 {
    unicode-bidi: plaintext;
    font-size: 1.12rem;
    font-weight: 760;
    letter-spacing: -0.01em;
    line-height: 1.2;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .ticket {
    font-size: 0.68rem;
    padding: 3px 7px;
    border-radius: 999px;
    border: 1px solid var(--line-strong);
    color: var(--muted);
    font-family: var(--font-mono);
  }

  .ledger {
    display: grid;
    grid-template-columns: 1.15fr 1fr 1fr;
    gap: 1px;
    background: rgba(255, 255, 255, 0.06);
    border-block: 1px solid rgba(255, 255, 255, 0.06);
  }

  .price,
  .now {
    background: rgba(8, 13, 24, 0.72);
    padding: 10px 12px 11px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .price strong {
    font-size: 1.5rem;
    font-weight: 700;
    color: var(--accent);
    line-height: 1.05;
  }

  .now strong {
    font-size: 1.05rem;
    font-weight: 650;
  }

  .ladder {
    padding: 10px 14px 4px;
  }

  ol {
    list-style: none;
    display: flex;
    gap: 4px;
    margin: 5px 0 0;
    padding: 0;
    overflow-x: auto;
    scrollbar-width: none;
  }

  ol::-webkit-scrollbar {
    display: none;
  }

  li {
    flex: 0 0 auto;
    min-width: 40px;
    text-align: center;
    font-family: var(--font-mono);
    font-size: 0.74rem;
    padding: 4px 6px;
    border-radius: 7px;
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid rgba(255, 255, 255, 0.06);
    color: var(--muted);
  }

  li.on {
    color: var(--accent-ink);
    background: var(--accent);
    border-color: rgba(255, 220, 150, 0.75);
    font-weight: 700;
  }

  .fuel li.on {
    background: var(--ice);
    color: #06202e;
    border-color: rgba(190, 240, 255, 0.8);
  }

  .bonus {
    padding: 14px;
    font-size: 0.88rem;
    line-height: 1.55;
    color: #dce6fb;
  }

  footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 11px 14px 13px;
    flex-wrap: wrap;
  }

  .stamp {
    font-size: 0.62rem;
    text-transform: uppercase;
    letter-spacing: 0.1em;
    padding: 4px 8px;
    border-radius: 5px;
    border: 1px dashed rgba(255, 255, 255, 0.28);
    color: var(--muted);
    transform: rotate(-1.2deg);
  }

  .stamp.mine {
    border-color: rgba(255, 182, 72, 0.6);
    color: var(--accent);
  }

  .marks {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    justify-content: flex-end;
  }

  .mark {
    font-size: 0.68rem;
    color: var(--accent);
  }

  .mark.dim {
    color: var(--muted-2);
  }

  .compact header {
    padding: 10px 12px;
  }

  .compact h3 {
    font-size: 1rem;
  }

  .compact .price strong {
    font-size: 1.25rem;
  }

  .compact .ladder {
    padding-bottom: 8px;
  }
</style>
