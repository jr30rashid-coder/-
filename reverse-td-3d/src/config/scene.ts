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
    gameplayTarget: [26, 6, -2] as const,
    shots: [
      { position: [42, 22, 32], target: [72, 9, -2], duration: 1.25 },
      { position: [8, 17, 42], target: [-14, 3, -4], duration: 1.25 },
      { position: [-58, 15, 26], target: [-80, 6, 4], duration: 1.15 },
      { position: [-46, 38, 68], target: [26, 6, -2], duration: 1.35 }
    ] satisfies readonly CameraShot[]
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
