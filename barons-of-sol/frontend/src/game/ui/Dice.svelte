<script lang="ts">
  import type { Dice } from "../engine/types";

  let {
    value,
    rolling = false,
    compact = false,
  }: { value: Dice | null; rolling?: boolean; compact?: boolean } = $props();

  const PIPS: Record<number, number[]> = {
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8],
  };

  function pips(face: number | undefined): number[] {
    return PIPS[face ?? 1] ?? PIPS[1];
  }
</script>

<div class="dice" class:compact class:rolling aria-hidden="true">
  {#each [value?.[0], value?.[1]] as face, index (index)}
    <div class="die" class:tumble={rolling} style="--delay: {index * 70}ms">
      <div class="pips">
        {#each Array(9) as _, cell (cell)}
          <span class="pip" class:on={pips(face).includes(cell)}></span>
        {/each}
      </div>
    </div>
  {/each}
</div>

<style>
  .dice {
    display: flex;
    gap: 0.5rem;
  }

  .die {
    width: 44px;
    height: 44px;
    border-radius: 12px;
    background: linear-gradient(160deg, #fdfdff, #c9d3e8);
    box-shadow: inset 0 -3px 0 rgba(20, 30, 55, 0.18), 0 6px 16px rgba(0, 0, 0, 0.35);
    padding: 7px;
    display: grid;
    place-items: center;
  }

  .compact .die {
    width: 34px;
    height: 34px;
    padding: 5px;
    border-radius: 10px;
  }

  .pips {
    width: 100%;
    height: 100%;
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    grid-template-rows: repeat(3, 1fr);
    gap: 1px;
    direction: ltr;
  }

  .pip {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #131a2c;
    place-self: center;
    opacity: 0;
    transform: scale(0.6);
  }

  .compact .pip {
    width: 5px;
    height: 5px;
  }

  .pip.on {
    opacity: 1;
    transform: scale(1);
    transition: opacity 140ms ease, transform 160ms ease;
  }

  .tumble {
    animation: tumble 520ms cubic-bezier(0.3, 0.9, 0.3, 1) both;
    animation-delay: var(--delay);
  }

  @keyframes tumble {
    0% {
      transform: translateY(-14px) rotate(-24deg) scale(0.92);
      opacity: 0.4;
    }
    60% {
      transform: translateY(2px) rotate(6deg) scale(1.02);
      opacity: 1;
    }
    100% {
      transform: translateY(0) rotate(0deg) scale(1);
      opacity: 1;
    }
  }
</style>
