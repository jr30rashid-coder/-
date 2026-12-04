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
  background: 0x9db5b1,
  fogColor: 0x91a7a3,
  fogDensity: 0.0115,
  exposure: 1.08,
  bloom: {
    strength: 0.58,
    radius: 0.62,
    threshold: 0.82
  },
  camera: {
    fov: 44,
    near: 0.1,
    far: 520,
    gameplayPosition: [78, 62, 102] as const,
    gameplayTarget: [0, 2, 0] as const,
    shots: [
      { position: [84, 35, 48], target: [72, 5, 0], duration: 1.25 },
      { position: [30, 19, 62], target: [-8, 2, 0], duration: 1.25 },
      { position: [-80, 22, 42], target: [-79, 5, 0], duration: 1.15 },
      { position: [78, 62, 102], target: [0, 2, 0], duration: 1.35 }
    ] satisfies readonly CameraShot[]
  },
  sun: {
    color: 0xffdfb0,
    intensity: 3.3,
    position: [-72, 105, 48] as const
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
