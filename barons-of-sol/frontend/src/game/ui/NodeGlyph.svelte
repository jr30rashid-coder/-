<script lang="ts">
  import type { NodeKind } from "../board";

  let { kind, size = 22, color = "currentColor" }: { kind: NodeKind; size?: number; color?: string } =
    $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke={color}
  stroke-width="1.7"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
  focusable="false"
>
  {#if kind === "body"}
    <circle cx="12" cy="12" r="6.2" fill={color} fill-opacity="0.22" />
    <circle cx="12" cy="12" r="6.2" />
    <circle cx="9.6" cy="10" r="1.5" fill={color} stroke="none" />
  {:else if kind === "dock"}
    <path d="M4 9h16l-2.4 5.2H6.4Z" />
    <path d="M8 14.2V18M16 14.2V18M6.5 18h11" />
    <path d="M12 4v5" />
  {:else if kind === "lab"}
    <path d="M9.5 3.5h5" />
    <path d="M10.5 3.5v5.2L5.8 17a2 2 0 0 0 1.7 3h9a2 2 0 0 0 1.7-3l-4.7-8.3V3.5" />
    <path d="M8.2 14.6h7.6" />
  {:else if kind === "station"}
    <path d="M12 3.4 19 7.4v8.2l-7 4-7-4V7.4Z" />
    <circle cx="12" cy="11.6" r="2.1" />
  {:else if kind === "space"}
    <path d="M3.5 12h17" stroke-dasharray="2.5 3.5" />
    <circle cx="6" cy="12" r="1.4" fill={color} stroke="none" />
    <circle cx="18" cy="12" r="1.4" fill={color} stroke="none" />
  {:else}
    <circle cx="12" cy="12" r="2.2" />
    <path d="M12 3.6a8.4 8.4 0 1 1-8.4 8.4" />
    <path d="M12 7.2a5 5 0 1 1-5 5" />
  {/if}
</svg>
