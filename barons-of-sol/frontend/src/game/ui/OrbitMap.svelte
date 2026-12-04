<script lang="ts">
  // The board as an orbit dial.
  //
  // 91 spaces sit in flight order around a ring, coloured by group and ringed
  // by their owner. Tapping anywhere selects the nearest space by angle, which
  // gives every dot a thumb-sized hit area without shrinking the label text.
  // The deed card underneath reads out whatever is selected.

  import { defaultBoard } from "../engine/boardIndex";
  import type { GameState } from "../engine/types";
  import DeedCard from "./DeedCard.svelte";
  import { groupColor, playerColor } from "./colors";
  import { kindLabel, nodeName } from "./labels";
  import { n, t } from "./lang.svelte";

  let {
    game,
    selectedId = null,
    onpick = null,
    compact = false,
  }: {
    game: GameState;
    selectedId?: string | null;
    onpick?: ((nodeId: string) => void) | null;
    compact?: boolean;
  } = $props();

  const nodes = defaultBoard.nodes;
  const N = nodes.length;
  const STEP = 360 / N;
  const SIZE = 340;
  const C = SIZE / 2;
  const R = 128;

  const player = $derived(game.players[game.turnIndex]);
  const here = $derived(defaultBoard.byId.get(player.nodeId));

  let picked = $state<string | null>(null);

  $effect(() => {
    // Follow the ship until the table taps somewhere else.
    void player.nodeId;
    picked = null;
  });

  const activeId = $derived(selectedId ?? picked ?? player.nodeId);

  const legend = $derived(
    Object.entries(defaultBoard.data.groups).map(([id, group]) => {
      const members = nodes.filter((node) => node.deed?.group === id);
      const taken = members.filter((node) => game.deeds[node.id]?.ownerId).length;
      const mine = members.filter((node) => game.deeds[node.id]?.ownerId === player.id).length;
      return { id, group, total: members.length, taken, mine };
    }),
  );

  function xy(index: number, radius = R): { x: number; y: number } {
    const angle = ((-90 + index * STEP) * Math.PI) / 180;
    return { x: C + radius * Math.cos(angle), y: C + radius * Math.sin(angle) };
  }

  function indexOf(nodeId: string): number {
    return nodes.findIndex((node) => node.id === nodeId);
  }

  function ownerDot(nodeId: string): string | null {
    const ownerId = game.deeds[nodeId]?.ownerId;
    if (!ownerId) return null;
    const index = game.players.findIndex((item) => item.id === ownerId);
    return index === -1 ? null : playerColor(index);
  }

  function colorFor(nodeId: string): string {
    const node = defaultBoard.byId.get(nodeId);
    if (!node?.deed) return "var(--muted-2)";
    return groupColor(defaultBoard.data.groups[node.deed.group].color);
  }

  function radiusFor(nodeId: string): number {
    const node = defaultBoard.byId.get(nodeId);
    if (!node) return 1.6;
    if (node.deed) return node.kind === "body" ? 4.4 : 4;
    if (node.kind === "station") return 4.6;
    if (node.kind === "well_orbit" || node.kind === "well_pull") return 1.3;
    if (node.kind === "space") return 1.6;
    return 3;
  }

  function pick(event: MouseEvent): void {
    const svg = event.currentTarget as SVGSVGElement;
    const rect = svg.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const x = ((event.clientX - rect.left) / rect.width) * SIZE;
    const y = ((event.clientY - rect.top) / rect.height) * SIZE;
    const dx = x - C;
    const dy = y - C;
    if (Math.hypot(dx, dy) < 38) return;
    const degrees = (Math.atan2(dy, dx) * 180) / Math.PI;
    let index = Math.round((degrees + 90) / STEP);
    index = ((index % N) + N) % N;
    choose(nodes[index].id);
  }

  function choose(nodeId: string): void {
    picked = nodeId;
    onpick?.(nodeId);
  }

  function step(delta: number): void {
    const current = Math.max(indexOf(activeId), 0);
    choose(nodes[((current + delta) % N + N) % N].id);
  }

  function onkeydown(event: KeyboardEvent): void {
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      event.preventDefault();
      step(1);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      event.preventDefault();
      step(-1);
    } else if (event.key === "Home") {
      event.preventDefault();
      choose(player.nodeId);
    }
  }

  const shipIndex = $derived(indexOf(player.nodeId));
  const shipPoint = $derived(xy(shipIndex, R + 18));
  const selectedPoint = $derived(xy(Math.max(indexOf(activeId), 0)));
  const selectedNode = $derived(defaultBoard.byId.get(activeId) ?? null);
  const selectedOwner = $derived.by(() => {
    const ownerId = game.deeds[activeId]?.ownerId;
    return ownerId ? game.players.find((item) => item.id === ownerId) ?? null : null;
  });
</script>

<div class="map" class:compact>
  <div class="wheel-wrap">
    <svg
      class="wheel"
      viewBox="0 0 {SIZE} {SIZE}"
      role="button"
      tabindex="0"
      aria-label={t("map.aria")}
      onclick={pick}
      onkeydown={onkeydown}
    >
      <defs>
        <radialGradient id="core" cx="50%" cy="45%" r="60%">
          <stop offset="0%" stop-color="rgba(255, 182, 72, 0.16)" />
          <stop offset="70%" stop-color="rgba(10, 16, 30, 0)" />
        </radialGradient>
        <filter id="soft" x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="4" />
        </filter>
      </defs>

      <circle cx={C} cy={C} r={R + 26} fill="url(#core)" />
      <circle cx={C} cy={C} r={R} fill="none" stroke="rgba(150, 180, 240, 0.14)"
        stroke-width="1" stroke-dasharray="2 6" />
      <circle cx={C} cy={C} r={R - 24} fill="none" stroke="rgba(150, 180, 240, 0.07)" />

      <!-- Every space on the route, in flight order. -->
      {#each nodes as node, index (node.id)}
        {@const point = xy(index)}
        {@const owner = ownerDot(node.id)}
        {@const isHere = node.id === player.nodeId}
        <circle
          cx={point.x}
          cy={point.y}
          r={radiusFor(node.id)}
          fill={colorFor(node.id)}
          fill-opacity={node.deed ? 0.92 : 0.5}
          stroke={owner ?? (isHere ? "#fff" : "transparent")}
          stroke-width={owner ? 1.8 : isHere ? 1.4 : 0}
          style={owner ? `filter: drop-shadow(0 0 3px ${owner})` : ""}
        />
        {#if node.kind === "station"}
          <circle cx={point.x} cy={point.y} r={radiusFor(node.id) + 2.4} fill="none"
            stroke="rgba(255, 182, 72, 0.5)" stroke-width="1" />
        {/if}
      {/each}

      <!-- The selected space: a leader and a halo. -->
      <line x1={C} y1={C} x2={selectedPoint.x} y2={selectedPoint.y}
        stroke="rgba(255, 255, 255, 0.18)" stroke-width="1" stroke-dasharray="3 4" />
      <circle cx={selectedPoint.x} cy={selectedPoint.y} r="9" fill="none"
        stroke="rgba(255, 255, 255, 0.5)" stroke-width="1.4" />

      <!-- The ship. -->
      <circle cx={shipPoint.x} cy={shipPoint.y} r="13" fill={playerColor(game.turnIndex)}
        opacity="0.22" filter="url(#soft)" />
      <circle cx={shipPoint.x} cy={shipPoint.y} r="9" fill={playerColor(game.turnIndex)}
        stroke="rgba(255, 255, 255, 0.9)" stroke-width="1.6" />
      <text x={shipPoint.x} y={shipPoint.y + 3.2} text-anchor="middle" font-size="9"
        font-weight="800" fill="#0b0f18">
        {player.name.slice(0, 1)}
      </text>

      <!-- Compass marks, so the dial reads as a chart. -->
      <g fill="rgba(150, 180, 240, 0.45)" font-size="7" font-family="ui-monospace, monospace">
        <text x={C} y="14" text-anchor="middle">0°</text>
        <text x={SIZE - 10} y={C + 2} text-anchor="middle">90°</text>
        <text x={C} y={SIZE - 6} text-anchor="middle">180°</text>
        <text x="12" y={C + 2} text-anchor="middle">270°</text>
      </g>
    </svg>

    <div class="readout">
      <span class="micro">{selectedOwner ? selectedOwner.name : t("map.tap")}</span>
      <strong>{nodeName(activeId)}</strong>
      <span class="kind">{kindLabel(selectedNode?.kind ?? "space")}</span>
    </div>
  </div>

  {#if !compact}
  <div class="legend" aria-label={t("map.legend")}>
    {#each legend as item (item.id)}
      <span class="legend-item" class:mine={item.mine > 0}>
        <span class="dot" style="background: {groupColor(item.group.color)}"></span>
        <span class="name">{item.group.name}</span>
        <span class="count num">{n(item.taken)}/{n(item.total)}</span>
      </span>
    {/each}
  </div>

  {/if}

  {#if !compact}
    <div class="detail">
      <DeedCard game={game} nodeId={activeId} />
    </div>
  {/if}
</div>

<style>
  .map {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .wheel-wrap {
    position: relative;
    width: 100%;
    display: grid;
    place-items: center;
  }

  .wheel {
    width: min(100%, 360px);
    height: auto;
    display: block;
    touch-action: manipulation;
  }

  /* On the play screen the dial is the stage: it takes whatever height the
     dock and the info bar leave and shrinks to fit a short phone. */
  .map.compact {
    flex: 1;
    min-height: 0;
    gap: 0;
  }

  .compact .wheel-wrap {
    flex: 1;
    min-height: 0;
  }

  .compact .wheel {
    width: 100%;
    height: 100%;
    max-width: 420px;
    max-height: 100%;
  }

  .readout {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1px;
    pointer-events: none;
    text-align: center;
    padding: 0 22%;
  }

  .readout strong {
    font-size: 0.95rem;
    font-weight: 740;
    line-height: 1.15;
  }

  .readout .kind {
    font-size: 0.62rem;
    color: var(--muted-2);
  }

  .legend {
    display: flex;
    gap: 6px;
    overflow-x: auto;
    scrollbar-width: none;
    padding-bottom: 2px;
  }

  .legend::-webkit-scrollbar {
    display: none;
  }

  .legend-item {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 4px 8px;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: rgba(255, 255, 255, 0.03);
    font-size: 0.68rem;
    color: var(--muted);
  }

  .legend-item.mine {
    border-color: rgba(255, 182, 72, 0.42);
    color: var(--accent);
  }

  .dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
  }

  .count {
    font-size: 0.64rem;
    opacity: 0.8;
  }

  .detail {
    padding-bottom: 4px;
  }
</style>
