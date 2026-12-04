import {
  CanvasTexture,
  Color,
  LinearMipmapLinearFilter,
  MeshStandardMaterial,
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
  Vector2,
  type MeshStandardMaterialParameters
} from "three";
import {
  generateMaterialBuffers,
  getMaterialDefinition,
  MATERIAL_DEFINITIONS,
  type MaterialId
} from "./proceduralPixels";

export const DEFAULT_TEXTURE_SIZE = 512;

export interface ProceduralTextureSet {
  readonly id: MaterialId;
  readonly size: number;
  readonly repeat: readonly [number, number];
  readonly albedo: CanvasTexture;
  readonly normal: CanvasTexture;
  readonly roughness: CanvasTexture;
}

export interface ProceduralFactoryOptions {
  size?: number;
  anisotropy?: number;
  retainPixelSnapshots?: boolean;
}

export interface CreateMaterialOptions {
  repeat?: readonly [number, number];
  size?: number;
  normalScale?: number;
  color?: Color | number | string;
  roughness?: number;
  metalness?: number;
  envMapIntensity?: number;
  overrides?: Omit<
    MeshStandardMaterialParameters,
    "map" | "normalMap" | "roughnessMap" | "normalScale" | "color" | "roughness" | "metalness" | "envMapIntensity"
  >;
}

export interface FactoryMemoryStats {
  activeTextures: number;
  activeMaterials: number;
  cachedSets: number;
  disposedTextures: number;
  disposedMaterials: number;
  estimatedBytes: number;
}

function writeBufferToCanvas(pixels: Uint8ClampedArray, size: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  let context: CanvasRenderingContext2D | null;
  try {
    context = canvas.getContext("2d", { alpha: false, willReadFrequently: false });
  } catch {
    context = null;
  }
  if (context) {
    const imageData =
      typeof ImageData !== "undefined"
        ? new ImageData(new Uint8ClampedArray(pixels), size, size)
        : context.createImageData(size, size);
    if (typeof ImageData === "undefined") {
      imageData.data.set(pixels);
    }
    context.putImageData(imageData, 0, 0);
  }
  return canvas;
}

/**
 * مصنع خفيف الوزن لتوليد نسيجات PBR الإجرائية (Albedo + Normal + Roughness) باستخدام CanvasTexture
 * ودمجها في MeshStandardMaterial مع تتبع كامل لدورة الحياة لمنع تسرب ذاكرة GPU/RAM.
 */
export class ProceduralTextureFactory {
  private readonly defaultSize: number;
  private readonly anisotropy: number;
  private readonly retainPixelSnapshots: boolean;
  private readonly cache = new Map<string, ProceduralTextureSet>();
  private readonly textures = new Set<CanvasTexture>();
  private readonly materials = new Set<MeshStandardMaterial>();
  private disposedTextureCount = 0;
  private disposedMaterialCount = 0;
  private disposed = false;

  constructor(options: ProceduralFactoryOptions = {}) {
    const size = options.size ?? DEFAULT_TEXTURE_SIZE;
    if (!Number.isInteger(size) || size < 4) {
      throw new Error(`حجم النسيج غير صالح: ${size}`);
    }
    this.defaultSize = size;
    this.anisotropy = options.anisotropy ?? 4;
    this.retainPixelSnapshots = options.retainPixelSnapshots ?? false;
  }

  get isDisposed(): boolean {
    return this.disposed;
  }

  getStats(): FactoryMemoryStats {
    let estimatedBytes = 0;
    for (const texture of this.textures) {
      const image = texture.image as { width?: number; height?: number } | undefined;
      const w = image?.width ?? this.defaultSize;
      const h = image?.height ?? this.defaultSize;
      // 4 بايت لكل بكسل + ~33% لسلسلة mipmaps على GPU
      estimatedBytes += Math.round(w * h * 4 * 1.33);
    }
    return {
      activeTextures: this.textures.size,
      activeMaterials: this.materials.size,
      cachedSets: this.cache.size,
      disposedTextures: this.disposedTextureCount,
      disposedMaterials: this.disposedMaterialCount,
      estimatedBytes
    };
  }

  getTextureSet(
    id: MaterialId,
    options: { repeat?: readonly [number, number]; size?: number } = {}
  ): ProceduralTextureSet {
    this.assertAlive();
    getMaterialDefinition(id);
    const size = options.size ?? this.defaultSize;
    const repeat = options.repeat ?? ([2, 2] as const);
    const key = `${id}:${size}:${repeat[0]}x${repeat[1]}`;
    const cached = this.cache.get(key);
    if (cached) return cached;

    const buffers = generateMaterialBuffers(id, size);
    const albedo = this.buildCanvasTexture(buffers.albedo, size, id, "albedo", repeat, true);
    const normal = this.buildCanvasTexture(buffers.normal, size, id, "normal", repeat, false);
    const roughness = this.buildCanvasTexture(buffers.roughness, size, id, "roughness", repeat, false);

    const set: ProceduralTextureSet = {
      id,
      size,
      repeat: [repeat[0], repeat[1]],
      albedo,
      normal,
      roughness
    };
    this.cache.set(key, set);
    return set;
  }

  createMaterial(id: MaterialId, options: CreateMaterialOptions = {}): MeshStandardMaterial {
    this.assertAlive();
    const definition = getMaterialDefinition(id);
    const defaultRepeat = id === "grass" ? ([14, 14] as const) : ([2, 2] as const);
    const textureSetOptions: { repeat: readonly [number, number]; size?: number } = {
      repeat: options.repeat ?? defaultRepeat
    };
    if (options.size !== undefined) {
      textureSetOptions.size = options.size;
    }
    const textures = this.getTextureSet(id, textureSetOptions);

    const normalScaleValue = options.normalScale ?? definition.normalScale;
    const params: MeshStandardMaterialParameters = {
      name: `mat-${id}`,
      map: textures.albedo,
      normalMap: textures.normal,
      normalScale: new Vector2(normalScaleValue, normalScaleValue),
      roughnessMap: textures.roughness,
      roughness: options.roughness ?? 1,
      metalness: options.metalness ?? definition.metalness,
      envMapIntensity: options.envMapIntensity ?? (id === "metal" ? 0.95 : 0.68),
      ...(options.overrides ?? {})
    };

    if (options.color !== undefined) {
      params.color = options.color instanceof Color ? options.color : new Color(options.color);
    }

    if (id === "lava") {
      params.color = params.color ?? new Color(0xffffff);
      params.emissive = new Color(0xff4d0a);
      params.emissiveMap = textures.albedo;
      params.emissiveIntensity = 2.35;
      params.roughness = options.roughness ?? 0.78;
    } else if (id === "metal") {
      params.roughness = options.roughness ?? 0.55;
      params.metalness = options.metalness ?? 0.84;
    } else if (id === "snow") {
      params.roughness = options.roughness ?? 0.76;
    }

    const material = new MeshStandardMaterial(params);
    this.trackMaterial(material);
    return material;
  }

  /** ينشئ جميع مواد المشروع التسع مع إبلاغ اختياري بالتقدم. */
  async warmAll(
    onProgress?: (completed: number, total: number, id: MaterialId) => void,
    yieldBetweenMaterials = false
  ): Promise<ReadonlyMap<MaterialId, { textures: ProceduralTextureSet; material: MeshStandardMaterial }>> {
    this.assertAlive();
    const result = new Map<MaterialId, { textures: ProceduralTextureSet; material: MeshStandardMaterial }>();
    const total = MATERIAL_DEFINITIONS.length * 3;
    let completed = 0;

    for (const definition of MATERIAL_DEFINITIONS) {
      if (yieldBetweenMaterials) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      }
      const repeat = definition.id === "grass" ? ([14, 14] as const) : ([2, 2] as const);
      const textures = this.getTextureSet(definition.id, { repeat });
      const material = this.createMaterial(definition.id, { repeat });
      completed += 3;
      onProgress?.(completed, total, definition.id);
      result.set(definition.id, { textures, material });
    }

    return result;
  }

  disposeMaterial(material: MeshStandardMaterial): void {
    if (!this.materials.has(material)) return;
    material.dispose();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    for (const material of [...this.materials]) {
      material.dispose();
    }
    this.materials.clear();

    for (const texture of [...this.textures]) {
      texture.dispose();
    }
    this.textures.clear();
    this.cache.clear();
  }

  private assertAlive(): void {
    if (this.disposed) {
      throw new Error("تم التخلص من ProceduralTextureFactory ولا يمكن استخدامه بعد dispose()");
    }
  }

  private buildCanvasTexture(
    pixels: Uint8ClampedArray,
    size: number,
    id: MaterialId,
    kind: "albedo" | "normal" | "roughness",
    repeat: readonly [number, number],
    srgb: boolean
  ): CanvasTexture {
    const canvas = writeBufferToCanvas(pixels, size);
    const texture = new CanvasTexture(canvas);
    texture.name = `procedural-${id}-${kind}`;
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.repeat.set(repeat[0], repeat[1]);
    texture.anisotropy = this.anisotropy;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
    if (this.retainPixelSnapshots) {
      texture.userData.pixels = pixels;
    }
    texture.needsUpdate = true;
    this.trackTexture(texture);
    return texture;
  }

  private trackTexture(texture: CanvasTexture): void {
    if (this.textures.has(texture)) return;
    this.textures.add(texture);
    const onDispose = (): void => {
      texture.removeEventListener("dispose", onDispose);
      if (this.textures.delete(texture)) {
        this.disposedTextureCount++;
      }
      delete texture.userData.pixels;
      const canvas = texture.image as HTMLCanvasElement | undefined;
      if (canvas && typeof canvas.width === "number") {
        canvas.width = 0;
        canvas.height = 0;
      }
    };
    texture.addEventListener("dispose", onDispose);
  }

  private trackMaterial(material: MeshStandardMaterial): void {
    if (this.materials.has(material)) return;
    this.materials.add(material);
    const onDispose = (): void => {
      material.removeEventListener("dispose", onDispose);
      if (this.materials.delete(material)) {
        this.disposedMaterialCount++;
      }
    };
    material.addEventListener("dispose", onDispose);
  }
}
