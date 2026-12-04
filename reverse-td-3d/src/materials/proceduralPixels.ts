export type MaterialId = "stone" | "volcanic" | "grass" | "snow" | "sand" | "metal" | "wood" | "dirt" | "lava";

export type MapKind = "albedo" | "height" | "roughness";

export interface MaterialDefinition {
  id: MaterialId;
  seed: number;
  base: readonly [number, number, number];
  accent: readonly [number, number, number];
  baseRoughness: number;
  roughnessVariation: number;
  heightStrength: number;
}

export const MATERIAL_DEFINITIONS: readonly MaterialDefinition[] = [
  {
    id: "stone",
    seed: 11,
    base: [112, 121, 116],
    accent: [64, 72, 69],
    baseRoughness: 0.86,
    roughnessVariation: 0.13,
    heightStrength: 0.8
  },
  {
    id: "volcanic",
    seed: 29,
    base: [50, 48, 47],
    accent: [17, 18, 20],
    baseRoughness: 0.94,
    roughnessVariation: 0.07,
    heightStrength: 1
  },
  {
    id: "grass",
    seed: 47,
    base: [72, 102, 50],
    accent: [37, 65, 36],
    baseRoughness: 0.96,
    roughnessVariation: 0.05,
    heightStrength: 0.45
  },
  {
    id: "snow",
    seed: 83,
    base: [224, 235, 235],
    accent: [165, 197, 209],
    baseRoughness: 0.72,
    roughnessVariation: 0.19,
    heightStrength: 0.28
  },
  {
    id: "sand",
    seed: 107,
    base: [184, 154, 98],
    accent: [127, 100, 61],
    baseRoughness: 0.91,
    roughnessVariation: 0.09,
    heightStrength: 0.34
  },
  {
    id: "metal",
    seed: 149,
    base: [84, 98, 100],
    accent: [33, 44, 48],
    baseRoughness: 0.32,
    roughnessVariation: 0.14,
    heightStrength: 0.26
  },
  {
    id: "wood",
    seed: 191,
    base: [104, 74, 42],
    accent: [50, 35, 23],
    baseRoughness: 0.84,
    roughnessVariation: 0.12,
    heightStrength: 0.58
  },
  {
    id: "dirt",
    seed: 233,
    base: [100, 78, 51],
    accent: [58, 45, 33],
    baseRoughness: 0.97,
    roughnessVariation: 0.04,
    heightStrength: 0.64
  },
  {
    id: "lava",
    seed: 277,
    base: [246, 92, 22],
    accent: [56, 19, 15],
    baseRoughness: 0.58,
    roughnessVariation: 0.3,
    heightStrength: 0.95
  }
];

export function getMaterialDefinition(id: MaterialId): MaterialDefinition {
  const definition = MATERIAL_DEFINITIONS.find((candidate) => candidate.id === id);
  if (!definition) throw new Error(`خامة غير معروفة: ${id}`);
  return definition;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export function wrapCoordinate(value: number, size: number): number {
  const wrapped = value % size;
  return wrapped < 0 ? wrapped + size : wrapped;
}

function latticeHash(x: number, y: number, seed: number): number {
  let value = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967295;
}

export function tileNoise(x: number, y: number, size: number, cells: number, seed: number): number {
  const scaledX = (x / size) * cells;
  const scaledY = (y / size) * cells;
  const x0 = Math.floor(scaledX);
  const y0 = Math.floor(scaledY);
  const tx = scaledX - x0;
  const ty = scaledY - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const sample = (dx: number, dy: number): number =>
    latticeHash(wrapCoordinate(x0 + dx, cells), wrapCoordinate(y0 + dy, cells), seed);
  const top = sample(0, 0) + (sample(1, 0) - sample(0, 0)) * sx;
  const bottom = sample(0, 1) + (sample(1, 1) - sample(0, 1)) * sx;
  return top + (bottom - top) * sy;
}

export function fbmTiled(x: number, y: number, size: number, seed: number): number {
  let total = 0;
  let amplitude = 0.5;
  let normalizer = 0;
  let cells = 3;
  for (let octave = 0; octave < 5; octave++) {
    total += tileNoise(x, y, size, cells, seed + octave * 37) * amplitude;
    normalizer += amplitude;
    amplitude *= 0.5;
    cells *= 2;
  }
  return total / normalizer;
}

function stonePattern(x: number, y: number, size: number): { height: number; mortar: number; tint: number } {
  const rowHeight = size / 6;
  const row = Math.floor(y / rowHeight);
  const offset = row % 2 === 0 ? 0 : size / 8;
  const columnWidth = size / 4;
  const localX = wrapCoordinate(x + offset, columnWidth);
  const localY = wrapCoordinate(y, rowHeight);
  const mortarDistance = Math.min(localX, columnWidth - localX, localY, rowHeight - localY);
  const mortar = clamp01(1 - mortarDistance / (size * 0.012));
  return {
    height: (1 - mortar) * (0.4 + latticeHash(row, Math.floor((x + offset) / columnWidth), 91) * 0.35),
    mortar,
    tint: latticeHash(row, Math.floor((x + offset) / columnWidth), 131)
  };
}

function woodPattern(x: number, y: number, size: number): number {
  const u = x / size;
  const v = y / size;
  const rings = Math.sin((u * 17 + fbmTiled(x, y, size, 8) * 2.7) * Math.PI);
  const grain = Math.sin(v * 70 + tileNoise(x, y, size, 8, 19) * 4) * 0.12;
  return clamp01(0.5 + rings * 0.34 + grain);
}

function lavaPattern(x: number, y: number, size: number): { heat: number; crust: number } {
  const cells = 7;
  const scaledX = (x / size) * cells;
  const scaledY = (y / size) * cells;
  const cellX = Math.floor(scaledX);
  const cellY = Math.floor(scaledY);
  let nearest = 10;
  let second = 10;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nx = wrapCoordinate(cellX + dx, cells);
      const ny = wrapCoordinate(cellY + dySafe(dz), cells);
      const px = cellX + dx + latticeHash(nx, ny, 401);
      const py = cellY + dySafe(dz) + latticeHash(nx, ny, 509);
      const distance = Math.hypot(scaledX - px, scaledY - py);
      if (distance < nearest) {
        second = nearest;
        nearest = distance;
      } else if (distance < second) {
        second = distance;
      }
    }
  }
  const crack = clamp01(1 - (second - nearest) * 3.8);
  return { heat: crack * crack, crust: nearest * 0.5 };
}

function dySafe(value: number): number {
  return value;
}

interface MaterialMaps {
  albedo: readonly [number, number, number];
  height: readonly [number, number, number];
  roughness: readonly [number, number, number];
}

let cacheId: MaterialId | undefined;
let cacheX = -1;
let cacheY = -1;
let cacheSize = -1;
let cacheMaps: MaterialMaps | undefined;

function buildMaterialMaps(id: MaterialId, x: number, y: number, size: number): MaterialMaps {
  const definition = getMaterialDefinition(id);
  const baseNoise = fbmTiled(x, y, size, definition.seed);
  const detail = tileNoise(x, y, size, size / 2, definition.seed + 17);
  let height: number;
  let colorMix: number;
  let roughness = definition.baseRoughness + (baseNoise - 0.5) * definition.roughnessVariation;
  let emissiveMask = 0;

  if (id === "stone") {
    const pattern = stonePattern(x, y, size);
    height = pattern.height + detail * 0.1;
    colorMix = clamp01(pattern.tint * 0.45 + baseNoise * 0.55 + pattern.mortar * 0.18);
    roughness -= pattern.mortar * 0.08;
  } else if (id === "volcanic") {
    const cells = Math.abs(tileNoise(x, y, size, 12, 307) - tileNoise(x, y, size, 24, 311));
    height = clamp01(baseNoise * 0.75 + cells * 0.7);
    colorMix = clamp01(baseNoise * 0.65 + cells * 0.5);
  } else if (id === "grass") {
    const blades = tileNoise(x, y, size, size / 3, 503);
    height = clamp01(baseNoise * 0.5 + blades * 0.5);
    colorMix = clamp01(baseNoise * 0.62 + blades * 0.38);
  } else if (id === "snow") {
    const sparkle = tileNoise(x, y, size, size / 2, 601) > 0.88 ? 1 : 0;
    height = baseNoise * 0.6;
    colorMix = clamp01(baseNoise * 0.45 + 0.42 + sparkle * 0.14);
    roughness -= sparkle * 0.28;
  } else if (id === "sand") {
    const ripple = 0.5 + 0.5 * Math.sin((y / size) * Math.PI * 28 + baseNoise * 3);
    height = clamp01(baseNoise * 0.3 + ripple * 0.7);
    colorMix = clamp01(baseNoise * 0.5 + ripple * 0.25 + 0.2);
  } else if (id === "metal") {
    const brushed = tileNoise(x, y, size, 4, 701);
    const seam = x % (size / 2) < 2 || y % (size / 2) < 2 ? 1 : 0;
    height = clamp01(brushed * 0.25 + baseNoise * 0.25 + seam * 0.5);
    colorMix = clamp01(baseNoise * 0.58 + brushed * 0.18 + seam * 0.25);
    roughness += seam * 0.18;
  } else if (id === "wood") {
    height = woodPattern(x, y, size);
    colorMix = clamp01(height * 0.8 + baseNoise * 0.2);
  } else if (id === "dirt") {
    const pebble = tileNoise(x, y, size, size / 4, 809) > 0.82 ? 1 : 0;
    height = clamp01(baseNoise * 0.75 + pebble * 0.25);
    colorMix = clamp01(baseNoise * 0.75 + pebble * 0.25);
  } else {
    const pattern = lavaPattern(x, y, size);
    height = clamp01(pattern.heat + pattern.crust * 0.28);
    colorMix = clamp01(pattern.heat * 0.94 + baseNoise * 0.06);
    emissiveMask = pattern.heat;
    roughness = 0.72 - pattern.heat * 0.35;
  }

  const heightValue = Math.round(clamp01(height) * 255);
  const roughnessValue = Math.round(clamp01(roughness) * 255);
  const t = clamp01(colorMix);
  const shade = 0.8 + detail * 0.32;
  const r = (definition.base[0] + (definition.accent[0] - definition.base[0]) * t) * shade;
  const g = (definition.base[1] + (definition.accent[1] - definition.base[1]) * t) * shade;
  const b = (definition.base[2] + (definition.accent[2] - definition.base[2]) * t) * shade;
  let albedo: readonly [number, number, number];
  if (id === "lava") {
    const cooled = 0.24;
    albedo = [
      Math.round(clamp01(r / 255 + emissiveMask * 0.22) * 255),
      Math.round(clamp01(g / 255 + emissiveMask * 0.1) * 255),
      Math.round(clamp01(b / 255 + cooled * 0.04) * 255)
    ];
  } else {
    albedo = [
      Math.round(clamp01(r / 255) * 255),
      Math.round(clamp01(g / 255) * 255),
      Math.round(clamp01(b / 255) * 255)
    ];
  }
  return {
    albedo,
    height: [heightValue, heightValue, heightValue],
    roughness: [roughnessValue, roughnessValue, roughnessValue]
  };
}

/** يخبئ آخر بكسل فقط لأن مولد الخرائط يطلب الأنواع الثلاثة بالتتابع؛ يقلل ضجيج التوليد ثلاث مرات. */
export function sampleMaterial(
  id: MaterialId,
  kind: MapKind,
  x: number,
  y: number,
  size: number
): readonly [number, number, number] {
  if (cacheMaps === undefined || cacheId !== id || cacheX !== x || cacheY !== y || cacheSize !== size) {
    cacheMaps = buildMaterialMaps(id, x, y, size);
    cacheId = id;
    cacheX = x;
    cacheY = y;
    cacheSize = size;
  }
  if (kind === "height") return cacheMaps.height;
  if (kind === "roughness") return cacheMaps.roughness;
  return cacheMaps.albedo;
}

export function luminance(rgb: readonly [number, number, number]): number {
  return (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
}

export function meanAbsoluteDifference(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  if (a.length !== b.length || a.length === 0) throw new Error("مصفوفتان غير متوافقتين");
  let total = 0;
  for (let index = 0; index < a.length; index++) total += Math.abs((a[index] ?? 0) - (b[index] ?? 0));
  return total / a.length;
}
