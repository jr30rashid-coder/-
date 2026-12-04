import {
  BufferGeometry,
  CircleGeometry,
  Color,
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  Quaternion,
  ShaderMaterial,
  Vector3,
  type Group,
  type Material
} from "three";

export interface ContactShadowAnchor {
  root: Group;
  pelvis: Group;
  basePelvisY: number;
  baseRadius: number;
  tint: Color;
}

export interface ContactShadowsBundle {
  mesh: InstancedMesh;
  geometries: readonly BufferGeometry[];
  materials: readonly Material[];
  update(): void;
}

const GROUND_OFFSET_Y = 0.045;

export function createContactShadows(anchors: readonly ContactShadowAnchor[]): ContactShadowsBundle {
  const geometry = new CircleGeometry(1, 20);
  geometry.rotateX(-Math.PI / 2);

  const material = new ShaderMaterial({
    name: "unit-contact-occlusion",
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vTint;
      void main() {
        vUv = uv * 2.0 - 1.0;
        #ifdef USE_INSTANCING_COLOR
          vTint = instanceColor;
        #else
          vTint = vec3(0.05, 0.04, 0.07);
        #endif
        vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vTint;
      void main() {
        float dist = length(vUv);
        if (dist > 1.0) discard;
        float core = 1.0 - smoothstep(0.08, 0.98, dist);
        float alpha = core * core * 0.62;
        gl_FragColor = vec4(vTint, alpha);
      }
    `
  });

  const count = Math.max(1, anchors.length);
  const mesh = new InstancedMesh(geometry, material, count);
  mesh.name = "unit-contact-shadows-instanced";
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);

  for (let index = 0; index < anchors.length; index++) {
    const anchor = anchors[index];
    if (!anchor) continue;
    mesh.setColorAt(index, anchor.tint);
  }
  if (mesh.instanceColor) {
    mesh.instanceColor.needsUpdate = true;
  }

  // متجهات ومصفوفات مسبقة التخصيص لتفادي أي ضغط على جامع القمامة (GC) داخل حلقة الإطار
  const scratchMatrix = new Matrix4();
  const scratchPos = new Vector3();
  const scratchQuat = new Quaternion();
  const scratchScale = new Vector3(1, 1, 1);

  const syncMatrices = (): void => {
    for (let index = 0; index < anchors.length; index++) {
      const anchor = anchors[index];
      if (!anchor) continue;
      if (!anchor.root.visible) {
        scratchPos.set(0, -100, 0);
        scratchScale.set(0, 0, 0);
        scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
        mesh.setMatrixAt(index, scratchMatrix);
        continue;
      }
      const lift = Math.max(0, (anchor.pelvis.position.y - anchor.basePelvisY) * anchor.root.scale.y);
      const radiusScale = anchor.baseRadius * (1 + Math.min(0.32, lift * 0.24)) * Math.max(0.55, 1 - lift * 0.14);
      scratchPos.set(anchor.root.position.x, anchor.root.position.y + GROUND_OFFSET_Y, anchor.root.position.z);
      scratchScale.set(radiusScale, 1, radiusScale * 0.88);
      scratchMatrix.compose(scratchPos, scratchQuat, scratchScale);
      mesh.setMatrixAt(index, scratchMatrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };

  syncMatrices();

  return {
    mesh,
    geometries: [geometry],
    materials: [material],
    update: syncMatrices
  };
}
