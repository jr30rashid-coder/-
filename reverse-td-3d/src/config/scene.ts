import type { FocusPreset } from "../entities/poseMath";

export type QualityLevel = "low" | "medium" | "high";
export type QualityChoice = QualityLevel | "auto";

export interface QualitySettings {
  level: QualityLevel;
  pixelRatio: number;
  terrainSegments: number;
  grassInstances: number;
  treeInstances: number;
  shadowMapSize: number;
  bloom: boolean;
  smaa: boolean;
}

export interface CameraShot {
  position: readonly [number, number, number];
  target: readonly [number, number, number];
  duration: number;
}

export interface CameraViewpoint {
  position: readonly [number, number, number];
  target: readonly [number, number, number];
}

export const sceneConfig = {
  seed: 741_932,
  background: 0xb7cad0,
  fogColor: 0xc8d4cc,
  fogDensity: 0.0026,
  exposure: 1.06,
  bloom: {
    strength: 0.45,
    radius: 0.52,
    threshold: 1.65
  },
  camera: {
    fov: 44,
    near: 0.1,
    far: 620,
    gameplayPosition: [-46, 38, 68] as const,
    gameplayTarget: [14, 6, -2] as const,
    shots: [
      { position: [38, 22, 34], target: [70, 10, -2], duration: 1.25 },
      { position: [4, 17, 38], target: [16, 6, -2], duration: 1.25 },
      { position: [-54, 14, 28], target: [-68, 6, 4], duration: 1.15 },
      { position: [-46, 38, 68], target: [14, 6, -2], duration: 1.35 }
    ] satisfies readonly CameraShot[],
    focusPresets: {
      overview: { position: [-42, 36, 64], target: [12, 6, -2] },
      portal: { position: [-57, 10.5, 13], target: [-80, 7.2, 4] },
      monsters: { position: [-24, 7.8, 7.5], target: [-43, 3.2, -3.5] },
      towers: { position: [-10, 21, 36], target: [8, 6.2, -3] },
      paladins: { position: [19, 7.8, 8.5], target: [35, 3.0, -2.5] },
      castle: { position: [33, 22, 32], target: [68, 10.5, -2] }
    } satisfies Record<FocusPreset, CameraViewpoint>
  },
  sun: {
    color: 0xffe2b5,
    intensity: 3.4,
    position: [-65, 96, 68] as const
  }
} as const;

const qualityPresets: Record<QualityLevel, Omit<QualitySettings, "level">> = {
  low: {
    pixelRatio: 1,
    terrainSegments: 80,
    grassInstances: 350,
    treeInstances: 48,
    shadowMapSize: 1024,
    bloom: true,
    smaa: false
  },
  medium: {
    pixelRatio: 1.5,
    terrainSegments: 128,
    grassInstances: 1000,
    treeInstances: 90,
    shadowMapSize: 2048,
    bloom: true,
    smaa: true
  },
  high: {
    pixelRatio: 2,
    terrainSegments: 192,
    grassInstances: 2000,
    treeInstances: 150,
    shadowMapSize: 2048,
    bloom: true,
    smaa: true
  }
};

export function getQualitySettings(level: QualityLevel, deviceRatio = 1): QualitySettings {
  const preset = qualityPresets[level];
  return {
    level,
    ...preset,
    pixelRatio: Math.min(deviceRatio, preset.pixelRatio)
  };
}

export function detectQuality(
  navigatorLike: Pick<Navigator, "hardwareConcurrency"> & { deviceMemory?: number | undefined }
): QualityLevel {
  const memory = navigatorLike.deviceMemory ?? 4;
  const cores = navigatorLike.hardwareConcurrency || 4;
  if (memory <= 2 || cores <= 2) return "low";
  if (memory <= 4 || cores <= 4) return "medium";
  return "high";
}

export function resolveQuality(
  choice: QualityChoice,
  navigatorLike: Pick<Navigator, "hardwareConcurrency"> & { deviceMemory?: number | undefined }
): QualityLevel {
  return choice === "auto" ? detectQuality(navigatorLike) : choice;
}
