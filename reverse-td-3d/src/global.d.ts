import type { GameModeId, SpellId } from "./config/balance";
import type { EngineSnapshot } from "./engine/Engine";
import type { MonsterArchetype } from "./entities/poseMath";
import type { SaveDataV2 } from "./save/SaveStore";

export interface Stage4TestHarness {
  advance: (seconds: number) => void;
  selectMode: (mode: GameModeId) => void;
  setBot: (enabled: boolean) => void;
  summon: (archetype: MonsterArchetype) => boolean;
  cast: (spellId: SpellId, worldX?: number, worldZ?: number) => boolean;
  render: () => void;
  getSave: () => Readonly<SaveDataV2>;
}

declare global {
  interface Window {
    __RTD3D__?: EngineSnapshot;
    __RTD3D_CAPTURE__?: () => string;
    __RTD3D_STAGE3__?: Stage4TestHarness;
    __RTD3D_STAGE4__?: Stage4TestHarness;
  }

  interface Navigator {
    deviceMemory?: number;
  }
}

export {};
