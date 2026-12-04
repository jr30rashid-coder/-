export type MaterialId = "stone" | "volcanic" | "grass" | "snow" | "sand" | "metal" | "wood" | "dirt" | "lava";

export type MapKind = "albedo" | "height" | "roughness" | "normal";

export interface MaterialDefinition {
  id: MaterialId;
  seed: number;
  base: readonly [number, number, number];
  accent: readonly [number, number, number];
  baseRoughness: number;
  roughnessVariation: number;
  heightStrength: number;
  metalness: number;
  normalScale: number;
}

export interface GeneratedMaterialBuffers {
  size: number;
  albedo: Uint8ClampedArray;
  normal: Uint8ClampedArray;
  roughness: Uint8ClampedArray;
  heightField: Float32Array;
}

export const MATERIAL_DEFINITIONS: readonly MaterialDefinition[] = [
  {
    id: "stone",
    seed: 11,
    base: [128, 134, 126],
    accent: [72, 79, 75],
    baseRoughness: 0.85,
    roughnessVariation: 0.14,
    heightStrength: 0.85,
    metalness: 0.04,
    normalScale: 1.15
  },
  {
    id: "volcanic",
    seed: 29,
    base: [58, 55, 54],
    accent: [20, 21, 24],
    baseRoughness: 0.93,
    roughnessVariation: 0.08,
    heightStrength: 1.0,
    metalness: 0.08,
    normalScale: 1.35
  },
  {
    id: "grass",
    seed: 47,
    base: [78, 114, 54],
    accent: [41, 72, 38],
    baseRoughness: 0.94,
    roughnessVariation: 0.06,
    heightStrength: 0.45,
    metalness: 0.0,
    normalScale: 0.65
  },
  {
    id: "snow",
    seed: 83,
    base: [232, 241, 244],
    accent: [176, 205, 218],
    baseRoughness: 0.68,
    roughnessVariation: 0.2,
    heightStrength: 0.3,
    metalness: 0.02,
    normalScale: 0.48
  },
  {
    id: "sand",
    seed: 107,
    base: [194, 164, 108],
    accent: [136, 108, 68],
    baseRoughness: 0.89,
    roughnessVariation: 0.1,
    heightStrength: 0.38,
    metalness: 0.0,
    normalScale: 0.55
  },
  {
    id: "metal",
    seed: 149,
    base: [118, 130, 136],
    accent: [52, 62, 68],
    baseRoughness: 0.34,
    roughnessVariation: 0.16,
    heightStrength: 0.32,
    metalness: 0.84,
    normalScale: 0.75
  },
  {
    id: "wood",
    seed: 191,
    base: [116, 82, 48],
    accent: [58, 40, 25],
    baseRoughness: 0.82,
    roughnessVariation: 0.12,
    heightStrength: 0.6,
    metalness: 0.0,
    normalScale: 0.85
  },
  {
    id: "dirt",
    seed: 233,
    base: [112, 88, 58],
    accent: [64, 49, 35],
    baseRoughness: 0.95,
    roughnessVariation: 0.05,
    heightStrength: 0.64,
    metalness: 0.0,
    normalScale: 0.9
  },
  {
    id: "lava",
    seed: 277,
    base: [250, 98, 24],
    accent: [52, 18, 14],
    baseRoughness: 0.56,
    roughnessVariation: 0.3,
    heightStrength: 0.95,
    metalness: 0.06,
    normalScale: 1.2
  }
];

export function getMaterialDefinition(id: MaterialId): MaterialDefinition {
  const definition = MATERIAL_DEFINITIONS.find((candidate) => candidate.id === id);
  if (!definition) throw new Error(`خامة غير معروفة: ${id}`);
  return definition;
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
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
  const safeCells = Math.max(1, Math.floor(cells));
  const scaledX = (x / size) * safeCells;
  const scaledY = (y / size) * safeCells;
  const x0 = Math.floor(scaledX);
  const y0 = Math.floor(scaledY);
  const tx = scaledX - x0;
  const ty = scaledY - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const cx0 = wrapCoordinate(x0, safeCells);
  const cx1 = wrapCoordinate(x0 + 1, safeCells);
  const cy0 = wrapCoordinate(y0, safeCells);
  const cy1 = wrapCoordinate(y0 + 1, safeCells);
  const top = latticeHash(cx0, cy0, seed) + (latticeHash(cx1, cy0, seed) - latticeHash(cx0, cy0, seed)) * sx;
  const bottom = latticeHash(cx0, cy1, seed) + (latticeHash(cx1, cy1, seed) - latticeHash(cx0, cy1, seed)) * sx;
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

/** يولّد حقل ضجيج قابل للتبليط على كامل الشبكة بسرعة عالية عبر جداول استيفاء مسبقة الحساب. */
function buildTileNoiseGrid(
  size: number,
  cells: number,
  seed: number,
  out: Float32Array,
  scale = 1,
  add = false
): void {
  const safeCells = Math.max(1, Math.floor(cells));
  const grid = new Float32Array(safeCells * safeCells);
  for (let cy = 0; cy < safeCells; cy++) {
    const rowOffset = cy * safeCells;
    for (let cx = 0; cx < safeCells; cx++) {
      grid[rowOffset + cx] = latticeHash(cx, cy, seed);
    }
  }

  const x0Table = new Int32Array(size);
  const x1Table = new Int32Array(size);
  const sxTable = new Float32Array(size);
  for (let x = 0; x < size; x++) {
    const scaled = (x / size) * safeCells;
    const i0 = Math.floor(scaled);
    const t = scaled - i0;
    x0Table[x] = wrapCoordinate(i0, safeCells);
    x1Table[x] = wrapCoordinate(i0 + 1, safeCells);
    sxTable[x] = t * t * (3 - 2 * t);
  }

  for (let y = 0; y < size; y++) {
    const scaledY = (y / size) * safeCells;
    const j0 = Math.floor(scaledY);
    const ty = scaledY - j0;
    const sy = ty * ty * (3 - 2 * ty);
    const row0 = wrapCoordinate(j0, safeCells) * safeCells;
    const row1 = wrapCoordinate(j0 + 1, safeCells) * safeCells;
    const outRow = y * size;
    for (let x = 0; x < size; x++) {
      const c0 = x0Table[x] ?? 0;
      const c1 = x1Table[x] ?? 0;
      const sx = sxTable[x] ?? 0;
      const g00 = grid[row0 + c0] ?? 0;
      const g10 = grid[row0 + c1] ?? 0;
      const g01 = grid[row1 + c0] ?? 0;
      const g11 = grid[row1 + c1] ?? 0;
      const top = g00 + (g10 - g00) * sx;
      const bottom = g01 + (g11 - g01) * sx;
      const value = (top + (bottom - top) * sy) * scale;
      if (add) {
        out[outRow + x] = (out[outRow + x] ?? 0) + value;
      } else {
        out[outRow + x] = value;
      }
    }
  }
}

function buildFbmGrid(size: number, seed: number): Float32Array {
  const out = new Float32Array(size * size);
  let amplitude = 0.5;
  let normalizer = 0;
  let cells = 3;
  for (let octave = 0; octave < 5; octave++) {
    normalizer += amplitude;
    amplitude *= 0.5;
  }
  amplitude = 0.5;
  for (let octave = 0; octave < 5; octave++) {
    buildTileNoiseGrid(size, cells, seed + octave * 37, out, amplitude / normalizer, octave > 0);
    amplitude *= 0.5;
    cells *= 2;
  }
  return out;
}

function stonePattern(x: number, y: number, size: number): { height: number; mortar: number; tint: number } {
  const rowHeight = size / 6;
  const row = Math.floor(y / rowHeight);
  const offset = row % 2 === 0 ? 0 : size / 8;
  const columnWidth = size / 4;
  const localX = wrapCoordinate(x + offset, columnWidth);
  const localY = wrapCoordinate(y, rowHeight);
  const mortarDistance = Math.min(localX, columnWidth - localX, localY, rowHeight - localY);
  const mortarWidth = Math.max(1.2, size * 0.013);
  const mortar = clamp01(1 - mortarDistance / mortarWidth);
  const bevel = clamp01(mortarDistance / (mortarWidth * 2.4));
  const blockCol = Math.floor((x + offset) / columnWidth);
  return {
    height: (1 - mortar) * bevel * (0.45 + latticeHash(row, blockCol, 91) * 0.35),
    mortar,
    tint: latticeHash(row, blockCol, 131)
  };
}

function woodPattern(x: number, y: number, size: number, fbmValue: number, grainNoise: number): number {
  const u = x / size;
  const v = y / size;
  const plankGroove = Math.min(wrapCoordinate(x, size / 4), size / 4 - wrapCoordinate(x, size / 4));
  const groove = clamp01(plankGroove / Math.max(1, size * 0.009));
  const rings = Math.sin((u * 17 + fbmValue * 2.7) * Math.PI);
  const grain = Math.sin(v * 70 + grainNoise * 4) * 0.12;
  return clamp01((0.5 + rings * 0.34 + grain) * (0.35 + groove * 0.65));
}

function lavaPattern(x: number, y: number, size: number): { heat: number; crust: number } {
  const cells = 7;
  const scaledX = (x / size) * cells;
  const scaledY = (y / size) * cells;
  const cellX = Math.floor(scaledX);
  const cellY = Math.floor(scaledY);
  let nearest = 10;
  let second = 10;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nx = wrapCoordinate(cellX + dx, cells);
      const ny = wrapCoordinate(cellY + dy, cells);
      const px = cellX + dx + latticeHash(nx, ny, 401);
      const py = cellY + dy + latticeHash(nx, ny, 509);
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

/** يبني خرائط Albedo وNormal وRoughness وحقل الارتفاع دفعة واحدة دون تخصيص كائنات لكل بكسل. */
export function generateMaterialBuffers(id: MaterialId, size: number): GeneratedMaterialBuffers {
  if (!Number.isInteger(size) || size < 4) {
    throw new Error(`حجم النسيج غير صالح: ${size}`);
  }
  const definition = getMaterialDefinition(id);
  const pixelCount = size * size;
  const albedo = new Uint8ClampedArray(pixelCount * 4);
  const normal = new Uint8ClampedArray(pixelCount * 4);
  const roughness = new Uint8ClampedArray(pixelCount * 4);
  const heightField = new Float32Array(pixelCount);

  const baseNoiseGrid = buildFbmGrid(size, definition.seed);
  const detailGrid = new Float32Array(pixelCount);
  buildTileNoiseGrid(size, Math.max(2, Math.floor(size / 2)), definition.seed + 17, detailGrid);

  let auxGridA: Float32Array | null = null;
  let auxGridB: Float32Array | null = null;
  if (id === "volcanic") {
    auxGridA = new Float32Array(pixelCount);
    auxGridB = new Float32Array(pixelCount);
    buildTileNoiseGrid(size, 12, 307, auxGridA);
    buildTileNoiseGrid(size, 24, 311, auxGridB);
  } else if (id === "grass") {
    auxGridA = new Float32Array(pixelCount);
    buildTileNoiseGrid(size, Math.max(2, Math.floor(size / 3)), 503, auxGridA);
  } else if (id === "snow") {
    auxGridA = new Float32Array(pixelCount);
    buildTileNoiseGrid(size, Math.max(2, Math.floor(size / 2)), 601, auxGridA);
  } else if (id === "metal") {
    auxGridA = new Float32Array(pixelCount);
    auxGridB = new Float32Array(pixelCount);
    buildTileNoiseGrid(size, 4, 701, auxGridA);
    // خطوط صقل معدني اتجاهية دقيقة
    buildTileNoiseGrid(size, Math.max(4, Math.floor(size / 4)), 733, auxGridB);
  } else if (id === "wood") {
    auxGridA = new Float32Array(pixelCount);
    buildTileNoiseGrid(size, 8, 19, auxGridA);
    // عقد وألياف الخشب
    auxGridB = buildFbmGrid(size, 8);
  } else if (id === "dirt") {
    auxGridA = new Float32Array(pixelCount);
    buildTileNoiseGrid(size, Math.max(2, Math.floor(size / 4)), 809, auxGridA);
  }

  const baseR = definition.base[0];
  const baseG = definition.base[1];
  const baseB = definition.base[2];
  const diffR = definition.accent[0] - baseR;
  const diffG = definition.accent[1] - baseG;
  const diffB = definition.accent[2] - baseB;
  const halfPlate = Math.max(2, Math.floor(size / 2));

  for (let y = 0; y < size; y++) {
    const rowOffset = y * size;
    for (let x = 0; x < size; x++) {
      const idx = rowOffset + x;
      const baseNoise = baseNoiseGrid[idx] ?? 0;
      const detail = detailGrid[idx] ?? 0;
      let h: number;
      let colorMix: number;
      let rough = definition.baseRoughness + (baseNoise - 0.5) * definition.roughnessVariation;
      let emissiveMask = 0;

      if (id === "stone") {
        const pattern = stonePattern(x, y, size);
        h = clamp01(pattern.height + detail * 0.12);
        colorMix = clamp01(pattern.tint * 0.42 + baseNoise * 0.5 + pattern.mortar * 0.22);
        rough += pattern.mortar * 0.08;
      } else if (id === "volcanic") {
        const cells = Math.abs((auxGridA?.[idx] ?? 0) - (auxGridB?.[idx] ?? 0));
        const pore = detail < 0.16 ? 0.18 : 0;
        h = clamp01(baseNoise * 0.68 + cells * 0.78 - pore);
        colorMix = clamp01(baseNoise * 0.62 + cells * 0.52 + pore * 0.4);
        rough += pore * 0.05;
      } else if (id === "grass") {
        const blades = auxGridA?.[idx] ?? 0;
        h = clamp01(baseNoise * 0.48 + blades * 0.52);
        colorMix = clamp01(baseNoise * 0.6 + blades * 0.4);
      } else if (id === "snow") {
        const sparkle = (auxGridA?.[idx] ?? 0) > 0.88 ? 1 : 0;
        h = clamp01(baseNoise * 0.6 + detail * 0.08);
        colorMix = clamp01(baseNoise * 0.45 + 0.42 + sparkle * 0.14);
        rough -= sparkle * 0.28;
      } else if (id === "sand") {
        const ripple = 0.5 + 0.5 * Math.sin((y / size) * Math.PI * 28 + baseNoise * 3);
        h = clamp01(baseNoise * 0.3 + ripple * 0.65 + detail * 0.05);
        colorMix = clamp01(baseNoise * 0.5 + ripple * 0.25 + 0.2);
      } else if (id === "metal") {
        const brushed = auxGridA?.[idx] ?? 0;
        const streak = Math.sin((y / size) * Math.PI * 48 + (auxGridB?.[idx] ?? 0) * 1.4) * 0.5 + 0.5;
        const seam = x % halfPlate < 2 || y % halfPlate < 2 ? 1 : 0;
        const localRx = x % halfPlate;
        const localRy = y % halfPlate;
        const rivetDist = Math.min(
          Math.hypot(localRx - 8, localRy - 8),
          Math.hypot(localRx - (halfPlate - 8), localRy - 8),
          Math.hypot(localRx - 8, localRy - (halfPlate - 8)),
          Math.hypot(localRx - (halfPlate - 8), localRy - (halfPlate - 8))
        );
        const rivet = size >= 64 && rivetDist < size * 0.012 ? 1 : 0;
        h = clamp01(brushed * 0.22 + streak * 0.16 + baseNoise * 0.2 - seam * 0.35 + rivet * 0.45);
        colorMix = clamp01(baseNoise * 0.48 + brushed * 0.18 + streak * 0.12 + seam * 0.32 - rivet * 0.15);
        rough += seam * 0.24 - streak * 0.05;
      } else if (id === "wood") {
        h = woodPattern(x, y, size, auxGridB?.[idx] ?? baseNoise, auxGridA?.[idx] ?? 0);
        colorMix = clamp01(h * 0.8 + baseNoise * 0.2);
      } else if (id === "dirt") {
        const pebble = (auxGridA?.[idx] ?? 0) > 0.82 ? 1 : 0;
        h = clamp01(baseNoise * 0.72 + pebble * 0.28 + detail * 0.08);
        colorMix = clamp01(baseNoise * 0.74 + pebble * 0.26);
      } else {
        const pattern = lavaPattern(x, y, size);
        h = clamp01(1 - pattern.heat * 0.65 + pattern.crust * 0.28);
        colorMix = clamp01((1 - pattern.heat) * 0.9 + baseNoise * 0.1);
        emissiveMask = pattern.heat;
        rough = 0.78 - pattern.heat * 0.42;
      }

      heightField[idx] = h;
      const roughByte = Math.round(clamp01(rough) * 255);
      const t = clamp01(colorMix);
      const shade = 0.82 + detail * 0.3;
      const rLinear = (baseR + diffR * t) * shade;
      const gLinear = (baseG + diffG * t) * shade;
      const bLinear = (baseB + diffB * t) * shade;

      const rgbaOffset = idx * 4;
      if (id === "lava") {
        albedo[rgbaOffset] = Math.round(clamp01(rLinear / 255 + emissiveMask * 0.45) * 255);
        albedo[rgbaOffset + 1] = Math.round(clamp01(gLinear / 255 + emissiveMask * 0.22) * 255);
        albedo[rgbaOffset + 2] = Math.round(clamp01(bLinear / 255 + 0.01) * 255);
      } else {
        albedo[rgbaOffset] = Math.round(clamp01(rLinear / 255) * 255);
        albedo[rgbaOffset + 1] = Math.round(clamp01(gLinear / 255) * 255);
        albedo[rgbaOffset + 2] = Math.round(clamp01(bLinear / 255) * 255);
      }
      albedo[rgbaOffset + 3] = 255;

      roughness[rgbaOffset] = roughByte;
      roughness[rgbaOffset + 1] = roughByte;
      roughness[rgbaOffset + 2] = roughByte;
      roughness[rgbaOffset + 3] = 255;
    }
  }

  // توليد الخريطة العادية (Tangent-Space Normal Map) بمرشح Sobel قابل للتبليط بلا درزات
  const strength = definition.heightStrength * 2.6;
  for (let y = 0; y < size; y++) {
    const yPrev = (y === 0 ? size - 1 : y - 1) * size;
    const yCurr = y * size;
    const yNext = (y === size - 1 ? 0 : y + 1) * size;
    for (let x = 0; x < size; x++) {
      const xPrev = x === 0 ? size - 1 : x - 1;
      const xNext = x === size - 1 ? 0 : x + 1;

      const tl = heightField[yPrev + xPrev] ?? 0;
      const tc = heightField[yPrev + x] ?? 0;
      const tr = heightField[yPrev + xNext] ?? 0;
      const ml = heightField[yCurr + xPrev] ?? 0;
      const mr = heightField[yCurr + xNext] ?? 0;
      const bl = heightField[yNext + xPrev] ?? 0;
      const bc = heightField[yNext + x] ?? 0;
      const br = heightField[yNext + xNext] ?? 0;

      const dx = tr + 2 * mr + br - (tl + 2 * ml + bl);
      const dy = bl + 2 * bc + br - (tl + 2 * tc + tr);
      const nx = -dx * strength;
      const ny = -dy * strength;
      const nz = 1;
      const invLen = 1 / Math.hypot(nx, ny, nz);

      const rgbaOffset = (yCurr + x) * 4;
      normal[rgbaOffset] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      normal[rgbaOffset + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      normal[rgbaOffset + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      normal[rgbaOffset + 3] = 255;
    }
  }

  return { size, albedo, normal, roughness, heightField };
}

interface SingleSampleMaps {
  albedo: readonly [number, number, number];
  height: readonly [number, number, number];
  roughness: readonly [number, number, number];
  normal: readonly [number, number, number];
}

let cacheId: MaterialId | undefined;
let cacheX = -1;
let cacheY = -1;
let cacheSize = -1;
let cacheMaps: SingleSampleMaps | undefined;

function scalarSampleHeight(
  id: MaterialId,
  wx: number,
  wy: number,
  size: number
): {
  height: number;
  colorMix: number;
  roughness: number;
  detail: number;
  emissiveMask: number;
} {
  const definition = getMaterialDefinition(id);
  const baseNoise = fbmTiled(wx, wy, size, definition.seed);
  const detail = tileNoise(wx, wy, size, Math.max(2, Math.floor(size / 2)), definition.seed + 17);
  let height: number;
  let colorMix: number;
  let roughness = definition.baseRoughness + (baseNoise - 0.5) * definition.roughnessVariation;
  let emissiveMask = 0;

  if (id === "stone") {
    const pattern = stonePattern(wx, wy, size);
    height = clamp01(pattern.height + detail * 0.12);
    colorMix = clamp01(pattern.tint * 0.42 + baseNoise * 0.5 + pattern.mortar * 0.22);
    roughness += pattern.mortar * 0.08;
  } else if (id === "volcanic") {
    const cells = Math.abs(tileNoise(wx, wy, size, 12, 307) - tileNoise(wx, wy, size, 24, 311));
    const pore = detail < 0.16 ? 0.18 : 0;
    height = clamp01(baseNoise * 0.68 + cells * 0.78 - pore);
    colorMix = clamp01(baseNoise * 0.62 + cells * 0.52 + pore * 0.4);
  } else if (id === "grass") {
    const blades = tileNoise(wx, wy, size, Math.max(2, Math.floor(size / 3)), 503);
    height = clamp01(baseNoise * 0.48 + blades * 0.52);
    colorMix = clamp01(baseNoise * 0.6 + blades * 0.4);
  } else if (id === "snow") {
    const sparkle = tileNoise(wx, wy, size, Math.max(2, Math.floor(size / 2)), 601) > 0.88 ? 1 : 0;
    height = clamp01(baseNoise * 0.6 + detail * 0.08);
    colorMix = clamp01(baseNoise * 0.45 + 0.42 + sparkle * 0.14);
    roughness -= sparkle * 0.28;
  } else if (id === "sand") {
    const ripple = 0.5 + 0.5 * Math.sin((wy / size) * Math.PI * 28 + baseNoise * 3);
    height = clamp01(baseNoise * 0.3 + ripple * 0.65 + detail * 0.05);
    colorMix = clamp01(baseNoise * 0.5 + ripple * 0.25 + 0.2);
  } else if (id === "metal") {
    const brushed = tileNoise(wx, wy, size, 4, 701);
    const halfPlate = Math.max(2, Math.floor(size / 2));
    const seam = wx % halfPlate < 2 || wy % halfPlate < 2 ? 1 : 0;
    height = clamp01(brushed * 0.25 + baseNoise * 0.25 - seam * 0.3);
    colorMix = clamp01(baseNoise * 0.58 + brushed * 0.18 + seam * 0.25);
    roughness += seam * 0.22;
  } else if (id === "wood") {
    height = woodPattern(wx, wy, size, fbmTiled(wx, wy, size, 8), tileNoise(wx, wy, size, 8, 19));
    colorMix = clamp01(height * 0.8 + baseNoise * 0.2);
  } else if (id === "dirt") {
    const pebble = tileNoise(wx, wy, size, Math.max(2, Math.floor(size / 4)), 809) > 0.82 ? 1 : 0;
    height = clamp01(baseNoise * 0.72 + pebble * 0.28 + detail * 0.08);
    colorMix = clamp01(baseNoise * 0.74 + pebble * 0.26);
  } else {
    const pattern = lavaPattern(wx, wy, size);
    height = clamp01(1 - pattern.heat * 0.65 + pattern.crust * 0.28);
    colorMix = clamp01((1 - pattern.heat) * 0.9 + baseNoise * 0.1);
    emissiveMask = pattern.heat;
    roughness = 0.78 - pattern.heat * 0.42;
  }

  return { height, colorMix, roughness, detail, emissiveMask };
}

function buildSingleSample(id: MaterialId, x: number, y: number, size: number): SingleSampleMaps {
  const definition = getMaterialDefinition(id);
  const wx = wrapCoordinate(x, size);
  const wy = wrapCoordinate(y, size);
  const center = scalarSampleHeight(id, wx, wy, size);
  const hRight = scalarSampleHeight(id, wrapCoordinate(wx + 1, size), wy, size).height;
  const hLeft = scalarSampleHeight(id, wrapCoordinate(wx - 1, size), wy, size).height;
  const hDown = scalarSampleHeight(id, wx, wrapCoordinate(wy + 1, size), size).height;
  const hUp = scalarSampleHeight(id, wx, wrapCoordinate(wy - 1, size), size).height;

  const strength = definition.heightStrength * 3.5;
  const nx = -(hRight - hLeft) * strength;
  const ny = -(hDown - hUp) * strength;
  const invLen = 1 / Math.hypot(nx, ny, 1);

  const heightValue = Math.round(clamp01(center.height) * 255);
  const roughnessValue = Math.round(clamp01(center.roughness) * 255);
  const t = clamp01(center.colorMix);
  const shade = 0.82 + center.detail * 0.3;
  const r = (definition.base[0] + (definition.accent[0] - definition.base[0]) * t) * shade;
  const g = (definition.base[1] + (definition.accent[1] - definition.base[1]) * t) * shade;
  const b = (definition.base[2] + (definition.accent[2] - definition.base[2]) * t) * shade;

  const albedo: readonly [number, number, number] =
    id === "lava"
      ? [
          Math.round(clamp01(r / 255 + center.emissiveMask * 0.45) * 255),
          Math.round(clamp01(g / 255 + center.emissiveMask * 0.22) * 255),
          Math.round(clamp01(b / 255 + 0.01) * 255)
        ]
      : [Math.round(clamp01(r / 255) * 255), Math.round(clamp01(g / 255) * 255), Math.round(clamp01(b / 255) * 255)];

  return {
    albedo,
    height: [heightValue, heightValue, heightValue],
    roughness: [roughnessValue, roughnessValue, roughnessValue],
    normal: [
      Math.round((nx * invLen * 0.5 + 0.5) * 255),
      Math.round((ny * invLen * 0.5 + 0.5) * 255),
      Math.round((invLen * 0.5 + 0.5) * 255)
    ]
  };
}

/** يأخذ عينة بكسل حتمية لأي نوع خريطة (Albedo / Height / Roughness / Normal). */
export function sampleMaterial(
  id: MaterialId,
  kind: MapKind,
  x: number,
  y: number,
  size: number
): readonly [number, number, number] {
  if (cacheMaps === undefined || cacheId !== id || cacheX !== x || cacheY !== y || cacheSize !== size) {
    cacheMaps = buildSingleSample(id, x, y, size);
    cacheId = id;
    cacheX = x;
    cacheY = y;
    cacheSize = size;
  }
  if (kind === "height") return cacheMaps.height;
  if (kind === "roughness") return cacheMaps.roughness;
  if (kind === "normal") return cacheMaps.normal;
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
