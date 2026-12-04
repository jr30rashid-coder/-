import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DodecahedronGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  Quaternion,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  type Material
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { MaterialLibrary } from "../materials/textures";
import { SeededRng } from "../utils/rng";
import { pathCenterZ, sampleTerrainHeight } from "./heightfield";

export interface FortressBundle {
  group: Group;
  geometries: readonly BufferGeometry[];
  materials: readonly Material[];
  textures: readonly CanvasTexture[];
  lights: readonly PointLight[];
  lavaMaterials: readonly MeshStandardMaterial[];
  update(elapsedSeconds: number): void;
}

function transformed(
  geometry: BufferGeometry,
  position: readonly [number, number, number],
  rotationY = 0,
  scale?: readonly [number, number, number]
): BufferGeometry {
  const result = geometry.clone();
  const matrix = new Matrix4();
  const quaternion = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), rotationY);
  matrix.compose(new Vector3(...position), quaternion, new Vector3(...(scale ?? [1, 1, 1])));
  result.applyMatrix4(matrix);
  return result;
}

function createBannerTexture(seed: number): CanvasTexture {
  const rng = new SeededRng(seed);
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 384;
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("تعذر إنشاء نسيج الراية");
  context.fillStyle = "#173f59";
  context.fillRect(0, 0, 256, 384);
  context.strokeStyle = "#d9b85f";
  context.lineWidth = 14;
  context.strokeRect(12, 12, 232, 360);
  context.translate(128, 156);
  context.fillStyle = "#f1d27a";
  context.beginPath();
  for (let ray = 0; ray < 16; ray++) {
    const angle = (ray / 16) * Math.PI * 2 - Math.PI / 2;
    const radius = ray % 2 === 0 ? 74 : 45;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (ray === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  }
  context.closePath();
  context.fill();
  context.fillStyle = "#173f59";
  context.beginPath();
  context.arc(0, 0, 33, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = "#f1d27a";
  for (let stitch = 0; stitch < 8; stitch++) {
    context.fillRect(-88 + stitch * 25, 238 + rng.range(-2, 2), 13, 5);
  }
  const texture = new CanvasTexture(canvas);
  texture.name = "banner-dawn-citadel";
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function createFortress(seed: number, library: MaterialLibrary, lowQuality: boolean): FortressBundle {
  const stoneEntry = library.entries.get("stone");
  const volcanicEntry = library.entries.get("volcanic");
  const woodEntry = library.entries.get("wood");
  const metalEntry = library.entries.get("metal");
  const lavaEntry = library.entries.get("lava");
  if (!stoneEntry || !volcanicEntry || !woodEntry || !metalEntry || !lavaEntry) {
    throw new Error("خامات القلعة غير مكتملة");
  }

  const group = new Group();
  group.name = "human-citadel-backdrop";
  const geometries: BufferGeometry[] = [];
  const materials: Material[] = [];
  const textures: CanvasTexture[] = [];
  const lights: PointLight[] = [];
  const lavaMaterials: MeshStandardMaterial[] = [];

  const stoneMaterial = stoneEntry.material.clone();
  stoneMaterial.color = new Color(0xb2b4a7);
  const darkStoneMaterial = volcanicEntry.material.clone();
  darkStoneMaterial.color = new Color(0x8e928a);
  const woodMaterial = woodEntry.material.clone();
  woodMaterial.color = new Color(0x8b7452);
  const metalMaterial = metalEntry.material.clone();
  metalMaterial.color = new Color(0x8c9693);
  materials.push(stoneMaterial, darkStoneMaterial, woodMaterial, metalMaterial);

  const stoneParts: BufferGeometry[] = [];
  const darkStoneParts: BufferGeometry[] = [];
  const woodParts: BufferGeometry[] = [];
  const metalParts: BufferGeometry[] = [];
  const keepX = 72;
  const keepZ = pathCenterZ(keepX);
  const keepY = sampleTerrainHeight(keepX, keepZ, seed);

  // القلعة البعيدة: كتلة هندسية واحدة لكل خامة للحفاظ على عدد منخفض من draw calls.
  stoneParts.push(transformed(new BoxGeometry(25, 13, 22), [keepX, keepY + 6.5, keepZ]));
  stoneParts.push(transformed(new BoxGeometry(18, 8, 16), [keepX + 1, keepY + 17, keepZ]));
  stoneParts.push(transformed(new BoxGeometry(3, 9, 6), [keepX - 13, keepY + 10.5, keepZ - 6]));
  stoneParts.push(transformed(new BoxGeometry(3, 9, 6), [keepX - 13, keepY + 10.5, keepZ + 6]));
  stoneParts.push(transformed(new BoxGeometry(7, 2.2, 11), [keepX - 13.5, keepY + 1, keepZ]));
  stoneParts.push(transformed(new BoxGeometry(27, 2.4, 3), [keepX, keepY + 13.5, keepZ - 10]));
  stoneParts.push(transformed(new BoxGeometry(27, 2.4, 3), [keepX, keepY + 13.5, keepZ + 10]));
  darkStoneParts.push(transformed(new BoxGeometry(5, 3.2, 1), [keepX - 14.6, keepY + 1.8, keepZ]));

  for (const dx of [-10, 10]) {
    for (const dz of [-8, 8]) {
      stoneParts.push(transformed(new CylinderGeometry(3.6, 4.2, 20, 9, 3), [keepX + dx, keepY + 10, keepZ + dz]));
      darkStoneParts.push(transformed(new CylinderGeometry(3.8, 3.8, 1.4, 9), [keepX + dx, keepY + 18.8, keepZ + dz]));
      for (let merlon = 0; merlon < 8; merlon++) {
        const angle = (merlon / 8) * Math.PI * 2;
        stoneParts.push(
          transformed(new BoxGeometry(1.25, 2, 1.25), [
            keepX + dx + Math.cos(angle) * 3.15,
            keepY + 20.4,
            keepZ + dz + Math.sin(angle) * 3.15
          ])
        );
      }
    }
  }

  for (let x = keepX - 12; x <= keepX + 12; x += 3) {
    for (const dz of [-10, 10]) {
      stoneParts.push(transformed(new BoxGeometry(1.5, 2.1, 1.4), [x, keepY + 15.6, keepZ + dz]));
    }
  }

  // بوابة الدخول عند الطرف الغربي للطريق.
  const gateX = -80;
  const gateZ = pathCenterZ(gateX);
  const gateY = sampleTerrainHeight(gateX, gateZ, seed);
  for (const side of [-1, 1]) {
    stoneParts.push(transformed(new CylinderGeometry(3.5, 4.4, 15, 10, 3), [gateX, gateY + 7.5, gateZ + side * 8]));
    darkStoneParts.push(transformed(new CylinderGeometry(3.8, 3.8, 1.2, 10), [gateX, gateY + 14.1, gateZ + side * 8]));
    for (let merlon = 0; merlon < 7; merlon++) {
      const angle = (merlon / 7) * Math.PI * 2;
      stoneParts.push(
        transformed(new BoxGeometry(1.15, 1.8, 1.15), [
          gateX + Math.cos(angle) * 3,
          gateY + 15.5,
          gateZ + side * 8 + Math.sin(angle) * 3
        ])
      );
    }
  }
  stoneParts.push(transformed(new BoxGeometry(7, 3.2, 12.5), [gateX, gateY + 13, gateZ]));
  woodParts.push(transformed(new BoxGeometry(0.65, 7, 7.2), [gateX + 2.8, gateY + 3.5, gateZ]));
  for (let bar = 0; bar < 7; bar++) {
    metalParts.push(transformed(new BoxGeometry(0.22, 4.8, 0.22), [gateX + 3.2, gateY + 2.4, gateZ - 3 + bar]));
  }
  for (let band = 0; band < 4; band++) {
    metalParts.push(transformed(new BoxGeometry(0.28, 0.28, 7.5), [gateX + 3.2, gateY + 1.1 + band * 1.8, gateZ]));
  }

  // جوانب الطريق المؤدية إلى القلعة: كتل حجرية متدرجة وليست بدائل مكعبة مجردة.
  for (let index = 0; index < 18; index++) {
    const x = -64 + index * 7.2;
    const side = index % 2 === 0 ? -1 : 1;
    const z = pathCenterZ(x) + side * 10.5;
    const y = sampleTerrainHeight(x, z, seed);
    stoneParts.push(transformed(new BoxGeometry(2.8, 1.1 + (index % 3) * 0.25, 1.8), [x, y + 0.45, z], index * 0.41));
  }

  const stoneGeometry = mergeGeometries(stoneParts, false);
  const darkStoneGeometry = mergeGeometries(darkStoneParts, false);
  const woodGeometry = mergeGeometries(woodParts, false);
  const metalGeometry = mergeGeometries(metalParts, false);
  geometries.push(stoneGeometry, darkStoneGeometry, woodGeometry, metalGeometry);
  for (const part of [...stoneParts, ...darkStoneParts, ...woodParts, ...metalParts]) part.dispose();

  const stoneMesh = new Mesh(stoneGeometry, stoneMaterial);
  stoneMesh.name = "citadel-stonework";
  stoneMesh.castShadow = true;
  stoneMesh.receiveShadow = true;
  const darkStoneMesh = new Mesh(darkStoneGeometry, darkStoneMaterial);
  darkStoneMesh.name = "citadel-recesses";
  darkStoneMesh.castShadow = true;
  darkStoneMesh.receiveShadow = true;
  const woodMesh = new Mesh(woodGeometry, woodMaterial);
  woodMesh.name = "citadel-gate-timber";
  woodMesh.castShadow = true;
  woodMesh.receiveShadow = true;
  const metalMesh = new Mesh(metalGeometry, metalMaterial);
  metalMesh.name = "citadel-gate-ironwork";
  metalMesh.castShadow = true;
  metalMesh.receiveShadow = true;
  group.add(stoneMesh, darkStoneMesh, woodMesh, metalMesh);

  const bannerTexture = createBannerTexture(seed);
  textures.push(bannerTexture);
  const bannerMaterial = new MeshStandardMaterial({
    map: bannerTexture,
    roughness: 0.92,
    metalness: 0,
    side: 2,
    emissive: new Color(0x101a1d),
    emissiveIntensity: 0.15
  });
  materials.push(bannerMaterial);
  for (const zOffset of [-6, 6]) {
    const bannerGeometry = new PlaneGeometry(4.4, 7.2, 1, 1);
    geometries.push(bannerGeometry);
    const banner = new Mesh(bannerGeometry, bannerMaterial);
    banner.name = "citadel-sun-banner";
    banner.position.set(keepX - 15.6, keepY + 9, keepZ + zOffset);
    banner.rotation.y = -Math.PI / 2;
    group.add(banner);
  }

  const brazierStoneGeometry = new CylinderGeometry(1.05, 1.35, 2.3, 8);
  const bowlGeometry = new CylinderGeometry(1.25, 0.65, 0.8, 10, 1, true);
  const emberGeometry = new SphereGeometry(0.92, 12, 8);
  geometries.push(brazierStoneGeometry, bowlGeometry, emberGeometry);
  const lavaMaterial = lavaEntry.material.clone();
  lavaMaterial.emissiveIntensity = 3.2;
  lavaMaterials.push(lavaMaterial);
  materials.push(lavaMaterial);
  for (const side of [-1, 1]) {
    const x = gateX + 6;
    const z = gateZ + side * 8;
    const y = sampleTerrainHeight(x, z, seed);
    const base = new Mesh(brazierStoneGeometry, stoneMaterial);
    base.name = "brazier-carved-base";
    base.position.set(x, y + 1.15, z);
    base.castShadow = true;
    const bowl = new Mesh(bowlGeometry, metalMaterial);
    bowl.name = "brazier-iron-bowl";
    bowl.position.set(x, y + 2.55, z);
    bowl.castShadow = true;
    const ember = new Mesh(emberGeometry, lavaMaterial);
    ember.name = "brazier-procedural-lava-core";
    ember.scale.set(1, 0.42, 1);
    ember.position.set(x, y + 2.95, z);
    group.add(base, bowl, ember);
    if (!lowQuality) {
      const light = new PointLight(0xff6a26, 42, 24, 2);
      light.name = "brazier-fire-light";
      light.position.set(x, y + 4.1, z);
      lights.push(light);
      group.add(light);
    }
  }

  // أحجار الطريق المصقولة: instancing بدلاً من إنشاء شبكة لكل حجر.
  const cobbleGeometry = new DodecahedronGeometry(1, 0);
  geometries.push(cobbleGeometry);
  const cobbleCount = 90;
  const cobbles = new InstancedMesh(cobbleGeometry, darkStoneMaterial, cobbleCount);
  cobbles.name = "road-cobbles-instanced";
  cobbles.receiveShadow = true;
  const rng = new SeededRng(seed ^ 0x1234);
  const matrix = new Matrix4();
  const quaternion = new Quaternion();
  const position = new Vector3();
  const scale = new Vector3();
  for (let index = 0; index < cobbleCount; index++) {
    const x = -76 + index * 1.75;
    const z = pathCenterZ(x) + rng.range(-4.5, 4.5);
    position.set(x, sampleTerrainHeight(x, z, seed) + 0.04, z);
    quaternion.setFromAxisAngle(new Vector3(0, 1, 0), rng.range(0, Math.PI));
    scale.set(rng.range(0.25, 0.75), rng.range(0.08, 0.22), rng.range(0.22, 0.62));
    matrix.compose(position, quaternion, scale);
    cobbles.setMatrixAt(index, matrix);
  }
  cobbles.instanceMatrix.needsUpdate = true;
  cobbles.computeBoundingSphere();
  group.add(cobbles);

  return {
    group,
    geometries,
    materials,
    textures,
    lights,
    lavaMaterials,
    update(elapsedSeconds: number): void {
      for (let index = 0; index < lavaMaterials.length; index++) {
        const material = lavaMaterials[index];
        if (material) material.emissiveIntensity = 3.1 + Math.sin(elapsedSeconds * 2.1 + index) * 0.35;
      }
      for (let index = 0; index < lights.length; index++) {
        const light = lights[index];
        if (light) light.intensity = 42 + Math.sin(elapsedSeconds * 5.3 + index * 1.7) * 6;
      }
    }
  };
}

export function createCitadelPosition(seed: number): Vector3 {
  const x = 72;
  return new Vector3(x, sampleTerrainHeight(x, pathCenterZ(x), seed), pathCenterZ(x));
}
