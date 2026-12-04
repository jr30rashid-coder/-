import type { GameModeId, SpellId } from "./config/balance";
import type { EngineSnapshot } from "./engine/Engine";
import type { MonsterArchetype } from "./entities/poseMath";

export interface Stage3TestHarness {
  advance: (seconds: number) => void;
  selectMode: (mode: GameModeId) => void;
  setBot: (enabled: boolean) => void;
  summon: (archetype: MonsterArchetype) => boolean;
  cast: (spellId: SpellId, worldX?: number, worldZ?: number) => boolean;
}

declare global {
  interface Window {
    __RTD3D__?: EngineSnapshot;
    __RTD3D_CAPTURE__?: () => string;
    __RTD3D_STAGE3__?: Stage3TestHarness;
  }

  interface Navigator {
    deviceMemory?: number;
  }
}

export {};
