<script lang="ts">
  import { defaultBoard } from "../engine/boardIndex";
  import {
    applyAction,
    buybackPrice,
    currentPlayer,
    fuelSaleAt,
    rentDue,
    type GameAction,
  } from "../engine/turn";
  import { rollDice } from "../engine/rng";
  import type { Dice as DiceValue, GameState } from "../engine/types";
  import Sheet from "./Sheet.svelte";
  import Track from "./Track.svelte";
  import DiceView from "./Dice.svelte";
  import NodeGlyph from "./NodeGlyph.svelte";
  import DeedsSheet from "./DeedsSheet.svelte";
  import PlayersSheet from "./PlayersSheet.svelte";
  import LogSheet from "./LogSheet.svelte";
  import StationsSheet from "./StationsSheet.svelte";
  import MenuSheet from "./MenuSheet.svelte";
  import { groupColor, playerColor } from "./colors";
  import { kindLabel, nodeName, playerName } from "./labels";
  import { n, t } from "./lang.svelte";

  let {
    game,
    onchange,
    onnewgame,
    oninstall = null,
  }: {
    game: GameState;
    onchange: (next: GameState) => void;
    onnewgame: () => void;
    oninstall?: (() => void) | null;
  } = $props();

  type Panel = "players" | "deeds" | "log" | "stations" | "refuel" | "menu" | null;

  let panel = $state<Panel>(null);
  let peekNode = $state<string | null>(null);
  let rolling = $state(false);
  let preview = $state<DiceValue | null>(null);
  let toast = $state("");
  let toastTimer: ReturnType<typeof setTimeout> | undefined;

  const player = $derived(currentPlayer(game));
  const playerIndex = $derived(game.turnIndex);
  const here = $derived(defaultBoard.byId.get(player.nodeId));
  const rules = $derived(defaultBoard.rules);
  const sale = $derived(fuelSaleAt(game, player, defaultBoard));
  const deedHere = $derived(game.deeds[player.nodeId]);
  const ownerHere = $derived(
    deedHere?.ownerId ? game.players.find((item) => item.id === deedHere.ownerId) ?? null : null,
  );
  const rentHere = $derived(rentAt(player.nodeId));
  const canAct = $derived(game.phase === "pre_roll" || game.phase === "post_roll");
  const shownDice = $derived(rolling ? preview : game.lastRoll);

  const movePending = $derived(game.pending?.kind === "choose_move" ? game.pending : null);
  const buyPending = $derived(game.pending?.kind === "buy" ? game.pending : null);
  const takeoverPending = $derived(game.pending?.kind === "takeover" ? game.pending : null);
  const debtPending = $derived(game.pending?.kind === "debt" ? game.pending : null);
  const strandedPending = $derived(game.pending?.kind === "stranded" ? game.pending : null);

  const ownDeeds = $derived(
    Object.entries(game.deeds)
      .filter(([, deed]) => deed.ownerId === player.id)
      .map(([nodeId]) => nodeId),
  );

  const winner = $derived.by(() => {
    if (game.phase !== "game_over") return null;
    const last = [...game.log].reverse().find((event) => event.kind === "game_over");
    return game.players.find((item) => item.id === last?.playerId) ?? null;
  });

  const peeked = $derived(peekNode ? defaultBoard.byId.get(peekNode) ?? null : null);

  const refuelMax = $derived.by(() => {
    if (!sale) return 0;
    const room = rules.maxFuel - player.fuel;
    if (sale.price === 0) return room;
    return Math.min(room, Math.floor(player.credits / sale.price));
  });

  const quickAdds = $derived.by(() => {
    const amounts: number[] = [];
    if (refuelMax < 1) return amounts;
    for (const amount of [1, 5, refuelMax]) {
      if (amount >= 1 && amount <= refuelMax && !amounts.includes(amount)) amounts.push(amount);
    }
    return amounts;
  });

  function rentAt(nodeId: string): number {
    const node = defaultBoard.byId.get(nodeId);
    if (!node?.deed) return 0;
    const ownerId = game.deeds[nodeId]?.ownerId ?? null;
    if (!ownerId) return node.deed.rent[0] ?? 0;
    if (ownerId === player.id) return 0;
    try {
      return rentDue(game, nodeId, player.id, defaultBoard);
    } catch {
      return node.deed.rent[0] ?? 0;
    }
  }

  function tierIndex(nodeId: string): number {
    const node = defaultBoard.byId.get(nodeId);
    if (!node?.deed) return -1;
    const ownerId = game.deeds[nodeId]?.ownerId ?? null;
    if (!ownerId) return 0;
    const count = Object.entries(game.deeds).filter(([id, deed]) => {
      if (deed.ownerId !== ownerId) return false;
      return defaultBoard.byId.get(id)?.deed?.group === node.deed?.group;
    }).length;
    return Math.min(Math.max(count - 1, 0), node.deed.rent.length - 1);
  }

  function fuelLabel(nodeId: string): string {
    const node = defaultBoard.byId.get(nodeId);
    if (!node?.deed) return "—";
    if (node.kind === "body" && !game.deeds[nodeId]?.hasStation) return "—";
    const offer = fuelSaleAt(game, { ...player, nodeId }, defaultBoard);
    if (!offer) return "—";
    return offer.price === 0 ? t("space.fuelFree") : n(offer.price);
  }

  function safePrice(nodeId: string): number {
    try {
      return buybackPrice(game, nodeId, defaultBoard);
    } catch {
      return 0;
    }
  }

  function deedCount(playerId: string): number {
    return Object.values(game.deeds).filter((deed) => deed.ownerId === playerId).length;
  }

  function prefersReducedMotion(): boolean {
    try {
      return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch {
      return false;
    }
  }

  function vibrate(pattern: number | number[]): void {
    try {
      navigator.vibrate?.(pattern);
    } catch {
      // Ignore.
    }
  }

  function showToast(message: string): void {
    toast = message;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toast = ""), 3000);
  }

  function act(action: GameAction): boolean {
    try {
      const next = applyAction(game, action, defaultBoard);
      onchange(next);
      if (action.type === "roll" || action.type === "endTurn") vibrate(14);
      else if (action.type === "buy" || action.type === "acceptTakeover") vibrate([10, 40, 14]);
      else if (action.type === "bankrupt" || action.type === "resolveStranded") {
        vibrate([24, 60, 24]);
      }
      return true;
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error));
      return false;
    }
  }

  function handleRoll(): void {
    if (rolling || game.phase !== "pre_roll") return;
    const result = rollDice();
    if (prefersReducedMotion()) {
      act({ type: "roll", dice: result });
      return;
    }
    rolling = true;
    preview = rollDice();
    const interval = setInterval(() => (preview = rollDice()), 90);
    setTimeout(() => {
      clearInterval(interval);
      rolling = false;
      preview = null;
      act({ type: "roll", dice: result });
    }, 460);
  }

  function refuel(pellets: number): void {
    if (pellets < 1) return;
    if (act({ type: "refuel", pellets })) panel = null;
  }
</script>

<svelte:head>
  <title>{t("app.title")}</title>
</svelte:head>

<div class="game">
  <header class="top">
    <div class="turn">
      <span class="avatar" style="background: {playerColor(playerIndex)}">
        {player.name.slice(0, 1)}
      </span>
      <div class="who">
        <span class="name">{player.name}</span>
        <span class="phase">
          {t(`phase.${game.phase}`)} · {t("hud.turn", { n: n(game.turnIndex + 1) })}
        </span>
      </div>
    </div>
    <button class="icon" type="button" aria-label={t("btn.players")} onclick={() => (panel = "players")}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
        <circle cx="9" cy="9" r="3.2" />
        <path d="M3.6 20c0-3.1 2.4-5.2 5.4-5.2s5.4 2.1 5.4 5.2" />
        <path d="M16 6.4a3 3 0 0 1 0 5.6M17.6 20c0-2.1-.6-3.7-1.8-4.8" />
      </svg>
    </button>
  </header>

  <div class="scroll">
    <Track {game} onpick={(nodeId) => (peekNode = nodeId)} />

    <section class="space-card" aria-label={nodeName(player.nodeId)}>
      <div class="space-head">
        <span
          class="glyph"
          style="--tone: {here?.deed
            ? groupColor(defaultBoard.data.groups[here.deed.group].color)
            : 'var(--muted)'}"
        >
          <NodeGlyph kind={here?.kind ?? "space"} size={24} />
        </span>
        <div class="titles">
          <span class="kind">{kindLabel(here?.kind ?? "space")}</span>
          <h2>{nodeName(player.nodeId)}</h2>
        </div>
        {#if deedHere}
          <span class="owner" class:mine={ownerHere?.id === player.id}>
            {#if ownerHere}
              {ownerHere.id === player.id ? t("space.yours") : t("space.owned", { name: ownerHere.name })}
            {:else}
              {t("space.empty")}
            {/if}
          </span>
        {/if}
      </div>

      <div class="facts">
        {#if here?.deed}
          <div class="fact">
            <span class="k">{t("space.price")}</span>
            <span class="v num">{n(here.deed.price)}</span>
          </div>
          <div class="fact">
            <span class="k">{t("space.rent")}</span>
            <span class="v num">{n(rentHere)}</span>
          </div>
          <div class="fact">
            <span class="k">{t("hud.pellets")}</span>
            <span class="v num">{fuelLabel(player.nodeId)}</span>
          </div>
        {:else if here?.bonus}
          <div class="fact wide">
            <span class="k">
              {here.bonus.type === "free_station"
                ? t("space.freeStation")
                : t("space.bonus", { amount: n(here.bonus.amount) })}
            </span>
          </div>
        {:else if here?.start}
          <div class="fact wide">
            <span class="k">{t("space.land", { amount: n(rules.landEarthCredits) })}</span>
            <span class="v muted">{t("space.pass", { amount: n(rules.passEarthCredits) })}</span>
          </div>
        {:else}
          <div class="fact wide"><span class="k">{kindLabel(here?.kind ?? "space")}</span></div>
        {/if}

        {#if here?.arrivalMinFuel}
          <div class="fact wide warn">
            <span class="k">{t("space.arrival", { n: n(here.arrivalMinFuel) })}</span>
          </div>
        {/if}
      </div>

      <button class="link" type="button" onclick={() => (peekNode = player.nodeId)}>
        {t("space.tap")} →
      </button>
    </section>
  </div>

  <footer class="dock">
    <div class="stats">
      <div class="stat">
        <span class="k">{t("hud.credits")}</span>
        <span class="v num">{n(player.credits)}</span>
      </div>
      <div class="stat">
        <span class="k">{t("hud.pellets")}</span>
        <span class="v num">{n(player.fuel)}<small>/{n(rules.maxFuel)}</small></span>
      </div>
      <div class="stat">
        <span class="k">{t("hud.stations")}</span>
        <span class="v num">{n(player.unplacedStations)}</span>
      </div>
    </div>

    <div class="roll-row">
      <DiceView value={shownDice} {rolling} compact />
      {#if game.phase === "pre_roll"}
        <button
          class="btn btn--primary btn--block cta"
          type="button"
          disabled={rolling}
          onclick={handleRoll}
        >
          {rolling ? "…" : t("btn.roll")}
        </button>
      {:else if game.phase === "post_roll"}
        <button class="btn btn--primary btn--block cta" type="button" onclick={() => act({ type: "endTurn" })}>
          {t("btn.endTurn")}
        </button>
      {:else if game.phase !== "game_over"}
        <span class="waiting">{t(`phase.${game.phase}`)}</span>
      {/if}
    </div>

    <div class="chips">
      <button class="chip-btn" type="button" disabled={!canAct} onclick={() => (panel = "refuel")}>
        {t("btn.refuel")}
      </button>
      <button class="chip-btn" type="button" disabled={!canAct} onclick={() => (panel = "stations")}>
        {t("btn.stations")}
      </button>
      <button
        class="chip-btn"
        type="button"
        disabled={!canAct || player.unplacedStations < 1}
        onclick={() => (panel = "stations")}
      >
        {t("btn.place")}
      </button>
      <button class="chip-btn" type="button" onclick={() => (panel = "deeds")}>{t("btn.deeds")}</button>
      <button class="chip-btn" type="button" onclick={() => (panel = "log")}>{t("btn.log")}</button>
      <button class="chip-btn" type="button" onclick={() => (panel = "menu")}>{t("btn.menu")}</button>
    </div>
  </footer>
</div>

<!-- Decisions: blocking sheets, one per phase. -->

{#if movePending}
  <Sheet
    title={t("decide.move.title")}
    subtitle={t("decide.move.body", {
      distance: n((game.lastRoll?.[0] ?? 0) + (game.lastRoll?.[1] ?? 0)),
    })}
    blocking
  >
    <div class="destinations">
      {#each movePending.destinations as destinationId (destinationId)}
        {@const node = defaultBoard.byId.get(destinationId)}
        <button class="dest" type="button" onclick={() => act({ type: "choose", destinationId })}>
          <span class="glyph small">
            <NodeGlyph kind={node?.kind ?? "space"} size={20} />
          </span>
          <span class="dest-body">
            <span class="dest-name">{nodeName(destinationId)}</span>
            <span class="dest-meta">
              {kindLabel(node?.kind ?? "space")}
              {#if node?.deed}· {t("space.price", { price: n(node.deed.price) })}{/if}
              {#if game.deeds[destinationId]?.ownerId}
                · {t("space.owned", {
                  name: playerName(game, game.deeds[destinationId].ownerId ?? undefined),
                })}
              {/if}
            </span>
          </span>
        </button>
      {/each}
    </div>
  </Sheet>
{/if}

{#if buyPending}
  <Sheet
    title={nodeName(buyPending.nodeId)}
    subtitle={t("decide.buy.body", {
      name: nodeName(buyPending.nodeId),
      price: n(buyPending.price),
    })}
    blocking
  >
    <div class="offer">
      <div class="fact">
        <span class="k">{t("space.price")}</span>
        <span class="v num">{n(buyPending.price)}</span>
      </div>
      <div class="fact">
        <span class="k">{t("space.rent")}</span>
        <span class="v num">{n(rentAt(buyPending.nodeId))}</span>
      </div>
      <div class="fact">
        <span class="k">{t("hud.credits")}</span>
        <span class="v num">{n(player.credits)}</span>
      </div>
    </div>
    <div class="foot-row">
      <button
        class="btn btn--primary"
        type="button"
        disabled={player.credits < buyPending.price}
        onclick={() => act({ type: "buy" })}
      >
        {t("btn.buy", { price: n(buyPending.price) })}
      </button>
      <button class="btn btn--ghost" type="button" onclick={() => act({ type: "declineBuy" })}>
        {t("btn.decline")}
      </button>
    </div>
  </Sheet>
{/if}

{#if takeoverPending}
  <Sheet
    title={nodeName(takeoverPending.nodeId)}
    subtitle={t("decide.takeover.body", {
      owner: playerName(game, takeoverPending.ownerId),
      name: nodeName(takeoverPending.nodeId),
      price: n(takeoverPending.price),
    })}
    blocking
  >
    <div class="offer">
      <div class="fact">
        <span class="k">{t("space.price")}</span>
        <span class="v num">{n(takeoverPending.price)}</span>
      </div>
      <div class="fact">
        <span class="k">{t("space.rent")}</span>
        <span class="v num">{n(rentHere)}</span>
      </div>
      <div class="fact">
        <span class="k">{t("hud.pellets")}</span>
        <span class="v num">{n(player.fuel)}</span>
      </div>
    </div>
    <div class="foot-row">
      <button
        class="btn btn--primary"
        type="button"
        disabled={player.credits < takeoverPending.price}
        onclick={() => act({ type: "acceptTakeover" })}
      >
        {t("btn.takeover", { price: n(takeoverPending.price) })}
      </button>
      <button class="btn btn--ghost" type="button" onclick={() => act({ type: "declineTakeover" })}>
        {t("btn.payRent")}
      </button>
    </div>
  </Sheet>
{/if}

{#if debtPending}
  <Sheet
    title={t("decide.debt.title")}
    subtitle={t("decide.debt.body", {
      amount: n(debtPending.amount),
      creditor: playerName(game, debtPending.creditorId),
      name: nodeName(debtPending.nodeId),
    })}
    blocking
  >
    <div class="debt">
      <div class="debt-row">
        <span class="k">{t("hud.credits")}</span>
        <span class="v num">{n(player.credits)}</span>
      </div>
      <div class="debt-row">
        <span class="k">{t("hud.pellets")}</span>
        <span class="v num">{n(player.fuel)}</span>
      </div>
      <p class="hint">{t("decide.debt.hint")}</p>
    </div>

    {#if player.unplacedStations > 0}
      <button class="btn btn--block" type="button" onclick={() => act({ type: "sellTokens", count: 1 })}>
        {t("stations.sellToken", { price: n(rules.stationPrice) })}
      </button>
    {:else if ownDeeds.length === 0}
      <p class="empty">{t("decide.debt.nothing")}</p>
    {/if}

    {#if player.unplacedStations === 0 && ownDeeds.length > 0}
      <ul class="sell-list">
        {#each ownDeeds as nodeId (nodeId)}
          <li>
            <span class="name">{nodeName(nodeId)}</span>
            <button class="sell" type="button" onclick={() => act({ type: "sellDeed", nodeId })}>
              {t("btn.sell", { price: n(safePrice(nodeId)) })}
            </button>
          </li>
        {/each}
      </ul>
    {/if}

    <div class="foot-row">
      <button
        class="btn btn--danger"
        type="button"
        disabled={player.credits >= debtPending.amount}
        onclick={() => act({ type: "bankrupt" })}
      >
        {t("decide.debt.bankrupt")}
      </button>
    </div>
  </Sheet>
{/if}

{#if strandedPending}
  <Sheet title={t("decide.stranded.title")} blocking>
    <p class="body-text">
      {t("decide.stranded.body", {
        min: n(rules.minFuelToDepart),
        name: nodeName(player.nodeId),
      })}
    </p>
    <div class="foot-row">
      <button class="btn btn--danger" type="button" onclick={() => act({ type: "resolveStranded" })}>
        {t("btn.loseShip")}
      </button>
    </div>
  </Sheet>
{/if}

{#if game.phase === "solar_flare"}
  <Sheet title={t("decide.flare.title")} subtitle={t("decide.flare.note")} blocking>
    <div class="flare">
      <span class="flare-orb" aria-hidden="true"></span>
      <p class="body-text">{t("decide.flare.body")}</p>
      <p class="dice-line num">
        {game.lastRoll
          ? t("dice.result", { a: n(game.lastRoll[0]), b: n(game.lastRoll[1]) })
          : ""}
      </p>
    </div>
    <div class="foot-row">
      <button class="btn btn--primary" type="button" onclick={() => act({ type: "acknowledgeFlare" })}>
        {t("btn.continue")}
      </button>
    </div>
  </Sheet>
{/if}

{#if winner}
  <div class="overlay" role="dialog" aria-modal="true">
    <div class="game-over">
      <span class="crown" aria-hidden="true">★</span>
      <h2>{t("over.title", { name: winner.name })}</h2>
      <p>{t("over.body")}</p>
      <p class="final num">
        {t("over.final", { credits: n(winner.credits), deeds: n(deedCount(winner.id)) })}
      </p>
      <button class="btn btn--primary btn--block" type="button" onclick={onnewgame}>
        {t("over.again")}
      </button>
    </div>
  </div>
{/if}

<!-- Info sheets -->

{#if panel === "refuel"}
  <Sheet title={t("refuel.title")} onclose={() => (panel = null)}>
    {#if !sale}
      <p class="body-text muted">{t("refuel.none")}</p>
    {:else}
      <div class="tank">
        <div class="tank-head">
          <span>{t("hud.tank", { fuel: n(player.fuel), max: n(rules.maxFuel) })}</span>
          <span class="num">
            {sale.price === 0 ? t("refuel.free") : t("refuel.price", { price: n(sale.price) })}
          </span>
        </div>
        <div class="bar">
          <span style="width: {Math.min(100, (player.fuel / rules.maxFuel) * 100)}%"></span>
        </div>
        {#if sale.payeeId && sale.price > 0}
          <p class="hint">{t("refuel.owner", { name: playerName(game, sale.payeeId) })}</p>
        {/if}
      </div>

      {#if refuelMax < 1}
        <p class="body-text muted">{t("refuel.full")}</p>
      {:else}
        <p class="hint">{t("refuel.maxHere", { n: n(refuelMax) })}</p>
        <div class="quick">
          {#each quickAdds as amount (amount)}
            <button
              class="btn"
              type="button"
              onclick={() => refuel(amount === refuelMax ? refuelMax : amount)}
            >
              {amount === refuelMax ? t("btn.fill") : t("btn.add", { n: n(amount) })}
              <small class="num">{sale.price === 0 ? "0" : n(amount * sale.price)}</small>
            </button>
          {/each}
        </div>
      {/if}
    {/if}
  </Sheet>
{/if}

{#if panel === "stations"}
  <Sheet title={t("stations.title")} onclose={() => (panel = null)}>
    <StationsSheet {game} onaction={(action) => act(action)} />
  </Sheet>
{/if}

{#if panel === "deeds"}
  <Sheet title={t("deeds.title")} onclose={() => (panel = null)}>
    <DeedsSheet {game} onaction={(action) => act(action)} />
  </Sheet>
{/if}

{#if panel === "players"}
  <Sheet title={t("players.title")} onclose={() => (panel = null)}>
    <PlayersSheet {game} />
  </Sheet>
{/if}

{#if panel === "log"}
  <Sheet title={t("log.title")} onclose={() => (panel = null)}>
    <LogSheet {game} />
  </Sheet>
{/if}

{#if panel === "menu"}
  <Sheet title={t("menu.title")} onclose={() => (panel = null)}>
    <MenuSheet
      onnewgame={() => {
        panel = null;
        onnewgame();
      }}
      {oninstall}
      installable={oninstall !== null}
    />
  </Sheet>
{/if}

{#if peeked}
  <Sheet title={peeked.name} subtitle={kindLabel(peeked.kind)} onclose={() => (peekNode = null)}>
    <div class="offer">
      {#if peeked.deed}
        <div class="fact">
          <span class="k">{t("space.price")}</span>
          <span class="v num">{n(peeked.deed.price)}</span>
        </div>
        <div class="fact">
          <span class="k">{t("space.rent")}</span>
          <span class="v num">{n(rentAt(peeked.id))}</span>
        </div>
      {/if}
      <div class="fact">
        <span class="k">{t("hud.pellets")}</span>
        <span class="v num">{fuelLabel(peeked.id)}</span>
      </div>
    </div>

    {#if peeked.deed}
      <h4>{t("space.rentTable")}</h4>
      <div class="tiers">
        {#each peeked.deed.rent as rent, index (index)}
          <span class="tier num" class:on={index === tierIndex(peeked.id)}>{n(rent)}</span>
        {/each}
      </div>
      {#if peeked.deed.fuel.length > 0}
        <h4>{t("space.fuelTable")}</h4>
        <div class="tiers">
          {#each peeked.deed.fuel as price, index (index)}
            <span class="tier num" class:on={index === tierIndex(peeked.id)}>{n(price)}</span>
          {/each}
        </div>
      {/if}
      <p class="hint">
        {#if game.deeds[peeked.id]?.ownerId}
          {t("space.owned", {
            name: playerName(game, game.deeds[peeked.id].ownerId ?? undefined),
          })}
        {:else}
          {t("space.empty")}
        {/if}
        {#if game.deeds[peeked.id]?.hasStation} · {t("space.station")}{/if}
      </p>
    {:else if peeked.bonus}
      <p class="hint">
        {peeked.bonus.type === "free_station"
          ? t("space.freeStation")
          : t("space.bonus", { amount: n(peeked.bonus.amount) })}
      </p>
    {:else if peeked.start}
      <p class="hint">{t("space.land", { amount: n(rules.landEarthCredits) })}</p>
    {/if}
  </Sheet>
{/if}

{#if toast}
  <div class="toast" role="status" aria-live="polite">{toast}</div>
{/if}

<div class="sr-only" aria-live="polite">{t(`phase.${game.phase}`)} · {player.name}</div>

<style>
  .game {
    height: 100%;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  .top {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: calc(10px + var(--safe-top)) 16px 8px;
    padding-inline: max(16px, var(--safe-left)) max(16px, var(--safe-right));
  }

  .turn {
    display: flex;
    align-items: center;
    gap: 10px;
    flex: 1;
    min-width: 0;
  }

  .avatar {
    width: 36px;
    height: 36px;
    flex: 0 0 auto;
    border-radius: 50%;
    display: grid;
    place-items: center;
    font-weight: 800;
    color: #10131d;
    box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.08);
  }

  .who {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .name {
    font-weight: 700;
    font-size: 0.98rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .phase {
    font-size: 0.72rem;
    color: var(--muted);
  }

  .icon {
    width: 42px;
    height: 42px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    border: 1px solid var(--line);
    background: var(--panel-soft);
    color: var(--muted);
  }

  .scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    -webkit-overflow-scrolling: touch;
    padding-bottom: 8px;
  }

  .space-card {
    margin: 6px 14px 14px;
    margin-inline: max(14px, var(--safe-left)) max(14px, var(--safe-right));
    padding: 14px;
    border-radius: var(--radius-lg);
    border: 1px solid var(--line);
    background: linear-gradient(160deg, rgba(28, 38, 64, 0.9), rgba(10, 16, 30, 0.86));
    box-shadow: var(--shadow);
  }

  .space-head {
    display: flex;
    align-items: center;
    gap: 11px;
  }

  .glyph {
    width: 44px;
    height: 44px;
    flex: 0 0 auto;
    display: grid;
    place-items: center;
    border-radius: 13px;
    color: var(--tone, var(--muted));
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid var(--line);
  }

  .glyph.small {
    width: 36px;
    height: 36px;
    border-radius: 11px;
    color: var(--cyan);
  }

  .titles {
    flex: 1;
    min-width: 0;
  }

  .kind {
    font-size: 0.68rem;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--muted-2);
  }

  h2 {
    font-size: 1.24rem;
    font-weight: 760;
    line-height: 1.2;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .owner {
    font-size: 0.68rem;
    padding: 4px 8px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid var(--line);
    color: var(--muted);
    max-width: 40%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .owner.mine {
    color: var(--accent);
    border-color: rgba(255, 176, 46, 0.42);
    background: rgba(255, 176, 46, 0.12);
  }

  .facts {
    display: flex;
    gap: 8px;
    margin-top: 12px;
    flex-wrap: wrap;
  }

  .fact {
    flex: 1;
    min-width: 86px;
    padding: 8px 10px;
    border-radius: 12px;
    background: rgba(0, 0, 0, 0.28);
    border: 1px solid rgba(255, 255, 255, 0.06);
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .fact.wide {
    flex-basis: 100%;
  }

  .fact.warn {
    border-color: rgba(255, 176, 46, 0.45);
    color: var(--accent);
  }

  .k {
    font-size: 0.68rem;
    color: var(--muted-2);
  }

  .v {
    font-size: 1rem;
    font-weight: 700;
  }

  .v.muted {
    color: var(--muted);
    font-weight: 500;
    font-size: 0.78rem;
  }

  .link {
    margin-top: 10px;
    font-size: 0.74rem;
    color: var(--cyan);
    padding: 6px 2px;
  }

  .dock {
    flex: 0 0 auto;
    padding: 8px 14px calc(8px + var(--safe-bottom));
    padding-inline: max(14px, var(--safe-left)) max(14px, var(--safe-right));
    background: linear-gradient(180deg, rgba(8, 12, 22, 0.2), rgba(8, 12, 22, 0.96) 32%);
    border-top: 1px solid var(--line);
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .stats {
    display: flex;
    gap: 6px;
  }

  .stat {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 5px 6px;
    border-radius: 11px;
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid var(--line);
  }

  .stat .v {
    font-size: 1.02rem;
  }

  .stat small {
    font-size: 0.66rem;
    color: var(--muted-2);
    font-weight: 500;
  }

  .roll-row {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .cta {
    min-height: 52px;
    font-size: 1.04rem;
  }

  .waiting {
    flex: 1;
    text-align: center;
    font-size: 0.85rem;
    color: var(--muted);
    padding: 14px 0;
  }

  .chips {
    display: flex;
    gap: 6px;
    overflow-x: auto;
    scrollbar-width: none;
    padding-bottom: 2px;
  }

  .chips::-webkit-scrollbar {
    display: none;
  }

  .chip-btn {
    flex: 0 0 auto;
    min-height: 40px;
    padding: 0 13px;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: rgba(255, 255, 255, 0.04);
    color: #dbe4f7;
    font-size: 0.8rem;
    font-weight: 600;
  }

  .chip-btn:disabled {
    opacity: 0.36;
  }

  .chip-btn:active:not(:disabled) {
    background: rgba(255, 255, 255, 0.1);
  }

  /* Sheets */

  .destinations {
    display: flex;
    flex-direction: column;
    gap: 9px;
  }

  .dest {
    display: flex;
    align-items: center;
    gap: 11px;
    width: 100%;
    text-align: start;
    padding: 11px;
    border-radius: 14px;
    border: 1px solid var(--line);
    background: rgba(255, 255, 255, 0.04);
    color: var(--text);
    min-height: 62px;
  }

  .dest:active {
    background: rgba(255, 176, 46, 0.12);
  }

  .dest-body {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .dest-name {
    font-weight: 700;
    font-size: 0.98rem;
  }

  .dest-meta {
    font-size: 0.74rem;
    color: var(--muted);
  }

  .offer {
    display: flex;
    gap: 8px;
    margin-bottom: 14px;
  }

  .foot-row {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 14px;
    padding-bottom: 4px;
  }

  .foot-row .btn {
    min-height: 50px;
  }

  .debt {
    padding: 10px 12px;
    border-radius: 13px;
    border: 1px solid var(--line);
    background: rgba(0, 0, 0, 0.25);
    margin-bottom: 12px;
  }

  .debt-row {
    display: flex;
    justify-content: space-between;
    font-size: 0.9rem;
    padding: 3px 0;
  }

  .hint {
    font-size: 0.76rem;
    color: var(--muted);
    line-height: 1.5;
    margin-top: 8px;
  }

  .sell-list {
    list-style: none;
    margin: 12px 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-height: 34dvh;
    overflow-y: auto;
  }

  .sell-list li {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 7px 10px;
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.035);
    border: 1px solid var(--line);
  }

  .sell-list .name {
    flex: 1;
    font-size: 0.85rem;
    font-weight: 500;
  }

  .sell {
    min-height: 36px;
    padding: 0 11px;
    border-radius: 999px;
    border: 1px solid rgba(74, 217, 145, 0.4);
    background: rgba(74, 217, 145, 0.12);
    color: #b8f5d5;
    font-size: 0.75rem;
    font-weight: 650;
  }

  .body-text {
    font-size: 0.9rem;
    line-height: 1.6;
    color: #dbe4f7;
  }

  .empty {
    font-size: 0.84rem;
    color: var(--muted-2);
    padding: 8px 0;
  }

  .flare {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    text-align: center;
    padding: 6px 0 4px;
  }

  .flare-orb {
    width: 64px;
    height: 64px;
    border-radius: 50%;
    background: radial-gradient(circle, #fff3c4, #ffb02e 55%, #ff6a3d);
    box-shadow: 0 0 40px rgba(255, 140, 60, 0.55);
  }

  .dice-line {
    font-size: 0.9rem;
    color: var(--accent);
    font-weight: 700;
  }

  .tank {
    padding: 12px;
    border-radius: 13px;
    border: 1px solid var(--line);
    background: rgba(0, 0, 0, 0.25);
    margin-bottom: 12px;
  }

  .tank-head {
    display: flex;
    justify-content: space-between;
    font-size: 0.8rem;
    color: var(--muted);
    margin-bottom: 8px;
    gap: 8px;
  }

  .bar {
    height: 10px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.08);
    overflow: hidden;
  }

  .bar span {
    display: block;
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, #5ac8fa, #7af0c0);
  }

  .quick {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }

  .quick .btn {
    flex: 1;
    min-width: 88px;
    flex-direction: column;
    gap: 0;
    padding: 8px 12px;
    min-height: 56px;
  }

  .quick small {
    font-size: 0.66rem;
    color: var(--muted);
  }

  .tiers {
    display: flex;
    gap: 5px;
    overflow-x: auto;
    padding: 2px 0 10px;
    scrollbar-width: none;
  }

  .tiers::-webkit-scrollbar {
    display: none;
  }

  .tier {
    flex: 0 0 auto;
    min-width: 44px;
    text-align: center;
    font-size: 0.76rem;
    padding: 5px 8px;
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid var(--line);
    color: var(--muted);
  }

  .tier.on {
    border-color: var(--accent);
    color: var(--accent);
    background: var(--accent-soft);
    font-weight: 700;
  }

  h4 {
    font-size: 0.72rem;
    text-transform: uppercase;
    letter-spacing: 0.07em;
    color: var(--muted-2);
    margin: 12px 0 4px;
  }

  .toast {
    position: fixed;
    inset-inline: 20px;
    bottom: calc(96px + var(--safe-bottom));
    z-index: 60;
    margin: 0 auto;
    width: fit-content;
    max-width: calc(100% - 40px);
    padding: 11px 16px;
    border-radius: 999px;
    background: rgba(30, 18, 18, 0.96);
    border: 1px solid rgba(255, 111, 111, 0.5);
    color: #ffd7d7;
    font-size: 0.83rem;
    box-shadow: var(--shadow);
    text-align: center;
  }

  .overlay {
    position: fixed;
    inset: 0;
    z-index: 70;
    display: grid;
    place-items: center;
    padding: 24px;
    background: rgba(3, 6, 13, 0.82);
    backdrop-filter: blur(5px);
  }

  .game-over {
    width: min(100%, 380px);
    text-align: center;
    padding: 26px 22px calc(22px + var(--safe-bottom));
    border-radius: var(--radius-lg);
    border: 1px solid rgba(255, 176, 46, 0.45);
    background: linear-gradient(170deg, #1b2338, #0b1120);
    box-shadow: 0 30px 80px rgba(0, 0, 0, 0.6);
  }

  .crown {
    display: inline-block;
    font-size: 2.2rem;
    color: var(--accent);
    text-shadow: 0 0 24px rgba(255, 176, 46, 0.6);
  }

  .game-over h2 {
    margin-top: 6px;
    font-size: 1.5rem;
  }

  .game-over p {
    margin-top: 8px;
    color: var(--muted);
    font-size: 0.88rem;
    line-height: 1.5;
  }

  .final {
    color: var(--accent) !important;
    font-weight: 700;
  }

  .game-over .btn {
    margin-top: 18px;
    min-height: 50px;
  }

  /* Wide screens: keep the phone layout, centred, in two columns. */
  @media (min-width: 760px) {
    .game {
      max-width: 860px;
      margin: 0 auto;
    }

    .dock {
      border-radius: var(--radius-lg) var(--radius-lg) 0 0;
      border: 1px solid var(--line);
      border-bottom: 0;
    }
  }

  @media (orientation: landscape) and (max-height: 520px) {
    .game {
      display: grid;
      grid-template-columns: 1fr 340px;
      grid-template-rows: auto 1fr;
      max-width: none;
    }

    .top {
      grid-column: 1 / -1;
      padding-top: calc(6px + var(--safe-top));
      padding-bottom: 2px;
    }

    .scroll {
      grid-column: 1;
      grid-row: 2;
    }

    .dock {
      grid-column: 2;
      grid-row: 2;
      border: 0;
      border-inline-start: 1px solid var(--line);
      justify-content: center;
      padding-top: 10px;
    }

    .space-card {
      margin-bottom: 8px;
    }
  }
</style>
