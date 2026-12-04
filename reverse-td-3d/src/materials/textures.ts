import {
  CanvasTexture,
  Color,
  LinearMipmapLinearFilter,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  type Material,
  type Texture
} from "three";
import { MATERIAL_DEFINITIONS, sampleMaterial, type MaterialId, type MapKind } from "./proceduralPixels";

export const TEXTURE_SIZE = 512;

export interface TextureSet {
  albedo: CanvasTexture;
  height: CanvasTexture;
  roughness: CanvasTexture;
}

export interface MaterialEntry {
  id: MaterialId;
  textures: TextureSet;
  material: MeshStandardMaterial | MeshPhysicalMaterial;
}

export interface MaterialLibrary {
  entries: ReadonlyMap<MaterialId, MaterialEntry>;
  textureCount: number;
  dispose(): void;
}

export type LoadProgress = (completed: number, total: number, label: string) => void;

function createCanvas(size: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

function configureTexture(
  texture: CanvasTexture,
  id: MaterialId,
  kind: MapKind,
  repeat: readonly [number, number]
): CanvasTexture {
  texture.name = `procedural-${id}-${kind}`;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.repeat.set(repeat[0], repeat[1]);
  texture.anisotropy = 4;
  texture.minFilter = LinearMipmapLinearFilter;
  if (kind === "albedo") texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function createSurface(): { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D; image: ImageData } {
  const canvas = createCanvas(TEXTURE_SIZE);
  const context = canvas.getContext("2d", { alpha: false, willReadFrequently: false });
  if (!context) throw new Error("تعذر إنشاء سياق Canvas للخامات");
  return { canvas, context, image: context.createImageData(TEXTURE_SIZE, TEXTURE_SIZE) };
}

/** يولد الخرائط الثلاث في تمريرة واحدة حتى لا يُحسب ضجيج البكسل ثلاث مرات. */
export function createMaterialTextureSet(id: MaterialId, repeat: readonly [number, number] = [1, 1]): TextureSet {
  const surfaces = {
    albedo: createSurface(),
    height: createSurface(),
    roughness: createSurface()
  } as const;
  for (let y = 0; y < TEXTURE_SIZE; y++) {
    for (let x = 0; x < TEXTURE_SIZE; x++) {
      const offset = (y * TEXTURE_SIZE + x) * 4;
      for (const kind of ["albedo", "height", "roughness"] as const) {
        const [r, g, b] = sampleMaterial(id, kind, x, y, TEXTURE_SIZE);
        const data = surfaces[kind].image.data;
        data[offset] = r;
        data[offset + 1] = g;
        data[offset + 2] = b;
        data[offset + 3] = 255;
      }
    }
  }
  const textures = {} as TextureSet;
  for (const kind of ["albedo", "height", "roughness"] as const) {
    const surface = surfaces[kind];
    surface.context.putImageData(surface.image, 0, 0);
    textures[kind] = configureTexture(new CanvasTexture(surface.canvas), id, kind, repeat);
  }
  return textures;
}

export function createMaterialTexture(
  id: MaterialId,
  kind: MapKind,
  repeat: readonly [number, number] = [1, 1]
): CanvasTexture {
  const canvas = createCanvas(TEXTURE_SIZE);
  const context = canvas.getContext("2d", { alpha: false, willReadFrequently: false });
  if (!context) throw new Error("تعذر إنشاء سياق Canvas للخامات");
  const image = context.createImageData(TEXTURE_SIZE, TEXTURE_SIZE);
  for (let y = 0; y < TEXTURE_SIZE; y++) {
    for (let x = 0; x < TEXTURE_SIZE; x++) {
      const [r, g, b] = sampleMaterial(id, kind, x, y, TEXTURE_SIZE);
      const offset = (y * TEXTURE_SIZE + x) * 4;
      image.data[offset] = r;
      image.data[offset + 1] = g;
      image.data[offset + 2] = b;
      image.data[offset + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  return configureTexture(new CanvasTexture(canvas), id, kind, repeat);
}

function makeMaterial(id: MaterialId, textures: TextureSet): MeshStandardMaterial | MeshPhysicalMaterial {
  const shared = {
    map: textures.albedo,
    bumpMap: textures.height,
    roughnessMap: textures.roughness,
    name: `mat-${id}`,
    envMapIntensity: 0.65
  } as const;

  if (id === "snow") {
    return new MeshPhysicalMaterial({
      ...shared,
      roughness: 0.78,
      clearcoat: 0.18,
      clearcoatRoughness: 0.72,
      sheen: 0.24,
      sheenColor: new Color(0xdff4ff)
    });
  }
  if (id === "metal") {
    return new MeshPhysicalMaterial({
      ...shared,
      metalness: 0.82,
      roughness: 0.48,
      clearcoat: 0.3,
      clearcoatRoughness: 0.38
    });
  }
  if (id === "lava") {
    return new MeshStandardMaterial({
      ...shared,
      color: 0xffffff,
      emissive: new Color(0xff4d0a),
      emissiveMap: textures.albedo,
      emissiveIntensity: 2.35,
      roughness: 0.78,
      metalness: 0.08
    });
  }
  if (id === "wood") return new MeshStandardMaterial({ ...shared, roughness: 1, bumpScale: 0.32 });
  if (id === "stone" || id === "volcanic") {
    return new MeshStandardMaterial({ ...shared, roughness: 1, bumpScale: 0.58 });
  }
  return new MeshStandardMaterial({ ...shared, roughness: 1, bumpScale: 0.22 });
}

/** إنشاء 27 خريطة محلية 512px، بلا أي طلب شبكي وقت التشغيل. */
export async function createMaterialLibrary(onProgress?: LoadProgress): Promise<MaterialLibrary> {
  const entries = new Map<MaterialId, MaterialEntry>();
  const total = MATERIAL_DEFINITIONS.length * 3;
  let completed = 0;
  let textureCount = 0;

  for (const definition of MATERIAL_DEFINITIONS) {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const repeat = definition.id === "grass" ? ([14, 14] as const) : ([2, 2] as const);
    const textures = createMaterialTextureSet(definition.id, repeat);
    textureCount += 3;
    completed += 3;
    onProgress?.(completed, total, definition.id);
    entries.set(definition.id, {
      id: definition.id,
      textures,
      material: makeMaterial(definition.id, textures)
    });
  }

  return {
    entries,
    textureCount,
    dispose(): void {
      const disposed = new Set<Texture | Material>();
      for (const entry of entries.values()) {
        const textures: readonly CanvasTexture[] = [
          entry.textures.albedo,
          entry.textures.height,
          entry.textures.roughness
        ];
        for (const texture of textures) {
          if (!disposed.has(texture)) {
            texture.dispose();
            disposed.add(texture);
          }
        }
        if (!disposed.has(entry.material)) {
          entry.material.dispose();
          disposed.add(entry.material);
        }
      }
      entries.clear();
    }
  };
}
