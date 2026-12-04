import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  PointLight,
  Quaternion,
  ShaderMaterial,
  TorusGeometry,
  Vector3,
  type Material
} from "three";
import { bakeGeometry, fuseParts } from "../entities/meshBuilder";
import { getPortalVisualMetrics, type PortalState } from "../entities/poseMath";
import type { Stage2Palette } from "../entities/Stage2Palette";
import { pathCenterZ, sampleTerrainHeight } from "./heightfield";

export const PORTAL_SHARD_COUNT = 12;

export interface PortalBundle {
  group: Group;
  shards: InstancedMesh;
  geometries: readonly BufferGeometry[];
  materials: readonly Material[];
  lights: readonly PointLight[];
  update(elapsedSeconds: number, state: PortalState): void;
}

export function createPortal(seed: number, palette: Stage2Palette, lowQuality: boolean): PortalBundle {
  const group = new Group();
  group.name = "abyssal-rift-portal";
  const geometries: BufferGeometry[] = [];
  const materials: Material[] = [];
  const lights: PointLight[] = [];

  const portalX = -80;
  const portalZ = pathCenterZ(portalX);
  const portalY = sampleTerrainHeight(portalX, portalZ, seed);
  const roadSlope = Math.atan2(pathCenterZ(portalX + 2) - pathCenterZ(portalX - 2), 4);
  group.position.set(portalX, portalY, portalZ);
  // توجيه البوابة شرقًا على امتداد الطريق
  group.rotation.y = Math.PI / 2 - roadSlope;

  // المصطبة المدرجة والمسلات البركانية والقوس الصخري الموحّد
  const stoneworkParts: BufferGeometry[] = [
    bakeGeometry(new CylinderGeometry(8.8, 9.8, 0.75, 10), { position: [0, 0.35, 0] }),
    bakeGeometry(new CylinderGeometry(7.1, 8.1, 0.65, 10), { position: [0, 0.95, 0] })
  ];

  for (const side of [-1, 1]) {
    stoneworkParts.push(
      bakeGeometry(new BoxGeometry(2.6, 3.2, 2.8), { position: [side * 5.8, 2.4, 0] }),
      bakeGeometry(new CylinderGeometry(1.05, 1.65, 11.2, 6), {
        position: [side * 5.6, 8.2, 0],
        rotation: [0, 0, side * 0.08]
      }),
      bakeGeometry(new ConeGeometry(1.35, 3.4, 6), {
        position: [side * 5.1, 14.8, 0],
        rotation: [0, 0, side * 0.18]
      }),
      bakeGeometry(new ConeGeometry(0.65, 2.4, 5), {
        position: [side * 6.9, 6.4, 0.4],
        rotation: [0.15, 0, side * -0.52]
      })
    );
  }

  // القوس العلوي المتوج بالأشواك
  for (let archIdx = 0; archIdx < 7; archIdx++) {
    const t = archIdx / 6;
    const angle = Math.PI * (0.14 + t * 0.72);
    const ax = Math.cos(angle) * 5.6;
    const ay = 7.4 + Math.sin(angle) * 5.8;
    stoneworkParts.push(
      bakeGeometry(new DodecahedronGeometry(1.28, 0), {
        position: [ax, ay, 0],
        scale: [1.15, 0.92, 1.1]
      }),
      bakeGeometry(new ConeGeometry(0.42, 1.75, 5), {
        position: [ax * 1.12, ay + Math.sin(angle) * 1.35, 0],
        rotation: [0, 0, angle - Math.PI / 2]
      })
    );
  }

  const monolithGeo = fuseParts(stoneworkParts);
  geometries.push(monolithGeo);
  const monolithMesh = new Mesh(monolithGeo, palette.obsidianArmor);
  monolithMesh.name = "portal-obsidian-monoliths";
  monolithMesh.castShadow = true;
  monolithMesh.receiveShadow = true;
  group.add(monolithMesh);

  // حلقات الرون المشتعلة وعروق الطاقة المحفورة على المسلتين (مدمجة في شبكة واحدة)
  const runesParts: BufferGeometry[] = [
    bakeGeometry(new TorusGeometry(6.6, 0.12, 6, 28), {
      position: [0, 1.32, 0],
      rotation: [Math.PI / 2, 0, 0]
    }),
    bakeGeometry(new TorusGeometry(5.2, 0.08, 6, 24), {
      position: [0, 1.4, 0],
      rotation: [Math.PI / 2, 0, Math.PI / 6]
    }),
    bakeGeometry(new TorusGeometry(4.65, 0.14, 6, 28), { position: [0, 7.2, 0] }),
    bakeGeometry(new TorusGeometry(3.85, 0.09, 6, 24), { position: [0, 7.2, 0.18], rotation: [0.14, -0.14, 0] }),
    bakeGeometry(new BoxGeometry(0.24, 7.8, 0.28), { position: [-5.55, 7.6, 1.18] }),
    bakeGeometry(new BoxGeometry(0.24, 7.8, 0.28), { position: [5.55, 7.6, 1.18] }),
    bakeGeometry(new BoxGeometry(0.24, 7.8, 0.28), { position: [-5.55, 7.6, -1.18] }),
    bakeGeometry(new BoxGeometry(0.24, 7.8, 0.28), { position: [5.55, 7.6, -1.18] })
  ];
  for (let glyph = 0; glyph < 6; glyph++) {
    const angle = (glyph / 6) * Math.PI * 2;
    runesParts.push(
      bakeGeometry(new ConeGeometry(0.22, 0.95, 4), {
        position: [Math.cos(angle) * 6.55, 1.48, Math.sin(angle) * 6.55]
      })
    );
  }
  const runesGeo = fuseParts(runesParts);
  geometries.push(runesGeo);
  const runesMesh = new Mesh(runesGeo, palette.soulFlame);
  runesMesh.name = "portal-arcane-runes";
  group.add(runesMesh);

  // دوامة الصدع المظلم بـ ShaderMaterial مخصص مع خيوط برق أبعادية
  const vortexGeometry = new CircleGeometry(4.55, 40);
  geometries.push(vortexGeometry);
  const vortexMaterial = new ShaderMaterial({
    name: "abyssal-portal-vortex",
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 1.35 }
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      varying vec2 vUv;
      void main() {
        float r = length(vUv);
        if (r > 1.0) discard;
        float theta = atan(vUv.y, vUv.x);
        float spiralA = sin(theta * 5.0 - r * 11.0 + uTime * 2.8);
        float spiralB = cos(theta * 3.0 + r * 8.5 - uTime * 1.9);
        float filamentWave = sin(theta * 8.0 + sin(r * 13.0 - uTime * 4.1) * 2.2 + uTime * 1.7);
        float lightning = pow(clamp(filamentWave, 0.0, 1.0), 6.0) * smoothstep(0.12, 0.88, r);
        float rings = 0.5 + 0.5 * sin(r * 18.0 - uTime * 3.4);
        float energy = clamp(0.46 + 0.31 * spiralA + 0.23 * spiralB + 0.18 * rings + lightning * 0.55, 0.0, 1.5);
        float rim = smoothstep(0.68, 0.96, r) * (1.0 - smoothstep(0.96, 1.0, r));
        float core = smoothstep(0.54, 0.03, r);
        vec3 deepViolet = vec3(0.24, 0.07, 0.56);
        vec3 arcaneMagenta = vec3(0.78, 0.25, 0.99);
        vec3 emberGold = vec3(1.0, 0.62, 0.24);
        vec3 col = mix(deepViolet, arcaneMagenta, clamp(energy, 0.0, 1.0));
        col = mix(col, emberGold, clamp(core * 0.65 + rim * 0.85 + lightning * 0.45, 0.0, 1.0));
        float alpha = smoothstep(1.0, 0.84, r) * clamp(0.56 + energy * 0.4, 0.0, 1.0);
        gl_FragColor = vec4(col * uIntensity * 1.55, alpha);
      }
    `
  });
  materials.push(vortexMaterial);
  const vortexMesh = new Mesh(vortexGeometry, vortexMaterial);
  vortexMesh.name = "portal-dimensional-vortex";
  vortexMesh.position.set(0, 7.2, 0);
  group.add(vortexMesh);

  // شظايا صخرية سحرية تدور حول الصدع عبر InstancedMesh دون أي تخصيص بالإطار
  const shardGeometry = fuseParts([
    bakeGeometry(new DodecahedronGeometry(0.44, 0), { scale: [0.75, 1.55, 0.72] }),
    bakeGeometry(new ConeGeometry(0.24, 0.55, 5), { position: [0, 0.58, 0] })
  ]);
  geometries.push(shardGeometry);
  const shards = new InstancedMesh(shardGeometry, palette.obsidianArmor, PORTAL_SHARD_COUNT);
  shards.name = "portal-orbiting-shards-instanced";
  shards.castShadow = true;
  shards.instanceMatrix.setUsage(DynamicDrawUsage);
  group.add(shards);

  if (!lowQuality) {
    const riftLight = new PointLight(0x9d4edd, 68, 34, 2);
    riftLight.name = "portal-rift-light";
    riftLight.position.set(0, 7.2, 2.5);
    lights.push(riftLight);
    group.add(riftLight);
  }

  // متجهات مؤقتة مُخصّصة مسبقًا لحساب دوران الشظايا
  const scratchMatrix = new Matrix4();
  const scratchPos = new Vector3();
  const scratchQuat = new Quaternion();
  const scratchAxis = new Vector3(0.35, 0.88, 0.31).normalize();
  const scratchScale = new Vector3(1, 1, 1);

  return {
    group,
    shards,
    geometries,
    materials,
    lights,
    update(elapsedSeconds: number, state: PortalState): void {
      const metrics = getPortalVisualMetrics(state);
      const uTime = vortexMaterial.uniforms.uTime as { value: number } | undefined;
      const uIntensity = vortexMaterial.uniforms.uIntensity as { value: number } | undefined;
      if (uTime) uTime.value = elapsedSeconds * metrics.swirlSpeed;
      if (uIntensity) {
        uIntensity.value = metrics.coreIntensity * (0.92 + Math.sin(elapsedSeconds * 3.1) * 0.08);
      }

      for (let index = 0; index < PORTAL_SHARD_COUNT; index++) {
        const baseAngle = (index / PORTAL_SHARD_COUNT) * Math.PI * 2;
        const orbitAngle = baseAngle + elapsedSeconds * metrics.shardOrbitSpeed;
        const radius = (5.4 + (index % 3) * 0.55) * metrics.shardRadiusScale;
        const px = Math.cos(orbitAngle) * radius;
        const py = 7.2 + Math.sin(orbitAngle) * (radius * 0.86);
        const pz = Math.sin(orbitAngle * 2 + index) * 1.15;
        scratchPos.set(px, Math.max(1.6, py), pz);
        scratchQuat.setFromAxisAngle(scratchAxis, elapsedSeconds * 1.6 + index * 0.8);
        const s = 0.78 + (index % 3) * 0.22;
        scratchScale.set(s, s, s);
        scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
        shards.setMatrixAt(index, scratchMatrix);
      }
      shards.instanceMatrix.needsUpdate = true;

      for (let index = 0; index < lights.length; index++) {
        const light = lights[index];
        if (light) {
          light.intensity = metrics.lightIntensity + Math.sin(elapsedSeconds * 4.2 + index) * 7;
        }
      }
    }
  };
}
