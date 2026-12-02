<script lang="ts">
  // A small inline icon set: no font, no network, consistent across phones.

  let {
    name,
    size = 20,
    stroke = 1.7,
  }: { name: string; size?: number; stroke?: number } = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width={stroke}
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
  focusable="false"
>
  {#if name === "dice"}
    <rect x="3.6" y="3.6" width="16.8" height="16.8" rx="4" />
    <circle cx="8.4" cy="8.4" r="1.2" fill="currentColor" stroke="none" />
    <circle cx="15.6" cy="8.4" r="1.2" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
    <circle cx="8.4" cy="15.6" r="1.2" fill="currentColor" stroke="none" />
    <circle cx="15.6" cy="15.6" r="1.2" fill="currentColor" stroke="none" />
  {:else if name === "fuel"}
    <path d="M12 3.4c3.1 3.6 5.2 6.3 5.2 9a5.2 5.2 0 1 1-10.4 0c0-2.7 2.1-5.4 5.2-9Z" />
    <path d="M9.6 13.6a2.4 2.4 0 0 0 2.4 2.4" />
  {:else if name === "station"}
    <path d="M12 3.2 19.4 7.3v8.4L12 19.8 4.6 15.7V7.3Z" />
    <circle cx="12" cy="11.5" r="2" />
  {:else if name === "deed"}
    <path d="M6 3.6h9.5L19 7.1v13.3H6Z" />
    <path d="M15 3.6v4h4" />
    <path d="M9 12h7M9 15.6h5" />
  {:else if name === "map"}
    <circle cx="12" cy="12" r="8.4" />
    <circle cx="12" cy="12" r="4.4" />
    <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" />
    <path d="M12 3.6v2M12 18.4v2M3.6 12h2M18.4 12h2" />
  {:else if name === "log"}
    <path d="M5 6.5h14M5 12h14M5 17.5h9" />
  {:else if name === "menu"}
    <path d="M4.5 7.5h15M4.5 12h15M4.5 16.5h15" />
  {:else if name === "users"}
    <circle cx="9" cy="9" r="3.2" />
    <path d="M3.6 20c0-3.1 2.4-5.2 5.4-5.2s5.4 2.1 5.4 5.2" />
    <path d="M16 6.4a3 3 0 0 1 0 5.6M17.6 20c0-2.1-.6-3.7-1.8-4.8" />
  {:else if name === "spark"}
    <path d="M12 3.5v4M12 16.5v4M3.5 12h4M16.5 12h4M6 6l2.4 2.4M15.6 15.6 18 18M18 6l-2.4 2.4M8.4 15.6 6 18" />
  {:else if name === "arrow"}
    <path d="M5 12h13M13 6.5 18.5 12 13 17.5" />
  {:else if name === "ship"}
    <path d="M12 3.5 15.6 20 12 17.2 8.4 20Z" />
  {:else if name === "close"}
    <path d="M6 6l12 12M18 6 6 18" />
  {:else}
    <circle cx="12" cy="12" r="8" />
  {/if}
</svg>
