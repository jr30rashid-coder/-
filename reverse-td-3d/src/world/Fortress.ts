import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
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
import { getStructureDamageMetrics, type DamageState } from "../entities/poseMath";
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
  update(elapsedSeconds: number, damageState?: DamageState, gateBreached?: boolean): void;
}

const CITADEL_CLEAN_STONE = new Color(0xb6b8ab);
const CITADEL_SCORCHED_STONE = new Color(0x55514b);

function transformed(
  geometry: BufferGeometry,
  position: readonly [number, number, number],
  rotationY = 0,
  scale?: readonly [number, number, number]
): BufferGeometry {
  const result = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  geometry.dispose();
  const matrix = new Matrix4();
  const quaternion = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), rotationY);
  matrix.compose(new Vector3(...position), quaternion, new Vector3(...(scale ?? [1, 1, 1])));
  result.applyMatrix4(matrix);
  result.computeVertexNormals();
  return result;
}

function createBannerTexture(seed: number): CanvasTexture {
  const rng = new SeededRng(seed);
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 384;
  let context: CanvasRenderingContext2D | null;
  try {
    context = canvas.getContext("2d", { alpha: false });
  } catch {
    context = null;
  }
  if (context) {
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
  const snowEntry = library.entries.get("snow");
  if (!stoneEntry || !volcanicEntry || !woodEntry || !metalEntry || !lavaEntry || !snowEntry) {
    throw new Error("خامات القلعة غير مكتملة");
  }

  const group = new Group();
  group.name = "human-dawn-citadel";
  const geometries: BufferGeometry[] = [];
  const materials: Material[] = [];
  const textures: CanvasTexture[] = [];
  const lights: PointLight[] = [];
  const lavaMaterials: MeshStandardMaterial[] = [];

  const stoneMaterial = stoneEntry.material.clone();
  stoneMaterial.color.copy(CITADEL_CLEAN_STONE);
  const darkStoneMaterial = volcanicEntry.material.clone();
  darkStoneMaterial.color = new Color(0x7c807a);
  const woodMaterial = woodEntry.material.clone();
  woodMaterial.color = new Color(0x836b49);
  const metalMaterial = metalEntry.material.clone();
  metalMaterial.color = new Color(0x8c9693);
  const roofMaterial = snowEntry.material.clone();
  roofMaterial.color = new Color(0x214c6b);
  roofMaterial.roughness = 0.72;
  const goldMaterial = metalEntry.material.clone();
  goldMaterial.color = new Color(0xe3bd63);
  goldMaterial.metalness = 0.88;
  goldMaterial.roughness = 0.28;
  materials.push(stoneMaterial, darkStoneMaterial, woodMaterial, metalMaterial, roofMaterial, goldMaterial);

  const stoneParts: BufferGeometry[] = [];
  const darkStoneParts: BufferGeometry[] = [];
  const crownStoneParts: BufferGeometry[] = [];
  const roofParts: BufferGeometry[] = [];
  const goldParts: BufferGeometry[] = [];
  const woodParts: BufferGeometry[] = [];

  const keepX = 74;
  const keepZ = pathCenterZ(keepX);
  const keepY = sampleTerrainHeight(keepX, keepZ, seed);

  // الكتلة الرئيسية للقلعة (تبقى قائمة مع آثار الحصار)
  stoneParts.push(transformed(new BoxGeometry(26, 13.5, 23), [keepX, keepY + 6.75, keepZ]));
  stoneParts.push(transformed(new BoxGeometry(18.5, 8.5, 16.5), [keepX + 1.5, keepY + 17.2, keepZ]));
  stoneParts.push(transformed(new BoxGeometry(3.2, 9.5, 6.2), [keepX - 13.4, keepY + 10.6, keepZ - 6.2]));
  stoneParts.push(transformed(new BoxGeometry(3.2, 9.5, 6.2), [keepX - 13.4, keepY + 10.6, keepZ + 6.2]));
  stoneParts.push(transformed(new BoxGeometry(7.5, 2.4, 11.5), [keepX - 14, keepY + 1.1, keepZ]));
  darkStoneParts.push(transformed(new BoxGeometry(5.2, 4.4, 1.2), [keepX - 14.8, keepY + 2.4, keepZ]));

  // الأبراج الركنية الأربعة للقلعة
  for (const dx of [-10.5, 10.5]) {
    for (const dz of [-8.5, 8.5]) {
      stoneParts.push(transformed(new CylinderGeometry(3.6, 4.3, 19.5, 10, 2), [keepX + dx, keepY + 9.75, keepZ + dz]));
      darkStoneParts.push(transformed(new CylinderGeometry(3.9, 3.9, 1.3, 10), [keepX + dx, keepY + 18.8, keepZ + dz]));
      roofParts.push(transformed(new ConeGeometry(4.55, 6.4, 10), [keepX + dx, keepY + 22.6, keepZ + dz]));
      goldParts.push(transformed(new CylinderGeometry(0.14, 0.24, 2.1, 6), [keepX + dx, keepY + 26.4, keepZ + dz]));
    }
  }

  // البرج المقدس الأوسط وتيجان الشرفات (قابلة للانهيار في حالة التدمير)
  crownStoneParts.push(transformed(new CylinderGeometry(3.4, 4.1, 8.5, 8), [keepX + 2, keepY + 24.5, keepZ]));
  roofParts.push(transformed(new ConeGeometry(4.3, 6.8, 8), [keepX + 2, keepY + 31.8, keepZ]));
  goldParts.push(transformed(new SphereGeometry(0.62, 8, 6), [keepX + 2, keepY + 35.6, keepZ]));

  for (let x = keepX - 12; x <= keepX + 12; x += 3) {
    for (const dz of [-10.6, 10.6]) {
      crownStoneParts.push(transformed(new BoxGeometry(1.5, 2.1, 1.4), [x, keepY + 14.4, keepZ + dz]));
    }
  }

  // البوابة الأمامية المحصنة (Barbican Gatehouse) عند شرق الطريق (x = 53)
  const gateX = 53;
  const gateZ = pathCenterZ(gateX);
  const gateY = sampleTerrainHeight(gateX, gateZ, seed);
  for (const side of [-1, 1]) {
    stoneParts.push(
      transformed(new CylinderGeometry(3.5, 4.3, 14.5, 10, 2), [gateX, gateY + 7.25, gateZ + side * 8.4])
    );
    darkStoneParts.push(
      transformed(new CylinderGeometry(3.8, 3.8, 1.15, 10), [gateX, gateY + 13.8, gateZ + side * 8.4])
    );
    // أسوار ستائرية تربط البوابة الأمامية بالقلعة الرئيسية
    stoneParts.push(
      transformed(new BoxGeometry(17.5, 8.6, 2.4), [(gateX + keepX) * 0.5 - 1, gateY + 4.3, gateZ + side * 9.2])
    );
    for (let merlon = 0; merlon < 7; merlon++) {
      const angle = (merlon / 7) * Math.PI * 2;
      crownStoneParts.push(
        transformed(new BoxGeometry(1.1, 1.75, 1.1), [
          gateX + Math.cos(angle) * 3.05,
          gateY + 15.2,
          gateZ + side * 8.4 + Math.sin(angle) * 3.05
        ])
      );
    }
  }
  crownStoneParts.push(transformed(new BoxGeometry(6.8, 3.4, 13.2), [gateX, gateY + 12.6, gateZ]));
  goldParts.push(transformed(new SphereGeometry(0.75, 8, 6), [gateX - 3.5, gateY + 12.8, gateZ], 0, [0.35, 1, 1]));
  woodParts.push(transformed(new BoxGeometry(0.7, 6.8, 7.4), [gateX + 2.4, gateY + 3.4, gateZ]));

  // دعامات حجرية متدرجة على حافتي الطريق
  for (let index = 0; index < 16; index++) {
    const x = -62 + index * 7.1;
    const side = index % 2 === 0 ? -1 : 1;
    const z = pathCenterZ(x) + side * 9.8;
    const y = sampleTerrainHeight(x, z, seed);
    stoneParts.push(transformed(new BoxGeometry(2.5, 0.95 + (index % 3) * 0.22, 1.6), [x, y + 0.4, z], index * 0.41));
  }

  const stoneGeometry = mergeGeometries(stoneParts, false);
  const darkStoneGeometry = mergeGeometries(darkStoneParts, false);
  const crownGeometry = mergeGeometries(crownStoneParts, false);
  const roofGeometry = mergeGeometries(roofParts, false);
  const goldGeometry = mergeGeometries(goldParts, false);
  const woodGeometry = mergeGeometries(woodParts, false);
  geometries.push(stoneGeometry, darkStoneGeometry, crownGeometry, roofGeometry, goldGeometry, woodGeometry);
  for (const part of [...stoneParts, ...darkStoneParts, ...crownStoneParts, ...roofParts, ...goldParts, ...woodParts]) {
    part.dispose();
  }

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

  const crownGroup = new Group();
  crownGroup.name = "citadel-destructible-crowns";
  const crownMesh = new Mesh(crownGeometry, stoneMaterial);
  crownMesh.castShadow = true;
  crownMesh.receiveShadow = true;
  const roofMesh = new Mesh(roofGeometry, roofMaterial);
  roofMesh.castShadow = true;
  roofMesh.receiveShadow = true;
  const goldMesh = new Mesh(goldGeometry, goldMaterial);
  goldMesh.castShadow = true;
  crownGroup.add(crownMesh, roofMesh, goldMesh);

  group.add(stoneMesh, darkStoneMesh, woodMesh, crownGroup);

  // البوابة الحديدية المنزلقة (Portcullis) القابلة للتحطم
  const portcullisParts: BufferGeometry[] = [];
  for (let bar = 0; bar < 7; bar++) {
    portcullisParts.push(transformed(new BoxGeometry(0.22, 5.4, 0.22), [0, 2.7, -3 + bar]));
  }
  for (let band = 0; band < 4; band++) {
    portcullisParts.push(transformed(new BoxGeometry(0.28, 0.28, 7.4), [0, 1.0 + band * 1.6, 0]));
  }
  const portcullisGeo = mergeGeometries(portcullisParts, false);
  for (const part of portcullisParts) part.dispose();
  geometries.push(portcullisGeo);
  const portcullisMesh = new Mesh(portcullisGeo, metalMaterial);
  portcullisMesh.name = "citadel-portcullis";
  portcullisMesh.castShadow = true;
  portcullisMesh.position.set(gateX - 1.2, gateY + 0.6, gateZ);
  group.add(portcullisMesh);

  // رايات الشمس الملكية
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
  const banners: Mesh[] = [];
  for (const zOffset of [-6.2, 6.2]) {
    const bannerGeometry = new PlaneGeometry(4.2, 7.0, 1, 1);
    geometries.push(bannerGeometry);
    const banner = new Mesh(bannerGeometry, bannerMaterial);
    banner.name = "citadel-sun-banner";
    banner.position.set(keepX - 15.2, keepY + 9.2, keepZ + zOffset);
    banner.rotation.y = -Math.PI / 2;
    banners.push(banner);
    group.add(banner);
  }

  // مشاعل البوابة الأمامية
  const brazierStoneGeometry = new CylinderGeometry(1.05, 1.35, 2.3, 8);
  const bowlGeometry = new CylinderGeometry(1.25, 0.65, 0.8, 10, 1, true);
  const emberGeometry = new SphereGeometry(0.92, 12, 8);
  geometries.push(brazierStoneGeometry, bowlGeometry, emberGeometry);
  const lavaMaterial = lavaEntry.material.clone();
  lavaMaterial.emissiveIntensity = 3.2;
  lavaMaterials.push(lavaMaterial);
  materials.push(lavaMaterial);

  for (const side of [-1, 1]) {
    const x = gateX - 5.2;
    const z = gateZ + side * 7.8;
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

  // حطام الحصار والاختراق الناري عند تضرر القلعة
  const siegeRng = new SeededRng(seed ^ 0x7788);
  const siegeRubbleParts: BufferGeometry[] = [];
  for (let i = 0; i < 22; i++) {
    const rx = gateX - 4 + siegeRng.range(-4, 18);
    const rz = gateZ + siegeRng.range(-10.5, 10.5);
    const ry = sampleTerrainHeight(rx, rz, seed);
    siegeRubbleParts.push(
      transformed(new DodecahedronGeometry(1, 0), [rx, ry + 0.45, rz], siegeRng.range(0, Math.PI), [
        siegeRng.range(0.6, 1.5),
        siegeRng.range(0.35, 0.95),
        siegeRng.range(0.6, 1.4)
      ])
    );
  }
  const siegeRubbleGeo = mergeGeometries(siegeRubbleParts, false);
  for (const part of siegeRubbleParts) part.dispose();

  const siegeEmbersParts: BufferGeometry[] = [
    transformed(new DodecahedronGeometry(1.5, 0), [gateX - 1.5, gateY + 1.1, gateZ], 0, [1.2, 0.55, 1.8]),
    transformed(new DodecahedronGeometry(1.8, 0), [keepX - 12.8, keepY + 7.2, keepZ], 0.4, [0.9, 1.1, 1.5])
  ];
  const siegeEmbersGeo = mergeGeometries(siegeEmbersParts, false);
  for (const part of siegeEmbersParts) part.dispose();
  geometries.push(siegeRubbleGeo, siegeEmbersGeo);

  const siegeRubbleMesh = new Mesh(siegeRubbleGeo, darkStoneMaterial);
  siegeRubbleMesh.name = "citadel-siege-rubble";
  siegeRubbleMesh.castShadow = true;
  siegeRubbleMesh.receiveShadow = true;
  siegeRubbleMesh.visible = false;

  const siegeEmbersMesh = new Mesh(siegeEmbersGeo, lavaMaterial);
  siegeEmbersMesh.name = "citadel-breach-embers";
  siegeEmbersMesh.visible = false;
  group.add(siegeRubbleMesh, siegeEmbersMesh);

  // أحجار الطريق المصقولة عبر InstancedMesh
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
    const x = -74 + index * 1.45;
    const z = pathCenterZ(x) + rng.range(-4.4, 4.4);
    position.set(x, sampleTerrainHeight(x, z, seed) + 0.04, z);
    quaternion.setFromAxisAngle(new Vector3(0, 1, 0), rng.range(0, Math.PI));
    scale.set(rng.range(0.25, 0.75), rng.range(0.08, 0.22), rng.range(0.22, 0.62));
    matrix.compose(position, quaternion, scale);
    cobbles.setMatrixAt(index, matrix);
  }
  cobbles.instanceMatrix.needsUpdate = true;
  cobbles.computeBoundingSphere();
  group.add(cobbles);

  let appliedState: DamageState | null = null;
  let appliedGateBreach: boolean | null = null;

  return {
    group,
    geometries,
    materials,
    textures,
    lights,
    lavaMaterials,
    update(elapsedSeconds: number, damageState: DamageState = "intact", gateBreached = false): void {
      if (appliedState !== damageState || appliedGateBreach !== gateBreached) {
        appliedState = damageState;
        appliedGateBreach = gateBreached;
        const metrics = getStructureDamageMetrics(damageState);
        crownGroup.visible = metrics.crownVisible;
        siegeRubbleMesh.visible = gateBreached || metrics.rubbleCountRatio >= 0.3;
        siegeEmbersMesh.visible = gateBreached || damageState === "critical" || damageState === "destroyed";
        stoneMaterial.color.copy(CITADEL_CLEAN_STONE).lerp(CITADEL_SCORCHED_STONE, metrics.scorchFactor);
        portcullisMesh.visible = !gateBreached || damageState !== "destroyed";
        portcullisMesh.position.y = gateBreached ? gateY - 4.2 : gateY + 0.6 - metrics.portcullisDrop * 2.2;
        portcullisMesh.rotation.z = gateBreached || damageState === "destroyed" ? 0.34 : 0;
        woodMesh.visible = !gateBreached;
        for (let b = 0; b < banners.length; b++) {
          const banner = banners[b];
          if (!banner) continue;
          banner.visible = damageState !== "destroyed" || b === 0;
          banner.rotation.z = metrics.tiltRoll * (b === 0 ? 2.1 : -2.1);
        }
      }

      for (let index = 0; index < banners.length; index++) {
        const banner = banners[index];
        if (banner?.visible) {
          banner.rotation.x = Math.sin(elapsedSeconds * 1.9 + index * 1.4) * 0.06;
        }
      }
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
  const x = 74;
  return new Vector3(x, sampleTerrainHeight(x, pathCenterZ(x), seed), pathCenterZ(x));
}
