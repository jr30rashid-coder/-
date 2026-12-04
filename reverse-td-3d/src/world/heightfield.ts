export const WORLD_SIZE = 210;
export const WORLD_HALF = WORLD_SIZE / 2;

function hash2(x: number, z: number, seed: number): number {
  let value = Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(seed, 1442695041);
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967295;
}

function smooth(value: number): number {
  return value * value * (3 - 2 * value);
}

export function valueNoise(x: number, z: number, seed: number): number {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const tx = smooth(x - x0);
  const tz = smooth(z - z0);
  const a = hash2(x0, z0, seed);
  const b = hash2(x0 + 1, z0, seed);
  const c = hash2(x0, z0 + 1, seed);
  const d = hash2(x0 + 1, z0 + 1, seed);
  return (a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz;
}

export function fbm(x: number, z: number, seed: number, octaves = 5): number {
  let amplitude = 0.5;
  let frequency = 1;
  let sum = 0;
  let normalizer = 0;
  for (let octave = 0; octave < octaves; octave++) {
    sum += valueNoise(x * frequency, z * frequency, seed + octave * 101) * amplitude;
    normalizer += amplitude;
    amplitude *= 0.5;
    frequency *= 2.03;
  }
  return sum / normalizer;
}

export function pathCenterZ(x: number): number {
  return Math.sin(x * 0.052) * 8 + Math.sin(x * 0.017 + 1.2) * 4;
}

export function distanceToPath(x: number, z: number): number {
  return Math.abs(z - pathCenterZ(x));
}

/** ارتفاع حتمي يُحفظ مستويًا حول الطريق والبوابة والقلعة ليبقى المشهد صالحًا للعب. */
export function sampleTerrainHeight(x: number, z: number, seed: number): number {
  const broad = fbm((x + 130) * 0.018, (z - 70) * 0.018, seed, 5);
  const detail = fbm(x * 0.09, z * 0.09, seed + 977, 3);
  const ridge = Math.abs(valueNoise(x * 0.025 + 9, z * 0.025 - 4, seed + 31) * 2 - 1);
  let height = (broad - 0.43) * 20 + detail * 2.4 + ridge * 2.2;

  const edgeDistance = Math.min(WORLD_HALF - Math.abs(x), WORLD_HALF - Math.abs(z));
  if (edgeDistance < 16) height += (16 - edgeDistance) * 0.55;

  const pathDistance = distanceToPath(x, z);
  const pathBlend = Math.exp(-(pathDistance * pathDistance) / 95);
  height = height * (1 - pathBlend) + 1.2 * pathBlend;

  const castleDistance = Math.hypot(x - 73, z - pathCenterZ(73));
  const castleBlend = Math.exp(-(castleDistance * castleDistance) / 330);
  height = height * (1 - castleBlend) + 2.1 * castleBlend;

  const gateDistance = Math.hypot(x + 80, z - pathCenterZ(-80));
  const gateBlend = Math.exp(-(gateDistance * gateDistance) / 100);
  height = height * (1 - gateBlend) + 1.2 * gateBlend;
  return height;
}

export function isInsideWorld(x: number, z: number, margin = 0): boolean {
  return Math.abs(x) <= WORLD_HALF - margin && Math.abs(z) <= WORLD_HALF - margin;
}
