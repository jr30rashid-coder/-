<script lang="ts">
  import type { GameState } from "../engine/types";
  import { currentPlayer } from "../engine/turn";
  import { n, setLang, t, ui } from "./lang.svelte";
  import { PLAYER_COLORS } from "./colors";

  let {
    saved = null,
    onstart,
    onresume,
    oninstall = null,
  }: {
    saved?: GameState | null;
    onstart: (names: string[]) => void;
    onresume: () => void;
    oninstall?: (() => void) | null;
  } = $props();

  let seats = $state(2);
  let names = $state<string[]>(Array.from({ length: 6 }, () => ""));

  function start(): void {
    const picked = names.slice(0, seats).map((name, index) => name.trim() || label(index));
    onstart(picked);
  }

  function label(index: number): string {
    return t("setup.name", { n: index + 1 });
  }
</script>

<div class="setup">
  <div class="scroll">
    <header class="hero">
      <div class="orb" aria-hidden="true">
        <span class="planet"></span>
        <span class="ring"></span>
      </div>
      <h1>{t("app.title")}</h1>
      <p class="tagline">{t("app.tagline")}</p>
      <div class="meta">
        <span class="chip">{t("setup.rules")}</span>
        <span class="chip">{t("setup.offline")}</span>
      </div>
    </header>

    {#if saved}
      {@const current = currentPlayer(saved)}
      <button class="resume" type="button" onclick={onresume}>
        <span class="resume-icon" aria-hidden="true">▶</span>
        <span class="resume-text">
          <strong>{t("setup.resume")}</strong>
          <span>{t("setup.resumeMeta", { name: current.name, credits: n(current.credits) })}</span>
        </span>
      </button>
    {/if}

    <section class="card">
      <h2>{t("setup.title")}</h2>
      <p class="sub">{t("setup.subtitle")}</p>

      <div class="seats" role="group" aria-label={t("setup.players")}>
        {#each [2, 3, 4, 5, 6] as count (count)}
          <button
            type="button"
            class="seat"
            class:on={seats === count}
            aria-pressed={seats === count}
            onclick={() => (seats = count)}
          >
            <span class="num">{n(count)}</span>
          </button>
        {/each}
      </div>

      <ul class="fields">
        {#each Array(seats) as _, index (index)}
          <li>
            <label class="field">
              <span class="dot" style="background: {PLAYER_COLORS[index % PLAYER_COLORS.length]}"></span>
              <input
                type="text"
                inputmode="text"
                maxlength="14"
                autocomplete="off"
                enterkeyhint="next"
                placeholder={label(index)}
                aria-label={label(index)}
                bind:value={names[index]}
              />
            </label>
          </li>
        {/each}
      </ul>

      <p class="how">{t("setup.how")}</p>

      <button class="btn btn--primary btn--block start" type="button" onclick={start}>
        {t("setup.start")}
      </button>
    </section>

    <div class="foot">
      {#if oninstall}
        <button class="btn btn--ghost" type="button" onclick={oninstall}>
          {t("setup.install")}
        </button>
      {/if}
      <button
        class="btn btn--ghost"
        type="button"
        onclick={() => setLang(ui.lang === "ar" ? "en" : "ar")}
      >
        {ui.lang === "ar" ? "English" : "العربية"}
      </button>
    </div>
  </div>
</div>

<style>
  .setup {
    height: 100%;
    overflow: hidden;
    display: flex;
    justify-content: center;
  }

  .scroll {
    width: min(100%, 560px);
    height: 100%;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: calc(18px + var(--safe-top)) 18px calc(24px + var(--safe-bottom));
    padding-inline: max(18px, var(--safe-left)) max(18px, var(--safe-right));
  }

  .hero {
    text-align: center;
    padding: 8px 0 18px;
  }

  .orb {
    position: relative;
    width: 108px;
    height: 108px;
    margin: 0 auto 14px;
    display: grid;
    place-items: center;
  }

  .planet {
    width: 76px;
    height: 76px;
    border-radius: 50%;
    background: radial-gradient(circle at 32% 28%, #ffe0a1, #ffb02e 42%, #b4611a 78%, #5a2d0d);
    box-shadow: 0 0 46px rgba(255, 176, 46, 0.42), inset -10px -12px 22px rgba(0, 0, 0, 0.45);
  }

  .ring {
    position: absolute;
    width: 104px;
    height: 34px;
    border-radius: 50%;
    border: 2px solid rgba(140, 200, 255, 0.55);
    transform: rotate(-18deg);
    box-shadow: 0 0 18px rgba(90, 200, 250, 0.25);
  }

  h1 {
    font-size: clamp(1.9rem, 7vw, 2.4rem);
    font-weight: 800;
    letter-spacing: -0.02em;
    line-height: 1.1;
  }

  .tagline {
    margin-top: 6px;
    color: var(--muted);
    font-size: 0.94rem;
    line-height: 1.5;
  }

  .meta {
    margin-top: 12px;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    justify-content: center;
  }

  .resume {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 12px;
    text-align: start;
    padding: 12px 14px;
    margin-bottom: 12px;
    border-radius: var(--radius);
    border: 1px solid rgba(255, 176, 46, 0.45);
    background: linear-gradient(120deg, rgba(255, 176, 46, 0.18), rgba(255, 176, 46, 0.04));
    color: var(--text);
    min-height: 64px;
  }

  .resume-icon {
    width: 38px;
    height: 38px;
    flex: 0 0 auto;
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: var(--accent);
    color: var(--accent-ink);
    font-size: 0.9rem;
  }

  .resume-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    font-size: 0.82rem;
    color: var(--muted);
  }

  .resume-text strong {
    font-size: 1rem;
    color: var(--text);
  }

  .card {
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    padding: 18px;
    box-shadow: var(--shadow);
  }

  h2 {
    font-size: 1.12rem;
    font-weight: 750;
  }

  .sub {
    margin-top: 4px;
    font-size: 0.85rem;
    color: var(--muted);
    line-height: 1.5;
  }

  .seats {
    display: flex;
    gap: 8px;
    margin: 16px 0 12px;
  }

  .seat {
    flex: 1;
    min-height: var(--tap);
    border-radius: 12px;
    border: 1px solid var(--line);
    background: var(--panel-soft);
    color: var(--muted);
    font-size: 1rem;
    font-weight: 700;
  }

  .seat.on {
    border-color: var(--accent);
    color: var(--accent);
    background: var(--accent-soft);
  }

  .fields {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .field {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 12px;
    min-height: 50px;
    border-radius: 13px;
    border: 1px solid var(--line);
    background: rgba(0, 0, 0, 0.22);
  }

  .field:focus-within {
    border-color: var(--line-strong);
    background: rgba(90, 200, 250, 0.06);
  }

  .dot {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    flex: 0 0 auto;
  }

  input {
    flex: 1;
    min-width: 0;
    border: 0;
    background: transparent;
    color: var(--text);
    /* 16px stops iOS from zooming the viewport on focus. */
    font-size: 16px;
    padding: 12px 0;
    outline: none;
    font-family: inherit;
  }

  input::placeholder {
    color: var(--muted-2);
  }

  .how {
    margin: 14px 0 16px;
    font-size: 0.78rem;
    line-height: 1.55;
    color: var(--muted-2);
  }

  .start {
    min-height: 54px;
    font-size: 1.05rem;
  }

  .foot {
    display: flex;
    gap: 10px;
    justify-content: center;
    margin-top: 14px;
    flex-wrap: wrap;
  }

</style>
