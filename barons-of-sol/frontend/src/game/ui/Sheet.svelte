<script lang="ts">
  import type { Snippet } from "svelte";
  import { t } from "./lang.svelte";

  let {
    title = "",
    subtitle = "",
    blocking = false,
    wide = false,
    onclose,
    children,
    footer,
  }: {
    title?: string;
    subtitle?: string;
    blocking?: boolean;
    wide?: boolean;
    onclose?: () => void;
    children: Snippet;
    footer?: Snippet;
  } = $props();

  function close(): void {
    if (!blocking) onclose?.();
  }

  function onkeydown(event: KeyboardEvent): void {
    if (event.key === "Escape") close();
  }
</script>

<svelte:window onkeydown={onkeydown} />

<div class="wrap">
  <button
    class="scrim"
    class:blocking
    type="button"
    tabindex="-1"
    aria-label={t("btn.close")}
    onclick={close}
  ></button>

  <dialog open class="sheet" class:wide aria-label={title || t("app.title")}>
    {#if !blocking}
      <div class="grab" aria-hidden="true"></div>
    {/if}
    <header class="head">
      <div class="titles">
        {#if title}<h2>{title}</h2>{/if}
        {#if subtitle}<p class="sub">{subtitle}</p>{/if}
      </div>
      {#if !blocking}
        <button class="close" type="button" aria-label={t("btn.close")} onclick={close}>
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
          </svg>
        </button>
      {/if}
    </header>

    <div class="body">
      {@render children()}
    </div>

    {#if footer}
      <footer class="foot">
        {@render footer()}
      </footer>
    {/if}
  </dialog>
</div>

<style>
  .wrap {
    position: fixed;
    inset: 0;
    z-index: 40;
    display: flex;
    align-items: flex-end;
    justify-content: center;
  }

  .scrim {
    position: absolute;
    inset: 0;
    width: 100%;
    background: rgba(2, 5, 12, 0.66);
    backdrop-filter: blur(3px);
    animation: fade 200ms ease both;
  }

  .sheet {
    position: relative;
    margin: 0;
    color: var(--text);
    width: min(100%, 560px);
    max-height: 90dvh;
    display: flex;
    flex-direction: column;
    background: linear-gradient(180deg, #131c31, #0c1220 60%);
    border: 1px solid var(--line-strong);
    border-bottom: 0;
    border-radius: var(--radius-lg) var(--radius-lg) 0 0;
    box-shadow: var(--shadow);
    padding: 10px 0 calc(10px + var(--safe-bottom));
    animation: rise 250ms cubic-bezier(0.22, 0.9, 0.3, 1) both;
  }

  .sheet.wide {
    width: min(100%, 720px);
  }

  @media (min-width: 720px) {
    .wrap {
      align-items: center;
    }
    .sheet {
      border-radius: var(--radius-lg);
      border-bottom: 1px solid var(--line-strong);
      padding-bottom: 14px;
    }
  }

  .grab {
    width: 44px;
    height: 5px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.22);
    margin: 0 auto 8px;
  }

  .head {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 4px 18px 10px;
    padding-inline: max(18px, var(--safe-left)) max(18px, var(--safe-right));
  }

  .titles {
    flex: 1;
    min-width: 0;
  }

  h2 {
    font-size: 1.2rem;
    font-weight: 750;
    letter-spacing: -0.01em;
  }

  .sub {
    margin-top: 3px;
    font-size: 0.86rem;
    color: var(--muted);
    line-height: 1.45;
  }

  .close {
    width: 40px;
    height: 40px;
    flex: 0 0 auto;
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: var(--panel-soft);
    color: var(--muted);
  }

  .body {
    overflow-y: auto;
    overscroll-behavior: contain;
    -webkit-overflow-scrolling: touch;
    padding: 4px 18px;
    padding-inline: max(18px, var(--safe-left)) max(18px, var(--safe-right));
  }

  .foot {
    padding: 12px 18px 0;
    padding-inline: max(18px, var(--safe-left)) max(18px, var(--safe-right));
    display: flex;
    gap: 10px;
  }

  @keyframes rise {
    from {
      transform: translateY(28px);
      opacity: 0.4;
    }
    to {
      transform: translateY(0);
      opacity: 1;
    }
  }

  @keyframes fade {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }
</style>
