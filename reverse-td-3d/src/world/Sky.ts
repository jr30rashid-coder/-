import {
  BackSide,
  Color,
  HemisphereLight,
  DirectionalLight,
  Mesh,
  PCFShadowMap,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  type Scene,
  type WebGLRenderer
} from "three";
import { sceneConfig } from "../config/scene";

const skyVertex = /* glsl */ `
varying vec3 vWorldDirection;
void main() {
  vec4 worldPosition = modelMatrix * vec4(position, 1.0);
  vWorldDirection = normalize(worldPosition.xyz - cameraPosition);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const skyFragment = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGround;
uniform vec3 uSunDirection;
uniform vec3 uSunColor;
varying vec3 vWorldDirection;
void main() {
  vec3 direction = normalize(vWorldDirection);
  float elevation = clamp(direction.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 color = mix(uGround, uHorizon, smoothstep(0.16, 0.47, elevation));
  color = mix(color, uZenith, smoothstep(0.46, 0.95, elevation));
  float sunAmount = max(dot(direction, normalize(uSunDirection)), 0.0);
  color += uSunColor * pow(sunAmount, 720.0) * 4.0;
  color += uSunColor * pow(sunAmount, 18.0) * 0.22;
  gl_FragColor = vec4(color, 1.0);
}
`;

export interface LightingRig {
  sky: Mesh;
  sun: DirectionalLight;
  hemisphere: HemisphereLight;
  dispose(): void;
}

export function configureRenderer(renderer: WebGLRenderer, shadowMapSize: number): void {
  renderer.shadowMap.enabled = true;
  // أزال Three r187 الاسم القديم PCFSoftShadowMap؛ PCFShadowMap هو مسار PCF الناعم المدعوم.
  // يظل حجم الخريطة 2048 كما هو محدد في إعدادات الجودة.
  renderer.shadowMap.type = PCFShadowMap;
  renderer.toneMappingExposure = sceneConfig.exposure;
  renderer.info.autoReset = false;
  renderer.shadowMap.autoUpdate = true;
  renderer.setClearColor(sceneConfig.background, 1);
  renderer.domElement.setAttribute("aria-hidden", "true");
  renderer.domElement.dataset.shadowMap = String(shadowMapSize);
}

export function createLighting(scene: Scene, shadowMapSize: number): LightingRig {
  const skyMaterial = new ShaderMaterial({
    name: "sky-dawn-gradient",
    vertexShader: skyVertex,
    fragmentShader: skyFragment,
    side: BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uZenith: { value: new Color(0x3f6f89) },
      uHorizon: { value: new Color(0xd6c49f) },
      uGround: { value: new Color(0x647463) },
      uSunDirection: { value: new Vector3(...sceneConfig.sun.position).normalize() },
      uSunColor: { value: new Color(0xffd39a) }
    }
  });
  const sky = new Mesh(new SphereGeometry(260, 32, 18), skyMaterial);
  sky.name = "sky-dome";
  sky.frustumCulled = false;
  scene.add(sky);

  const hemisphere = new HemisphereLight(0xc9e2e5, 0x4a4232, 1.45);
  hemisphere.name = "hemisphere-sky-bounce";
  scene.add(hemisphere);

  const sun = new DirectionalLight(sceneConfig.sun.color, sceneConfig.sun.intensity);
  sun.name = "sun-key-light";
  sun.position.set(...sceneConfig.sun.position);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadowMapSize, shadowMapSize);
  sun.shadow.camera.near = 12;
  sun.shadow.camera.far = 270;
  sun.shadow.camera.left = -105;
  sun.shadow.camera.right = 105;
  sun.shadow.camera.top = 105;
  sun.shadow.camera.bottom = -105;
  sun.shadow.bias = -0.00022;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = 3;
  sun.target.position.set(0, 0, 0);
  scene.add(sun, sun.target);

  return {
    sky,
    sun,
    hemisphere,
    dispose(): void {
      sky.geometry.dispose();
      skyMaterial.dispose();
    }
  };
}
