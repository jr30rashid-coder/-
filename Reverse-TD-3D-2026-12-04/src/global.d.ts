import type { EngineSnapshot } from "./engine/Engine";

declare global {
  interface Window {
    __RTD3D__?: EngineSnapshot;
    __RTD3D_CAPTURE__?: () => string;
  }

  interface Navigator {
    deviceMemory?: number;
  }
}

export {};
