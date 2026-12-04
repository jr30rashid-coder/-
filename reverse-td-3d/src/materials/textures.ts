import type { CanvasTexture, MeshStandardMaterial } from "three";
import { type MaterialId } from "./proceduralPixels";
import { DEFAULT_TEXTURE_SIZE, ProceduralTextureFactory, type ProceduralTextureSet } from "./ProceduralTextureFactory";

export const TEXTURE_SIZE = DEFAULT_TEXTURE_SIZE;

export interface TextureSet {
  albedo: CanvasTexture;
  normal: CanvasTexture;
  roughness: CanvasTexture;
}

export interface MaterialEntry {
  id: MaterialId;
  textures: TextureSet;
  material: MeshStandardMaterial;
}

export interface MaterialLibrary {
  factory: ProceduralTextureFactory;
  entries: ReadonlyMap<MaterialId, MaterialEntry>;
  textureCount: number;
  dispose(): void;
}

export type LoadProgress = (completed: number, total: number, label: string) => void;

export { ProceduralTextureFactory, type ProceduralTextureSet };

/** إنشاء مكتبة المواد التسع (27 خريطة CanvasTexture محلية 512px) عبر ProceduralTextureFactory. */
export async function createMaterialLibrary(onProgress?: LoadProgress, size = TEXTURE_SIZE): Promise<MaterialLibrary> {
  const factory = new ProceduralTextureFactory({ size });
  const warmed = await factory.warmAll(onProgress, true);
  const entries = new Map<MaterialId, MaterialEntry>();

  for (const [id, item] of warmed.entries()) {
    entries.set(id, {
      id,
      textures: {
        albedo: item.textures.albedo,
        normal: item.textures.normal,
        roughness: item.textures.roughness
      },
      material: item.material
    });
  }

  return {
    factory,
    entries,
    textureCount: factory.getStats().activeTextures,
    dispose(): void {
      factory.dispose();
      entries.clear();
    }
  };
}
