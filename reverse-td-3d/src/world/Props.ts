import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Points,
  Quaternion,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  type Material
} from "three";
import { bakeGeometry, fuseParts } from "../entities/meshBuilder";
import type { MaterialLibrary } from "../materials/textures";
import { SeededRng } from "../utils/rng";
import { distanceToPath, pathCenterZ, sampleTerrainHeight, WORLD_HALF } from "./heightfield";

export interface PropBundle {
  group: Group;
  grass: InstancedMesh;
  trees: readonly InstancedMesh[];
  rocks: readonly InstancedMesh[];
  mountains: readonly InstancedMesh[];
  fences: readonly InstancedMesh[];
  tactical: readonly InstancedMesh[];
  tacticalCount: number;
  motes: Points;
  geometries: readonly BufferGeometry[];
  materials: readonly Material[];
  update(elapsedSeconds: number): void;
}

const TOWER_PADS: readonly { x: number; zOffset: number }[] = [
  { x: -16, zOffset: -11.4 },
  { x: 0, zOffset: 11.4 },
  { x: 15, zOffset: -11.4 },
  { x: 26, zOffset: 11.4 }
];

function isNearTowerPad(x: number, z: number): boolean {
  for (const pad of TOWER_PADS) {
    if (Math.hypot(x - pad.x, z - (pathCenterZ(pad.x) + pad.zOffset)) < 7.2) {
      return true;
    }
  }
  return false;
}

function composeMatrix(
  position: Vector3,
  rotationY: number,
  scale: Vector3,
  scratch: { matrix: Matrix4; quaternion: Quaternion }
): Matrix4 {
  scratch.quaternion.setFromAxisAngle(Y_AXIS, rotationY);
  scratch.matrix.compose(position, scratch.quaternion, scale);
  return scratch.matrix;
}

const Y_AXIS = new Vector3(0, 1, 0);

function findClearing(
  rng: SeededRng,
  seed: number,
  attempts = 40,
  roadCorridor = 9.5
): { x: number; z: number; y: number } {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const x = rng.range(-WORLD_HALF + 9, WORLD_HALF - 9);
    const z = rng.range(-WORLD_HALF + 9, WORLD_HALF - 9);
    const nearRoad = distanceToPath(x, z) < roadCorridor;
    const nearKeep = Math.hypot(x - 68, z - pathCenterZ(68)) < 31;
    const nearPortal = Math.hypot(x + 80, z - pathCenterZ(-80)) < 19;
    const nearSand = Math.hypot(x + 22, z + 32) < 17;
    if (!nearRoad && !nearKeep && !nearPortal && !nearSand && !isNearTowerPad(x, z)) {
      return { x, z, y: sampleTerrainHeight(x, z, seed) };
    }
  }
  return { x: -90, z: 88, y: sampleTerrainHeight(-90, 88, seed) };
}

function createGrassGeometry(): BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const bladeCount = 3;
  for (let blade = 0; blade < bladeCount; blade++) {
    const angle = (blade / bladeCount) * Math.PI;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const width = 0.12;
    const height = 0.9;
    const base = positions.length / 3;
    positions.push(
      -dx * width,
      0,
      -dz * width,
      dx * width,
      0,
      dz * width,
      dx * width * 0.45 + dz * 0.12,
      height * 0.65,
      dz * width * 0.45 - dx * 0.12,
      dz * 0.08,
      height,
      -dx * 0.08
    );
    uvs.push(0, 0, 1, 0, 0, 0.7, 0.5, 1);
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function makeInstances(geometry: BufferGeometry, material: Material, count: number, name: string): InstancedMesh {
  const mesh = new InstancedMesh(geometry, material, count);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  return mesh;
}

export function createProps(seed: number, library: MaterialLibrary, grassCount: number, treeCount: number): PropBundle {
  const rng = new SeededRng(seed);
  const group = new Group();
  group.name = "environment-props";
  const geometries: BufferGeometry[] = [];
  const materials: Material[] = [];
  const scratch = { matrix: new Matrix4(), quaternion: new Quaternion() };

  const grassEntry = library.entries.get("grass");
  const woodEntry = library.entries.get("wood");
  const stoneEntry = library.entries.get("stone");
  const volcanicEntry = library.entries.get("volcanic");
  const snowEntry = library.entries.get("snow");
  const metalEntry = library.entries.get("metal");
  if (!grassEntry || !woodEntry || !stoneEntry || !volcanicEntry || !snowEntry || !metalEntry) {
    throw new Error("خامات البيئة الأساسية غير مكتملة");
  }

  const grassGeometry = createGrassGeometry();
  geometries.push(grassGeometry);
  const grassMaterial = new MeshStandardMaterial({
    color: 0x718552,
    roughness: 0.98,
    side: DoubleSide,
    vertexColors: false
  });
  materials.push(grassMaterial);
  const grass = makeInstances(grassGeometry, grassMaterial, grassCount, "grass-tufts-instanced");
  grass.castShadow = false;
  const grassPosition = new Vector3();
  const grassScale = new Vector3();
  const grassColor = new Color();
  for (let index = 0; index < grassCount; index++) {
    const point = findClearing(rng, seed, 12);
    grassPosition.set(point.x, point.y - 0.03, point.z);
    const scale = rng.range(0.55, 1.5);
    grassScale.set(scale * rng.range(0.8, 1.15), scale, scale * rng.range(0.8, 1.15));
    grass.setMatrixAt(index, composeMatrix(grassPosition, rng.range(0, Math.PI * 2), grassScale, scratch));
    grassColor.setHSL(rng.range(0.2, 0.27), rng.range(0.25, 0.43), rng.range(0.27, 0.42));
    grass.setColorAt(index, grassColor);
  }
  grass.instanceMatrix.needsUpdate = true;
  if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
  grass.computeBoundingSphere();
  group.add(grass);

  const trunkGeometry = new CylinderGeometry(0.42, 0.65, 5.7, 7, 2);
  trunkGeometry.translate(0, 2.85, 0);
  const pineGeometry = new ConeGeometry(3.5, 8, 8, 3);
  pineGeometry.translate(0, 8, 0);
  const pineTopGeometry = new ConeGeometry(2.55, 6.8, 8, 3);
  pineTopGeometry.translate(0, 11.4, 0);
  const crownGeometry = new DodecahedronGeometry(3.5, 0);
  crownGeometry.translate(0, 8.4, 0);
  geometries.push(trunkGeometry, pineGeometry, pineTopGeometry, crownGeometry);

  const barkMaterial = woodEntry.material.clone();
  barkMaterial.color = new Color(0x8a7557);
  const pineMaterial = grassEntry.material.clone();
  pineMaterial.color = new Color(0x3a6445);
  pineMaterial.normalScale.set(0.28, 0.28);
  const crownMaterial = grassEntry.material.clone();
  crownMaterial.color = new Color(0x587e4c);
  crownMaterial.normalScale.set(0.24, 0.24);
  materials.push(barkMaterial, pineMaterial, crownMaterial);

  const pineCount = Math.floor(treeCount * 0.62);
  const broadleafCount = treeCount - pineCount;
  const trunks = makeInstances(trunkGeometry, barkMaterial, treeCount, "tree-trunks-instanced");
  const pines = makeInstances(pineGeometry, pineMaterial, pineCount, "pine-canopies-instanced");
  const pineTops = makeInstances(pineTopGeometry, pineMaterial, pineCount, "pine-tops-instanced");
  const crowns = makeInstances(crownGeometry, crownMaterial, broadleafCount, "broadleaf-canopies-instanced");
  const treePosition = new Vector3();
  const treeScale = new Vector3();
  const treeColor = new Color();
  let pineIndex = 0;
  let crownIndex = 0;
  for (let index = 0; index < treeCount; index++) {
    const point = findClearing(rng, seed, 45, 17.5);
    treePosition.set(point.x, point.y, point.z);
    const scale = rng.range(0.7, 1.35);
    treeScale.set(scale * rng.range(0.85, 1.12), scale * rng.range(0.88, 1.2), scale * rng.range(0.85, 1.12));
    const matrix = composeMatrix(treePosition, rng.range(0, Math.PI * 2), treeScale, scratch);
    trunks.setMatrixAt(index, matrix);
    treeColor.setHSL(rng.range(0.25, 0.32), rng.range(0.18, 0.35), rng.range(0.25, 0.38));
    if (index < pineCount) {
      pines.setMatrixAt(pineIndex, matrix);
      pineTops.setMatrixAt(pineIndex, matrix);
      pines.setColorAt(pineIndex, treeColor);
      pineTops.setColorAt(pineIndex, treeColor.clone().offsetHSL(0, 0, 0.035));
      pineIndex++;
    } else {
      crowns.setMatrixAt(crownIndex, matrix);
      crowns.setColorAt(crownIndex, treeColor);
      crownIndex++;
    }
  }
  for (const mesh of [trunks, pines, pineTops, crowns]) {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  }

  const rockGeometry = new DodecahedronGeometry(1, 0);
  geometries.push(rockGeometry);
  const rockCount = Math.max(32, Math.floor(treeCount * 0.65));
  const stoneRocks = makeInstances(rockGeometry, stoneEntry.material, rockCount, "mossy-stones-instanced");
  const volcanicRocks = makeInstances(
    rockGeometry,
    volcanicEntry.material,
    Math.floor(rockCount / 2),
    "volcanic-stones-instanced"
  );
  const rockPosition = new Vector3();
  const rockScale = new Vector3();
  for (let index = 0; index < rockCount; index++) {
    const point = findClearing(rng, seed);
    rockPosition.set(point.x, point.y + 0.3, point.z);
    rockScale.set(rng.range(0.7, 3.1), rng.range(0.5, 1.8), rng.range(0.7, 2.6));
    stoneRocks.setMatrixAt(index, composeMatrix(rockPosition, rng.range(0, Math.PI * 2), rockScale, scratch));
    if (index < volcanicRocks.count) {
      rockPosition.set(point.x + 3.5, point.y + 0.2, point.z - 2);
      volcanicRocks.setMatrixAt(index, composeMatrix(rockPosition, rng.range(0, Math.PI * 2), rockScale, scratch));
    }
  }
  stoneRocks.instanceMatrix.needsUpdate = true;
  volcanicRocks.instanceMatrix.needsUpdate = true;
  stoneRocks.computeBoundingSphere();
  volcanicRocks.computeBoundingSphere();
  group.add(stoneRocks, volcanicRocks);

  const mountainGeometry = new ConeGeometry(1, 1, 7, 4);
  mountainGeometry.translate(0, 0.5, 0);
  const capGeometry = new ConeGeometry(0.47, 0.37, 7, 1);
  capGeometry.translate(0, 0.815, 0);
  geometries.push(mountainGeometry, capGeometry);
  const mountainCount = 18;
  const mountains = makeInstances(
    mountainGeometry,
    volcanicEntry.material,
    mountainCount,
    "distant-mountains-instanced"
  );
  mountains.castShadow = false;
  const caps = makeInstances(capGeometry, snowEntry.material, mountainCount, "snow-caps-instanced");
  caps.castShadow = false;
  const mountainPosition = new Vector3();
  const mountainScale = new Vector3();
  for (let index = 0; index < mountainCount; index++) {
    const angle = (index / mountainCount) * Math.PI * 2;
    const radius = rng.range(115, 145);
    mountainPosition.set(Math.cos(angle) * radius, -2, Math.sin(angle) * radius);
    const height = rng.range(24, 46);
    mountainScale.set(rng.range(14, 24), height, rng.range(14, 24));
    const matrix = composeMatrix(mountainPosition, rng.range(0, Math.PI), mountainScale, scratch);
    mountains.setMatrixAt(index, matrix);
    caps.setMatrixAt(index, matrix);
  }
  mountains.instanceMatrix.needsUpdate = true;
  caps.instanceMatrix.needsUpdate = true;
  mountains.computeBoundingSphere();
  caps.computeBoundingSphere();
  group.add(mountains, caps);

  const postGeometry = new BoxGeometry(0.28, 2.1, 0.28);
  postGeometry.translate(0, 1.05, 0);
  const railGeometry = new BoxGeometry(5.6, 0.18, 0.18);
  railGeometry.translate(0, 1.3, 0);
  geometries.push(postGeometry, railGeometry);
  const fenceMaterial = woodEntry.material.clone();
  fenceMaterial.color = new Color(0x9b8561);
  materials.push(fenceMaterial);
  const fenceSegments = 20;
  const posts = makeInstances(postGeometry, fenceMaterial, fenceSegments * 2, "fence-posts-instanced");
  const rails = makeInstances(railGeometry, fenceMaterial, fenceSegments * 2, "fence-rails-instanced");
  const fencePosition = new Vector3();
  const fenceScale = new Vector3(1, 1, 1);
  let fenceIndex = 0;
  for (let segment = 0; segment < fenceSegments; segment++) {
    const x = -56 + segment * 5.0;
    for (const side of [-1, 1]) {
      const z = pathCenterZ(x) + side * 7.3;
      const y = sampleTerrainHeight(x, z, seed);
      fencePosition.set(x, y, z);
      const angle = Math.atan2(pathCenterZ(x + 0.1) - pathCenterZ(x - 0.1), 0.2);
      const matrix = composeMatrix(fencePosition, angle, fenceScale, scratch);
      posts.setMatrixAt(fenceIndex, matrix);
      rails.setMatrixAt(fenceIndex, matrix);
      fenceIndex++;
    }
  }
  posts.instanceMatrix.needsUpdate = true;
  rails.instanceMatrix.needsUpdate = true;
  posts.computeBoundingSphere();
  rails.computeBoundingSphere();
  group.add(posts, rails);

  // عناصر الميدان التكتيكية للمرحلة الثانية: متاريس شائكة، رايات حرب، صناديق إمداد، ومعالم حجرية
  const barricadeGeometry = fuseParts([
    bakeGeometry(new CylinderGeometry(0.12, 0.12, 3.2, 6), { position: [0, 0.9, 0], rotation: [0, 0, Math.PI / 2] }),
    bakeGeometry(new ConeGeometry(0.11, 2.1, 5), { position: [-0.9, 0.95, 0], rotation: [0.68, 0, 0] }),
    bakeGeometry(new ConeGeometry(0.11, 2.1, 5), { position: [-0.9, 0.95, 0], rotation: [-0.68, 0, 0] }),
    bakeGeometry(new ConeGeometry(0.11, 2.1, 5), { position: [0, 0.95, 0], rotation: [0.68, 0, 0] }),
    bakeGeometry(new ConeGeometry(0.11, 2.1, 5), { position: [0, 0.95, 0], rotation: [-0.68, 0, 0] }),
    bakeGeometry(new ConeGeometry(0.11, 2.1, 5), { position: [0.9, 0.95, 0], rotation: [0.68, 0, 0] }),
    bakeGeometry(new ConeGeometry(0.11, 2.1, 5), { position: [0.9, 0.95, 0], rotation: [-0.68, 0, 0] })
  ]);

  const warStandardGeometry = fuseParts([
    bakeGeometry(new CylinderGeometry(0.07, 0.1, 4.8, 6), { position: [0, 2.4, 0] }),
    bakeGeometry(new BoxGeometry(1.3, 0.1, 0.1), { position: [0, 4.45, 0] }),
    bakeGeometry(new BoxGeometry(1.12, 1.85, 0.06), { position: [0, 3.45, 0] }),
    bakeGeometry(new SphereGeometry(0.16, 6, 5), { position: [0, 4.9, 0] })
  ]);

  const crateGeometry = fuseParts([
    bakeGeometry(new BoxGeometry(1.15, 1.05, 1.15), { position: [0, 0.52, 0] }),
    bakeGeometry(new BoxGeometry(0.85, 0.82, 0.85), { position: [0.78, 0.41, 0.35], rotation: [0, 0.4, 0] })
  ]);

  const waystoneGeometry = fuseParts([
    bakeGeometry(new CylinderGeometry(0.65, 0.82, 0.45, 6), { position: [0, 0.22, 0] }),
    bakeGeometry(new ConeGeometry(0.52, 2.45, 5), { position: [0, 1.55, 0] })
  ]);

  geometries.push(barricadeGeometry, warStandardGeometry, crateGeometry, waystoneGeometry);

  const standardMaterial = snowEntry.material.clone();
  standardMaterial.color = new Color(0x1f4e70);
  standardMaterial.roughness = 0.85;
  materials.push(standardMaterial);

  const barricadeCount = 8;
  const standardCount = 6;
  const crateCount = 6;
  const waystoneCount = 6;

  const barricades = makeInstances(barricadeGeometry, fenceMaterial, barricadeCount, "road-barricades-instanced");
  const standards = makeInstances(warStandardGeometry, standardMaterial, standardCount, "war-standards-instanced");
  const crates = makeInstances(crateGeometry, barkMaterial, crateCount, "supply-crates-instanced");
  const waystones = makeInstances(waystoneGeometry, volcanicEntry.material, waystoneCount, "runic-waystones-instanced");

  const propPos = new Vector3();
  const unitScale = new Vector3(1, 1, 1);

  for (let i = 0; i < barricadeCount; i++) {
    const x = -24 + i * 7.8;
    const side = i % 2 === 0 ? -1 : 1;
    const z = pathCenterZ(x) + side * 5.6;
    propPos.set(x, sampleTerrainHeight(x, z, seed), z);
    barricades.setMatrixAt(i, composeMatrix(propPos, side * 0.38, unitScale, scratch));
  }

  for (let i = 0; i < standardCount; i++) {
    const x = 6 + i * 7.6;
    const side = i % 2 === 0 ? 1 : -1;
    const z = pathCenterZ(x) + side * 6.5;
    propPos.set(x, sampleTerrainHeight(x, z, seed), z);
    standards.setMatrixAt(i, composeMatrix(propPos, Math.PI / 2, unitScale, scratch));
  }

  for (let i = 0; i < crateCount; i++) {
    const x = -12 + i * 9.5;
    const side = i % 2 === 0 ? 1 : -1;
    const z = pathCenterZ(x) + side * 8.4;
    propPos.set(x, sampleTerrainHeight(x, z, seed), z);
    crates.setMatrixAt(i, composeMatrix(propPos, i * 0.7, unitScale, scratch));
  }

  for (let i = 0; i < waystoneCount; i++) {
    const x = -70 + i * 7.2;
    const side = i % 2 === 0 ? -1 : 1;
    const z = pathCenterZ(x) + side * 8.2;
    propPos.set(x, sampleTerrainHeight(x, z, seed), z);
    waystones.setMatrixAt(i, composeMatrix(propPos, i * 0.9, unitScale, scratch));
  }

  const tactical = [barricades, standards, crates, waystones] as const;
  for (const mesh of tactical) {
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  const tacticalCount = barricadeCount + standardCount + crateCount + waystoneCount;

  const motes = createMotes(seed);
  geometries.push(motes.geometry);
  materials.push(motes.material as ShaderMaterial);
  group.add(motes);

  return {
    group,
    grass,
    trees: [trunks, pines, pineTops, crowns],
    rocks: [stoneRocks, volcanicRocks],
    mountains: [mountains, caps],
    fences: [posts, rails],
    tactical,
    tacticalCount,
    motes,
    geometries,
    materials,
    update(elapsedSeconds: number): void {
      const material = motes.material as ShaderMaterial;
      const time = material.uniforms.uTime as { value: number } | undefined;
      if (time) time.value = elapsedSeconds;
    }
  };
}

function createMotes(seed: number): Points {
  const rng = new SeededRng(seed ^ 0xabcdef);
  const count = 90;
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  for (let index = 0; index < count; index++) {
    positions[index * 3] = rng.range(-85, 85);
    positions[index * 3 + 1] = rng.range(2, 15);
    positions[index * 3 + 2] = rng.range(-70, 70);
    phases[index] = rng.range(0, Math.PI * 2);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("aPhase", new BufferAttribute(phases, 1));
  const material = new ShaderMaterial({
    name: "forest-motes",
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute float aPhase;
      uniform float uTime;
      varying float vAlpha;
      void main() {
        vec3 transformed = position;
        transformed.x += sin(uTime * 0.28 + aPhase) * 1.4;
        transformed.y += sin(uTime * 0.52 + aPhase * 1.7) * 0.8;
        vec4 viewPosition = modelViewMatrix * vec4(transformed, 1.0);
        gl_Position = projectionMatrix * viewPosition;
        gl_PointSize = clamp(24.0 / max(1.0, -viewPosition.z), 1.0, 5.0);
        vAlpha = 0.35 + 0.35 * sin(uTime * 0.8 + aPhase);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      void main() {
        float distanceToCenter = length(gl_PointCoord - vec2(0.5));
        float alpha = smoothstep(0.5, 0.08, distanceToCenter) * max(0.0, vAlpha);
        gl_FragColor = vec4(1.0, 0.77, 0.34, alpha);
      }
    `
  });
  const points = new Points(geometry, material);
  points.name = "forest-motes-points";
  points.frustumCulled = false;
  return points;
}

export function collectMotesGeometry(points: Points): BufferGeometry {
  return points.geometry;
}

export function sphereMarkerGeometry(): SphereGeometry {
  return new SphereGeometry(1, 12, 8);
}
