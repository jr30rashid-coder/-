import { describe, expect, it, vi } from "vitest";
import {
  CanvasTexture,
  LinearMipmapLinearFilter,
  MeshStandardMaterial,
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace
} from "three";
import { MATERIAL_DEFINITIONS, type MaterialId } from "../../src/materials/proceduralPixels";
import { ProceduralTextureFactory } from "../../src/materials/ProceduralTextureFactory";
import { createMaterialLibrary } from "../../src/materials/textures";

function averageChannel(pixels: Uint8ClampedArray, channelOffset: 0 | 1 | 2): number {
  let sum = 0;
  const count = pixels.length / 4;
  for (let i = 0; i < pixels.length; i += 4) {
    sum += pixels[i + channelOffset] ?? 0;
  }
  return sum / count;
}

describe("ProceduralTextureFactory", () => {
  it("validates texture size options", () => {
    expect(() => new ProceduralTextureFactory({ size: 2 })).toThrow(/غير صالح/);
    expect(() => new ProceduralTextureFactory({ size: 3.5 })).toThrow(/غير صالح/);
  });

  it("creates valid CanvasTexture maps (albedo, normal, roughness) with tangent-space normals", () => {
    const factory = new ProceduralTextureFactory({ size: 64, anisotropy: 4, retainPixelSnapshots: true });
    const coreMaterials: readonly MaterialId[] = ["stone", "volcanic", "metal", "wood", "lava"];

    for (const id of coreMaterials) {
      const set = factory.getTextureSet(id, { repeat: [3, 3] });
      expect(set.id).toBe(id);
      expect(set.size).toBe(64);
      expect(set.albedo).toBeInstanceOf(CanvasTexture);
      expect(set.normal).toBeInstanceOf(CanvasTexture);
      expect(set.roughness).toBeInstanceOf(CanvasTexture);

      expect(set.albedo.colorSpace).toBe(SRGBColorSpace);
      expect(set.normal.colorSpace).toBe(NoColorSpace);
      expect(set.roughness.colorSpace).toBe(NoColorSpace);

      for (const tex of [set.albedo, set.normal, set.roughness]) {
        expect(tex.wrapS).toBe(RepeatWrapping);
        expect(tex.wrapT).toBe(RepeatWrapping);
        expect(tex.repeat.x).toBe(3);
        expect(tex.repeat.y).toBe(3);
        expect(tex.minFilter).toBe(LinearMipmapLinearFilter);
        expect(tex.anisotropy).toBe(4);
        const canvas = tex.image;
        expect(canvas.width).toBe(64);
        expect(canvas.height).toBe(64);
      }

      const normalPixels = set.normal.userData.pixels as Uint8ClampedArray;
      expect(normalPixels).toBeInstanceOf(Uint8ClampedArray);
      expect(normalPixels.length).toBe(64 * 64 * 4);

      let hasReliefVariation = false;
      for (let i = 0; i < normalPixels.length; i += 4) {
        const nx = ((normalPixels[i] ?? 128) / 255) * 2 - 1;
        const ny = ((normalPixels[i + 1] ?? 128) / 255) * 2 - 1;
        const nz = ((normalPixels[i + 2] ?? 255) / 255) * 2 - 1;
        const length = Math.hypot(nx, ny, nz);
        expect(nz).toBeGreaterThan(0);
        expect(length).toBeGreaterThan(0.95);
        expect(length).toBeLessThan(1.05);
        if (Math.abs(nx) > 0.05 || Math.abs(ny) > 0.05) {
          hasReliefVariation = true;
        }
      }
      expect(hasReliefVariation).toBe(true);
    }

    const metalRough = averageChannel(
      factory.getTextureSet("metal", { repeat: [3, 3] }).roughness.userData.pixels as Uint8ClampedArray,
      0
    );
    const volcanicRough = averageChannel(
      factory.getTextureSet("volcanic", { repeat: [3, 3] }).roughness.userData.pixels as Uint8ClampedArray,
      0
    );
    expect(metalRough).toBeLessThan(volcanicRough);

    factory.dispose();
  });

  it("integrates procedural textures into MeshStandardMaterial with normalMap and roughnessMap", () => {
    const factory = new ProceduralTextureFactory({ size: 32 });

    const stoneMat = factory.createMaterial("stone", { color: 0xb2b4a7, normalScale: 1.2 });
    const stoneSet = factory.getTextureSet("stone", { repeat: [2, 2] });
    expect(stoneMat).toBeInstanceOf(MeshStandardMaterial);
    expect(stoneMat.map).toBe(stoneSet.albedo);
    expect(stoneMat.normalMap).toBe(stoneSet.normal);
    expect(stoneMat.roughnessMap).toBe(stoneSet.roughness);
    expect(stoneMat.normalScale.x).toBeCloseTo(1.2, 5);
    expect(stoneMat.normalScale.y).toBeCloseTo(1.2, 5);
    expect(stoneMat.metalness).toBeLessThan(0.15);

    const metalMat = factory.createMaterial("metal");
    expect(metalMat).toBeInstanceOf(MeshStandardMaterial);
    expect(metalMat.normalMap).toBeInstanceOf(CanvasTexture);
    expect(metalMat.roughnessMap).toBeInstanceOf(CanvasTexture);
    expect(metalMat.metalness).toBeGreaterThan(0.8);
    expect(metalMat.roughness).toBeLessThan(0.7);

    const grassMat = factory.createMaterial("grass");
    expect(grassMat.map?.repeat.x).toBe(14);
    expect(grassMat.map?.repeat.y).toBe(14);

    const snowMat = factory.createMaterial("snow");
    expect(snowMat.roughness).toBeCloseTo(0.76, 5);

    const lavaMat = factory.createMaterial("lava");
    expect(lavaMat.emissiveMap).toBe(lavaMat.map);
    expect(lavaMat.emissiveIntensity).toBeGreaterThan(2);

    factory.dispose();
  });

  it("deduplicates cached texture sets to keep memory footprint lightweight", () => {
    const factory = new ProceduralTextureFactory({ size: 32 });
    const m1 = factory.createMaterial("volcanic", { repeat: [2, 2] });
    const m2 = factory.createMaterial("volcanic", { repeat: [2, 2], color: 0x555555 });
    const m3 = factory.createMaterial("volcanic", { repeat: [4, 4], size: 16 });

    expect(m1.map).toBe(m2.map);
    expect(m1.normalMap).toBe(m2.normalMap);
    expect(m1.roughnessMap).toBe(m2.roughnessMap);
    expect(m3.map).not.toBe(m1.map);

    const stats = factory.getStats();
    expect(stats.cachedSets).toBe(2);
    expect(stats.activeTextures).toBe(6);
    expect(stats.activeMaterials).toBe(3);
    expect(stats.estimatedBytes).toBeGreaterThan(0);

    factory.dispose();
  });

  it("disposes all textures and materials cleanly with zero memory leaks", () => {
    const factory = new ProceduralTextureFactory({ size: 32, retainPixelSnapshots: true });
    const stoneMat = factory.createMaterial("stone");
    const stoneAltMat = factory.createMaterial("stone", { color: 0x999999 });
    const metalMat = factory.createMaterial("metal");

    const stoneSet = factory.getTextureSet("stone", { repeat: [2, 2] });
    const metalSet = factory.getTextureSet("metal", { repeat: [2, 2] });
    const allTextures = [
      stoneSet.albedo,
      stoneSet.normal,
      stoneSet.roughness,
      metalSet.albedo,
      metalSet.normal,
      metalSet.roughness
    ];

    const textureSpies = allTextures.map((tex) => vi.spyOn(tex, "dispose"));
    const materialSpies = [stoneMat, stoneAltMat, metalMat].map((mat) => vi.spyOn(mat, "dispose"));
    let textureDisposeEvents = 0;
    let materialDisposeEvents = 0;
    for (const tex of allTextures) {
      tex.addEventListener("dispose", () => {
        textureDisposeEvents++;
      });
    }
    for (const mat of [stoneMat, stoneAltMat, metalMat]) {
      mat.addEventListener("dispose", () => {
        materialDisposeEvents++;
      });
    }

    // التخلص من مادة واحدة يجب ألا يتلف النسيج المشترك مع المواد الأخرى النشطة
    factory.disposeMaterial(stoneAltMat);
    expect(factory.getStats().activeMaterials).toBe(2);
    expect(factory.getStats().disposedMaterials).toBe(1);
    expect(factory.getStats().activeTextures).toBe(6);

    // تجاهل مادة غير متتبعة بأمان
    const externalMat = new MeshStandardMaterial();
    factory.disposeMaterial(externalMat);
    externalMat.dispose();

    // التخلص الكامل من المصنع وجميع النسيجات والمواد والذاكرة المؤقتة
    factory.dispose();
    expect(factory.isDisposed).toBe(true);

    for (const spy of textureSpies) expect(spy).toHaveBeenCalledTimes(1);
    for (const spy of materialSpies) expect(spy).toHaveBeenCalledTimes(1);
    expect(textureDisposeEvents).toBe(6);
    expect(materialDisposeEvents).toBe(3);

    for (const tex of allTextures) {
      expect(tex.userData.pixels).toBeUndefined();
      const canvas = tex.image;
      expect(canvas.width).toBe(0);
      expect(canvas.height).toBe(0);
    }

    expect(factory.getStats()).toEqual({
      activeTextures: 0,
      activeMaterials: 0,
      cachedSets: 0,
      disposedTextures: 6,
      disposedMaterials: 3,
      estimatedBytes: 0
    });

    // استدعاء dispose مرة ثانية آمن ولا يضاعف التخلص
    factory.dispose();
    expect(factory.getStats().disposedTextures).toBe(6);

    // منع الاستخدام بعد التخلص
    expect(() => factory.createMaterial("stone")).toThrow(/تم التخلص/);
    expect(() => factory.getTextureSet("stone")).toThrow(/تم التخلص/);
  });

  it("warms and disposes the full nine-material library cleanly", async () => {
    const steps: string[] = [];
    const library = await createMaterialLibrary((completed, total, label) => {
      steps.push(`${completed}/${total}:${label}`);
    }, 16);

    expect(library.entries.size).toBe(MATERIAL_DEFINITIONS.length);
    expect(library.textureCount).toBe(27);
    expect(steps).toHaveLength(9);
    expect(steps[steps.length - 1]).toBe("27/27:lava");

    for (const def of MATERIAL_DEFINITIONS) {
      const entry = library.entries.get(def.id);
      expect(entry).toBeDefined();
      expect(entry?.material).toBeInstanceOf(MeshStandardMaterial);
      expect(entry?.material.normalMap).toBe(entry?.textures.normal);
      expect(entry?.material.roughnessMap).toBe(entry?.textures.roughness);
    }

    library.dispose();
    expect(library.entries.size).toBe(0);
    expect(library.factory.getStats().activeTextures).toBe(0);
    expect(library.factory.getStats().activeMaterials).toBe(0);
  });
});
