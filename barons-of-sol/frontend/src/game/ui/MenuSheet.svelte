<script lang="ts">
  import { setLang, t, ui } from "./lang.svelte";

  let {
    onnewgame,
    oninstall = null,
    installable = false,
  }: {
    onnewgame: () => void;
    oninstall?: (() => void) | null;
    installable?: boolean;
  } = $props();

  let confirmNew = $state(false);

  function choose(lang: "en" | "ar"): void {
    setLang(lang);
  }
</script>

<section class="block">
  <h3>{t("menu.language")}</h3>
  <div class="segment" role="group" aria-label={t("menu.language")}>
    <button type="button" class:on={ui.lang === "en"} onclick={() => choose("en")}>English</button>
    <button type="button" class:on={ui.lang === "ar"} onclick={() => choose("ar")}>العربية</button>
  </div>
</section>

<section class="block">
  <h3>{t("menu.install")}</h3>
  {#if installable && oninstall}
    <button class="btn btn--block" type="button" onclick={oninstall}>{t("btn.install")}</button>
  {:else}
    <p class="hint">{t("menu.installHint")}</p>
  {/if}
</section>

<section class="block">
  <details>
    <summary>{t("menu.rules")}</summary>
    <ol>
      <li>{t("rules.p1")}</li>
      <li>{t("rules.p2")}</li>
      <li>{t("rules.p3")}</li>
      <li>{t("rules.p4")}</li>
      <li>{t("rules.p5")}</li>
      <li>{t("rules.p6")}</li>
      <li>{t("rules.p7")}</li>
    </ol>
  </details>
</section>

<section class="block">
  <h3>{t("menu.about")}</h3>
  <p class="hint">{t("menu.aboutBody")}</p>
</section>

<section class="block">
  {#if confirmNew}
    <p class="warn">{t("menu.newGameConfirm")}</p>
    <div class="row">
      <button class="btn btn--danger" type="button" onclick={onnewgame}>
        {t("btn.newGame")}
      </button>
      <button class="btn btn--ghost" type="button" onclick={() => (confirmNew = false)}>
        {t("btn.back")}
      </button>
    </div>
  {:else}
    <button class="btn btn--ghost btn--block" type="button" onclick={() => (confirmNew = true)}>
      {t("menu.newGame")}
    </button>
  {/if}
</section>

<style>
  .block {
    padding: 12px 0;
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  }

  .block:last-child {
    border-bottom: 0;
  }

  h3 {
    font-size: 0.8rem;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--muted-2);
    margin-bottom: 8px;
  }

  .segment {
    display: flex;
    gap: 6px;
    padding: 4px;
    border-radius: 12px;
    background: rgba(0, 0, 0, 0.3);
    border: 1px solid var(--line);
  }

  .segment button {
    flex: 1;
    min-height: 42px;
    border-radius: 9px;
    color: var(--muted);
    font-weight: 600;
  }

  .segment button.on {
    background: var(--accent);
    color: var(--accent-ink);
  }

  summary {
    cursor: pointer;
    font-size: 0.9rem;
    font-weight: 650;
    padding: 6px 0;
    list-style: none;
  }

  summary::-webkit-details-marker {
    display: none;
  }

  summary::before {
    content: "＋";
    margin-inline-end: 8px;
    color: var(--accent);
  }

  details[open] summary::before {
    content: "－";
  }

  ol {
    margin: 8px 0 0;
    padding-inline-start: 20px;
    display: flex;
    flex-direction: column;
    gap: 7px;
    font-size: 0.8rem;
    line-height: 1.6;
    color: var(--muted);
  }

  .hint {
    font-size: 0.8rem;
    color: var(--muted);
    line-height: 1.55;
  }

  .warn {
    font-size: 0.84rem;
    color: #ffd7c9;
    margin-bottom: 10px;
  }

  .row {
    display: flex;
    gap: 8px;
  }
</style>
