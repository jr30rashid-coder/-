import type { BufferGeometry, Material, Object3D, Texture } from "three";

export interface DisposableBundle {
  geometries?: readonly BufferGeometry[];
  materials?: readonly Material[];
  textures?: readonly Texture[];
}

export function disposeBundles(bundles: readonly DisposableBundle[]): void {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  const textures = new Set<Texture>();
  for (const bundle of bundles) {
    for (const geometry of bundle.geometries ?? []) geometries.add(geometry);
    for (const material of bundle.materials ?? []) materials.add(material);
    for (const texture of bundle.textures ?? []) textures.add(texture);
  }
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
  for (const texture of textures) texture.dispose();
}

export function disposeObject(root: Object3D): void {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  const textures = new Set<Texture>();
  root.traverse((object) => {
    const candidate = object as Object3D & {
      geometry?: BufferGeometry;
      material?: Material | Material[];
    };
    if (candidate.geometry) geometries.add(candidate.geometry);
    const list = Array.isArray(candidate.material)
      ? candidate.material
      : candidate.material
        ? [candidate.material]
        : [];
    for (const material of list) {
      materials.add(material);
      for (const value of Object.values(material)) {
        if (value && typeof value === "object" && "isTexture" in value) {
          textures.add(value as Texture);
        }
      }
    }
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
  for (const texture of textures) texture.dispose();
}
