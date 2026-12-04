import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  type Material
} from "three";
import type { MaterialLibrary } from "../materials/textures";
import { distanceToPath, pathCenterZ, sampleTerrainHeight, WORLD_HALF, WORLD_SIZE } from "./heightfield";

export interface TerrainBundle {
  mesh: Mesh;
  road: Mesh;
  geometry: BufferGeometry;
  roadGeometry: BufferGeometry;
  roadMaterial: MeshStandardMaterial;
}

export function createTerrain(seed: number, segments: number, library: MaterialLibrary): TerrainBundle {
  const geometry = new PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segments, segments);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.attributes.position as BufferAttribute;
  const colors = new Float32Array(positions.count * 3);
  const low = new Color(0x557044);
  const meadow = new Color(0x718357);
  const rock = new Color(0x7b8075);
  const peak = new Color(0xdde7df);
  const roadTint = new Color(0x7c6b4a);
  const color = new Color();

  for (let index = 0; index < positions.count; index++) {
    const x = positions.getX(index);
    const z = positions.getZ(index);
    const y = sampleTerrainHeight(x, z, seed);
    positions.setY(index, y);
    const slopeHint =
      Math.abs(sampleTerrainHeight(x + 1.4, z, seed) - y) + Math.abs(sampleTerrainHeight(x, z + 1.4, seed) - y);
    const altitude = Math.max(0, Math.min(1, (y - 7) / 18));
    const rocky = Math.max(0, Math.min(1, slopeHint * 0.34 + altitude * 0.55));
    color.copy(low).lerp(meadow, Math.max(0, Math.min(1, y / 11)));
    color.lerp(rock, rocky * 0.72);
    color.lerp(peak, Math.max(0, Math.min(1, (y - 19) / 10)));
    const roadInfluence = Math.exp(-(distanceToPath(x, z) ** 2) / 22);
    color.lerp(roadTint, roadInfluence * 0.64);
    colors[index * 3] = color.r;
    colors[index * 3 + 1] = color.g;
    colors[index * 3 + 2] = color.b;
  }

  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();

  const grassEntry = library.entries.get("grass");
  if (!grassEntry) throw new Error("خامة العشب مفقودة");
  const material = grassEntry.material.clone();
  material.name = "terrain-layered-grass";
  material.vertexColors = true;
  material.roughness = 0.94;
  material.normalScale.set(0.55, 0.55);

  const mesh = new Mesh(geometry, material);
  mesh.name = "terrain-dawn-forest";
  mesh.receiveShadow = true;
  mesh.castShadow = true;

  const roadGeometry = createRoadGeometry(seed);
  const dirtEntry = library.entries.get("dirt");
  if (!dirtEntry) throw new Error("خامة التراب مفقودة");
  const roadMaterial = dirtEntry.material.clone();
  roadMaterial.name = "road-packed-earth";
  roadMaterial.color = new Color(0xa59371);
  roadMaterial.roughness = 1;
  roadMaterial.polygonOffset = true;
  roadMaterial.polygonOffsetFactor = -1;
  const road = new Mesh(roadGeometry, roadMaterial);
  road.name = "road-stone-path";
  road.receiveShadow = true;

  return { mesh, road, geometry, roadGeometry, roadMaterial };
}

export function createRoadGeometry(seed: number): BufferGeometry {
  const samples = 210;
  const positions = new Float32Array((samples + 1) * 2 * 3);
  const uvs = new Float32Array((samples + 1) * 2 * 2);
  const indices: number[] = [];
  for (let index = 0; index <= samples; index++) {
    const t = index / samples;
    const x = -92 + t * 174;
    const center = pathCenterZ(x);
    const width = 4.3 + Math.sin(t * Math.PI * 8) * 0.28;
    for (const side of [0, 1]) {
      const z = center + (side === 0 ? -width : width);
      const y = sampleTerrainHeight(x, z, seed) + 0.24;
      const vertex = index * 2 + side;
      positions[vertex * 3] = x;
      positions[vertex * 3 + 1] = y;
      positions[vertex * 3 + 2] = z;
      uvs[vertex * 2] = side;
      uvs[vertex * 2 + 1] = t * 24;
    }
    if (index < samples) {
      const a = index * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

export function createRiverbankPatch(seed: number, library: MaterialLibrary): Mesh {
  const geometry = new PlaneGeometry(30, 24, 30, 24);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.attributes.position as BufferAttribute;
  const centerX = -22;
  const centerZ = -32;
  for (let index = 0; index < positions.count; index++) {
    const localX = positions.getX(index);
    const localZ = positions.getZ(index);
    const worldX = localX + centerX;
    const worldZ = localZ + centerZ;
    positions.setXYZ(index, localX, sampleTerrainHeight(worldX, worldZ, seed) + 0.06, localZ);
  }
  geometry.computeVertexNormals();
  const sand = library.entries.get("sand");
  if (!sand) throw new Error("خامة الرمل مفقودة");
  const material = sand.material.clone();
  material.side = DoubleSide;
  material.transparent = true;
  material.opacity = 0.88;
  const mesh = new Mesh(geometry, material);
  mesh.name = "riverbank-sand";
  mesh.position.set(centerX, 0, centerZ);
  mesh.receiveShadow = true;
  return mesh;
}

export function terrainHeightAt(x: number, z: number, seed: number): number {
  return sampleTerrainHeight(x, z, seed);
}

export function worldEdgeHeight(seed: number): number {
  return sampleTerrainHeight(0, WORLD_HALF - 1, seed);
}

export function materialOf(mesh: Mesh): Material {
  return mesh.material as Material;
}
