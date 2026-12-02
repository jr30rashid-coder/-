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
  import DiceView from "./Dice.svelte";
  import NodeGlyph from "./NodeGlyph.svelte";
  import Icon from "./Icon.svelte";
  import DeedCard from "./DeedCard.svelte";
  import OrbitMap from "./OrbitMap.svelte";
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

  type Panel = "players" | "deeds" | "log" | "stations" | "refuel" | "menu" | "map" | null;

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

  let handoff = $state<{ name: string; color: string } | null>(null);
  let creditsFlash = $state<{ delta: number } | null>(null);
  let lastTurn = $state(-1);
  let lastCredits = $state<{ id: string; credits: number } | null>(null);

  $effect(() => {
    if (lastTurn < 0) {
      lastTurn = game.turnIndex;
      return;
    }
    if (game.turnIndex === lastTurn) return;
    lastTurn = game.turnIndex;
    handoff = { name: player.name, color: playerColor(game.turnIndex) };
    const timer = setTimeout(() => (handoff = null), 1900);
    return () => clearTimeout(timer);
  });

  $effect(() => {
    const watched = { id: player.id, credits: player.credits };
    if (!lastCredits || lastCredits.id !== watched.id) {
      lastCredits = watched;
      return;
    }
    if (lastCredits.credits === watched.credits) return;
    const delta = watched.credits - lastCredits.credits;
    lastCredits = watched;
    creditsFlash = { delta };
    const timer = setTimeout(() => (creditsFlash = null), 1350);
    return () => clearTimeout(timer);
  });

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

  function spaceNote(nodeId: string): string {
    const node = defaultBoard.byId.get(nodeId);
    if (!node) return "";
    if (node.bonus) {
      return node.bonus.type === "free_station"
        ? t("space.freeStation")
        : t("space.bonus", { amount: n(node.bonus.amount) });
    }
    if (node.start) {
      return `${t("space.land", { amount: n(rules.landEarthCredits) })} · ${t("space.pass", { amount: n(rules.passEarthCredits) })}`;
    }
    if (node.kind === "space") return t("space.lane");
    if (node.kind === "lab") return t("space.lab");
    if (node.kind === "dock") return t("space.dock");
    return t("space.well");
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
      <span class="avatar" style="background: {playerColor(playerIndex)}" aria-hidden="true">
        {player.name.slice(0, 1)}
      </span>
      <div class="who">
        <span class="name">{player.name}</span>
        <span class="phase">{t(`phase.${game.phase}`)} · {t("hud.turn", { n: n(game.turnIndex + 1) })}</span>
      </div>
    </div>
    <div class="tools">
      <button class="icon-btn" type="button" aria-label={t("btn.map")} onclick={() => (panel = "map")}>
        <Icon name="map" size={19} />
      </button>
      <button class="icon-btn" type="button" aria-label={t("btn.players")} onclick={() => (panel = "players")}>
        <Icon name="users" size={19} />
      </button>
    </div>
  </header>

  {#if handoff}
    <div class="handoff" aria-live="polite">
      <span class="h-dot" style="background: {handoff.color}"></span>
      <span>{t("turn.pass", { name: handoff.name })}</span>
    </div>
  {/if}

  <div class="scroll">
    <section
      class="space-card glass"
      aria-label={nodeName(player.nodeId)}
      style="--band: {here?.deed ? groupColor(defaultBoard.data.groups[here.deed.group].color) : 'var(--muted-2)'}"
    >
      <span class="band" aria-hidden="true"></span>
      <div class="space-head">
        <span class="glyph"><NodeGlyph kind={here?.kind ?? "space"} size={24} /></span>
        <div class="titles">
          <span class="micro">{kindLabel(here?.kind ?? "space")}</span>
          <h2>{nodeName(player.nodeId)}</h2>
        </div>
        <span class="stamp" class:mine={ownerHere?.id === player.id}>
          {#if ownerHere}
            {ownerHere.id === player.id ? t("space.yours") : ownerHere.name}
          {:else if here?.deed}
            {t("space.empty")}
          {:else}
            {t("space.here")}
          {/if}
        </span>
      </div>

      {#if here?.deed}
        <div class="meters">
          <div class="meter">
            <span class="micro">{t("space.price")}</span>
            <strong class="num">{n(here.deed.price)}</strong>
          </div>
          <div class="meter">
            <span class="micro">{t("space.rent")}</span>
            <strong class="num">{n(rentHere)}</strong>
          </div>
          <div class="meter">
            <span class="micro">{t("hud.pellets")}</span>
            <strong class="num">{fuelLabel(player.nodeId)}</strong>
          </div>
        </div>
      {:else}
        <p class="note">{spaceNote(player.nodeId)}</p>
      {/if}

      {#if here?.arrivalMinFuel}
        <p class="warnline">{t("space.arrival", { n: n(here.arrivalMinFuel) })}</p>
      {/if}

      <button class="link" type="button" onclick={() => (peekNode = player.nodeId)}>
        <Icon name="deed" size={14} /> {t("space.tap")}
      </button>
    </section>
  </div>

  <footer class="dock">
    <div class="gauges">
      <div class="gauge">
        <span class="micro">{t("hud.credits")}</span>
        <strong class="num">{n(player.credits)}</strong>
        {#if creditsFlash}
          <span class="flash" class:down={creditsFlash.delta < 0}>
            {creditsFlash.delta > 0 ? "+" : "−"}{n(Math.abs(creditsFlash.delta))}
          </span>
        {/if}
      </div>
      <div class="gauge">
        <span class="micro">{t("hud.pellets")}</span>
        <strong class="num">{n(player.fuel)}<small>/{n(rules.maxFuel)}</small></strong>
        <span class="fuel-bar" aria-hidden="true">
          <i style="width: {Math.min(100, (player.fuel / Math.max(rules.maxFuel, 1)) * 100)}%"></i>
        </span>
      </div>
      <div class="gauge">
        <span class="micro">{t("hud.stations")}</span>
        <strong class="num">{n(player.unplacedStations)}</strong>
      </div>
    </div>

    <div class="roll-row">
      <div class="tray" class:live={game.phase === "pre_roll"}>
        <DiceView value={shownDice} {rolling} compact />
        <span class="tray-label">
          {#if game.lastRoll}
            <span class="num">{n(game.lastRoll[0])} + {n(game.lastRoll[1])}</span>
          {:else}
            {t("dice.ready")}
          {/if}
        </span>
      </div>
      {#if game.phase === "pre_roll"}
        <button class="btn btn--primary cta" type="button" disabled={rolling} onclick={handleRoll}>
          {#if !rolling}<Icon name="dice" size={18} />{/if}
          {rolling ? "…" : t("btn.roll")}
        </button>
      {:else if game.phase === "post_roll"}
        <button class="btn btn--primary cta" type="button" onclick={() => act({ type: "endTurn" })}>
          {t("btn.endTurn")}
          <Icon name="arrow" size={18} />
        </button>
      {:else if game.phase !== "game_over"}
        <span class="waiting">{t(`phase.${game.phase}`)}</span>
      {/if}
    </div>

    <nav class="chips" aria-label={t("hud.controls")}>
      <button class="chip-btn" type="button" disabled={!canAct} onclick={() => (panel = "refuel")}>
        <Icon name="fuel" size={16} /><span>{t("btn.refuel")}</span>
      </button>
      <button class="chip-btn" type="button" disabled={!canAct} onclick={() => (panel = "stations")}>
        <Icon name="station" size={16} /><span>{t("btn.stations")}</span>
      </button>
      <button class="chip-btn" type="button" onclick={() => (panel = "map")}>
        <Icon name="map" size={16} /><span>{t("btn.map")}</span>
      </button>
      <button class="chip-btn" type="button" onclick={() => (panel = "deeds")}>
        <Icon name="deed" size={16} /><span>{t("btn.deeds")}</span>
      </button>
      <button class="chip-btn" type="button" onclick={() => (panel = "log")}>
        <Icon name="log" size={16} /><span>{t("btn.log")}</span>
      </button>
      <button class="chip-btn icon-only" type="button" aria-label={t("btn.menu")} onclick={() => (panel = "menu")}>
        <Icon name="menu" size={18} />
      </button>
    </nav>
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
    <DeedCard game={game} nodeId={buyPending.nodeId} compact />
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
    <DeedCard game={game} nodeId={takeoverPending.nodeId} compact />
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

{#if panel === "map"}
  <Sheet title={t("map.title")} subtitle={t("map.subtitle")} wide onclose={() => (panel = null)}>
    <OrbitMap {game} />
  </Sheet>
{/if}

{#if peeked}
  <Sheet title={peeked.name} subtitle={kindLabel(peeked.kind)} onclose={() => (peekNode = null)}>
    <DeedCard game={game} nodeId={peeked.id} />
  </Sheet>
{/if}

{#if toast}
  <div class="toast" role="status" aria-live="polite">{toast}</div>
{/if}

<div class="sr-only" aria-live="polite">{t(`phase.${game.phase}`)} · {player.name}</div>

<style>
  /* The play screen is a single column that never scrolls as a whole: a fixed
     header, one scrollable stage for the space you stand on, and a dock that
     keeps the dice and the primary action under the thumb. */

  .game {
    position: relative;
    display: flex;
    flex-direction: column;
    height: 100vh;
    height: 100dvh;
    min-height: 0;
    padding-top: calc(var(--safe-top) + 6px);
    padding-inline: max(12px, var(--safe-left)) max(12px, var(--safe-right));
  }

  /* ── turn ribbon ───────────────────────────────────────────── */

  .top {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 2px 10px;
  }

  .turn {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    flex: 1;
  }

  .avatar {
    flex-shrink: 0;
    width: 38px;
    height: 38px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    font-weight: 800;
    font-size: 1rem;
    color: #0a1020;
    box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.22), 0 6px 16px rgba(0, 0, 0, 0.45);
  }

  .who {
    display: flex;
    flex-direction: column;
    min-width: 0;
    line-height: 1.25;
  }

  .name {
    font-weight: 720;
    font-size: 1rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .phase {
    font-size: 0.72rem;
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .tools {
    display: flex;
    gap: 6px;
    flex-shrink: 0;
  }

  .handoff {
    position: absolute;
    inset-inline: 12px;
    top: calc(var(--safe-top) + 58px);
    z-index: 5;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 9px 13px;
    border-radius: 999px;
    background: rgba(9, 15, 30, 0.92);
    border: 1px solid var(--line-strong);
    box-shadow: var(--shadow-lift);
    font-size: 0.82rem;
    font-weight: 620;
    animation: rise-in 220ms ease both;
  }

  .h-dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    flex-shrink: 0;
  }

  /* ── stage ─────────────────────────────────────────────────── */

  .scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    display: flex;
    flex-direction: column;
    justify-content: center;
    justify-content: safe center;
    padding-bottom: 4px;
    -webkit-overflow-scrolling: touch;
  }

  .space-card {
    position: relative;
    border-radius: var(--radius-lg);
    border: 1px solid var(--line-strong);
    box-shadow: var(--inner-top), var(--shadow-lift);
    padding: 14px 15px 12px;
    overflow: hidden;
    isolation: isolate;
  }

  .space-card::before {
    content: "";
    position: absolute;
    inset: -40% -20% 55%;
    z-index: -1;
    background: radial-gradient(
      60% 100% at 20% 0%,
      color-mix(in srgb, var(--band) 34%, transparent),
      transparent 70%
    );
    pointer-events: none;
  }

  .band {
    position: absolute;
    inset-inline: 0;
    top: 0;
    height: 3px;
    background: var(--band);
    box-shadow: 0 0 20px color-mix(in srgb, var(--band) 65%, transparent);
  }

  .space-head {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 12px;
  }

  .glyph {
    display: grid;
    place-items: center;
    width: 46px;
    height: 46px;
    flex-shrink: 0;
    border-radius: 15px;
    background: color-mix(in srgb, var(--band) 22%, rgba(9, 14, 26, 0.9));
    border: 1px solid color-mix(in srgb, var(--band) 45%, transparent);
    color: color-mix(in srgb, var(--band) 60%, #ffffff);
  }

  .titles {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .titles h2 {
    font-size: 1.35rem;
    font-weight: 780;
    letter-spacing: -0.015em;
    line-height: 1.15;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .stamp {
    flex-shrink: 0;
    max-width: 9.5em;
    padding: 5px 10px;
    border-radius: 999px;
    background: var(--panel-soft);
    border: 1px solid var(--line);
    font-size: 0.68rem;
    font-weight: 660;
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .stamp.mine {
    background: var(--accent-soft);
    border-color: var(--line-hot);
    color: var(--accent);
  }

  .meters {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
  }

  .meter {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px 10px;
    border-radius: var(--radius-sm);
    background: rgba(255, 255, 255, 0.035);
    border: 1px solid var(--line);
    min-width: 0;
  }

  .meter strong {
    font-size: 1.05rem;
    font-weight: 700;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .note {
    margin: 0;
    font-size: 0.86rem;
    line-height: 1.5;
    color: var(--muted);
  }

  .warnline {
    margin: 10px 0 0;
    padding: 8px 10px;
    border-radius: var(--radius-sm);
    background: var(--danger-soft);
    border: 1px solid rgba(255, 122, 122, 0.3);
    color: #ffc9c9;
    font-size: 0.78rem;
    font-weight: 620;
  }

  .link {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin-top: 12px;
    padding: 6px 2px;
    border: 0;
    background: none;
    color: var(--ice);
    font: inherit;
    font-size: 0.8rem;
    font-weight: 640;
    cursor: pointer;
  }

  .link:active {
    opacity: 0.7;
  }

  /* ── dock ──────────────────────────────────────────────────── */

  .dock {
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
    gap: 9px;
    padding: 11px 0 calc(9px + var(--safe-bottom));
    border-top: 1px solid var(--line);
    background: linear-gradient(180deg, rgba(4, 6, 14, 0) 0%, rgba(4, 6, 14, 0.86) 24%);
  }

  .gauges {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
  }

  .gauge {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 1px;
    padding: 7px 10px 9px;
    border-radius: var(--radius-sm);
    background: var(--panel-soft);
    border: 1px solid var(--line);
    min-width: 0;
  }

  .gauge strong {
    font-size: 1.14rem;
    font-weight: 740;
    letter-spacing: -0.01em;
    line-height: 1.15;
  }

  .gauge small {
    font-size: 0.74rem;
    font-weight: 600;
    color: var(--muted-2);
  }

  .flash {
    position: absolute;
    inset-inline-end: 7px;
    top: 6px;
    font-size: 0.7rem;
    font-weight: 760;
    color: var(--ok);
    animation: rise-in 200ms ease both;
  }

  .flash.down {
    color: var(--danger);
  }

  .fuel-bar {
    display: block;
    height: 3px;
    margin-top: 3px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.1);
    overflow: hidden;
  }

  .fuel-bar i {
    display: block;
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, var(--ice), var(--ok));
    transition: width 260ms ease;
  }

  .roll-row {
    display: flex;
    align-items: stretch;
    gap: 8px;
  }

  .tray {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    width: 96px;
    flex-shrink: 0;
    padding: 7px 6px;
    border-radius: var(--radius);
    background: var(--panel-soft);
    border: 1px solid var(--line);
  }

  .tray.live {
    border-color: var(--line-hot);
    box-shadow: 0 0 0 1px rgba(255, 182, 72, 0.14), 0 0 22px rgba(255, 182, 72, 0.12);
  }

  .tray-label {
    font-size: 0.62rem;
    font-weight: 660;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--muted);
    white-space: nowrap;
  }

  .cta {
    flex: 1;
    min-height: var(--tap);
    font-size: 1rem;
    letter-spacing: 0.01em;
  }

  .waiting {
    flex: 1;
    display: grid;
    place-items: center;
    min-height: var(--tap);
    border-radius: var(--radius);
    border: 1px dashed var(--line-strong);
    color: var(--muted);
    font-size: 0.85rem;
    font-weight: 620;
  }

  .chips {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 5px;
  }

  .chip-btn {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    min-height: 54px;
    padding: 6px 2px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--line);
    background: var(--panel-soft);
    color: var(--muted);
    font: inherit;
    font-size: 0.62rem;
    font-weight: 640;
    line-height: 1.15;
    cursor: pointer;
    transition: transform 120ms ease, background-color 140ms ease, color 140ms ease;
    -webkit-tap-highlight-color: transparent;
  }

  .chip-btn span {
    max-width: 100%;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .chip-btn:active:not(:disabled) {
    transform: scale(0.95);
    background: var(--panel-raised);
    color: var(--text);
  }

  .chip-btn:disabled {
    opacity: 0.4;
    cursor: default;
  }

  .chip-btn.icon-only {
    gap: 0;
  }

  /* ── decision sheets ───────────────────────────────────────── */

  .destinations {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .dest {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: var(--tap);
    padding: 11px 13px;
    border-radius: var(--radius);
    border: 1px solid var(--line-strong);
    background: rgba(255, 255, 255, 0.04);
    color: var(--text);
    font: inherit;
    text-align: start;
    cursor: pointer;
  }

  .dest:active {
    transform: scale(0.985);
    background: var(--panel-raised);
  }

  .dest-body {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
    flex: 1;
  }

  .dest-name {
    font-weight: 660;
    font-size: 0.94rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .dest-meta {
    font-size: 0.74rem;
    color: var(--muted);
  }

  .foot-row {
    display: flex;
    gap: 8px;
    margin-top: 4px;
  }

  .foot-row .btn {
    flex: 1;
  }

  .debt {
    display: flex;
    flex-direction: column;
    gap: 1px;
    border-radius: var(--radius);
    border: 1px solid var(--line-strong);
    background: var(--danger-soft);
    overflow: hidden;
  }

  .debt-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
    padding: 10px 13px;
    border-bottom: 1px solid rgba(255, 122, 122, 0.16);
  }

  .debt-row:last-child {
    border-bottom: 0;
  }

  .debt-row .k {
    font-size: 0.8rem;
    color: var(--muted);
  }

  .debt-row .v {
    font-weight: 700;
  }

  .hint {
    margin: 0;
    font-size: 0.82rem;
    line-height: 1.5;
    color: var(--muted);
  }

  .sell-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-height: 40dvh;
    margin: 0;
    padding: 0;
    list-style: none;
    overflow-y: auto;
  }

  .sell-list li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    min-height: var(--tap);
    padding: 7px 9px 7px 13px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--line);
    background: var(--panel-soft);
  }

  .sell {
    flex-shrink: 0;
    min-height: 36px;
    padding: 6px 12px;
    border-radius: 999px;
    border: 1px solid var(--line-hot);
    background: var(--accent-soft);
    color: var(--accent);
    font: inherit;
    font-size: 0.78rem;
    font-weight: 700;
    cursor: pointer;
  }

  .body-text {
    margin: 0;
    font-size: 0.86rem;
    line-height: 1.55;
    color: var(--muted);
  }

  .empty {
    margin: 0;
    padding: 14px;
    border-radius: var(--radius);
    border: 1px dashed var(--line-strong);
    text-align: center;
    font-size: 0.84rem;
    color: var(--muted);
  }

  .flare {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    text-align: center;
  }

  .flare-orb {
    width: 84px;
    height: 84px;
    border-radius: 50%;
    background: radial-gradient(circle at 35% 30%, #fff3cf, var(--accent) 45%, #c06300 100%);
    box-shadow: 0 0 34px rgba(255, 182, 72, 0.55);
    animation: soft-pulse 1.6s ease-in-out infinite;
  }

  .dice-line {
    display: flex;
    justify-content: center;
    gap: 10px;
    font-size: 1.6rem;
    font-weight: 780;
    letter-spacing: 0.02em;
  }

  .tank {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .tank-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    font-size: 0.82rem;
    color: var(--muted);
  }

  .bar {
    height: 8px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.09);
    overflow: hidden;
  }

  .bar span {
    display: block;
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, var(--ice), var(--ok));
    transition: width 240ms ease;
  }

  .quick {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 6px;
  }

  /* ── overlays ──────────────────────────────────────────────── */

  .toast {
    position: fixed;
    left: 50%;
    bottom: calc(var(--safe-bottom) + 96px);
    transform: translateX(-50%);
    z-index: 45;
    max-width: min(92vw, 420px);
    padding: 10px 16px;
    border-radius: 999px;
    background: rgba(9, 15, 30, 0.94);
    border: 1px solid var(--line-strong);
    box-shadow: var(--shadow-lift);
    font-size: 0.82rem;
    font-weight: 620;
    text-align: center;
    animation: rise-in 200ms ease both;
  }

  .overlay {
    position: fixed;
    inset: 0;
    z-index: 60;
    display: grid;
    place-items: center;
    padding: 20px;
    background: rgba(2, 4, 10, 0.86);
    backdrop-filter: blur(6px);
    animation: fade-in 260ms ease both;
  }

  .game-over {
    width: min(100%, 400px);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    padding: 26px 20px;
    border-radius: var(--radius-xl);
    border: 1px solid var(--line-hot);
    background: linear-gradient(170deg, rgba(28, 38, 62, 0.97), rgba(8, 12, 22, 0.98));
    border-radius: var(--radius-xl);
    box-shadow: var(--shadow-deep);
    text-align: center;
  }

  .crown {
    width: 64px;
    height: 64px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: var(--accent-soft);
    border: 1px solid var(--line-hot);
    color: var(--accent);
  }

  .game-over h2 {
    font-size: 1.5rem;
    font-weight: 800;
    letter-spacing: -0.02em;
  }

  .final {
    font-size: 0.9rem;
    color: var(--muted);
    line-height: 1.6;
  }

  @keyframes fade-in {
    from {
      opacity: 0;
    }
  }

  /* ── landscape phones ──────────────────────────────────────── */

  @media (orientation: landscape) and (max-height: 560px) {
    .game {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 330px;
      grid-template-rows: auto minmax(0, 1fr);
      grid-template-areas:
        "top dock"
        "stage dock";
      column-gap: 12px;
      height: 100dvh;
    }

    .top {
      grid-area: top;
      padding-bottom: 4px;
    }

    .handoff {
      top: calc(var(--safe-top) + 50px);
      inset-inline-end: calc(12px + 342px);
    }

    .scroll {
      grid-area: stage;
    }

    .dock {
      grid-area: dock;
      border-top: 0;
      border-inline-start: 1px solid var(--line);
      padding-inline-start: 12px;
      padding-bottom: calc(6px + var(--safe-bottom));
      justify-content: center;
      background: none;
    }

    .space-card {
      padding: 12px 13px 10px;
    }

    .titles h2 {
      font-size: 1.15rem;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .handoff,
    .flash,
    .toast,
    .overlay,
    .flare-orb {
      animation: none;
    }

    .fuel-bar i,
    .bar span,
    .chip-btn {
      transition: none;
    }
  }
</style>
