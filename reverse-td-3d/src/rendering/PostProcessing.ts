import {
  ACESFilmicToneMapping,
  Color,
  SRGBColorSpace,
  Vector2,
  type Camera,
  type Scene,
  type WebGLRenderer
} from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { SMAAPass } from "three/addons/postprocessing/SMAAPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { sceneConfig } from "../config/scene";

export const VignetteGradeShader = {
  name: "VignetteGradeShader",
  uniforms: {
    tDiffuse: { value: null },
    uOffset: { value: 1.04 },
    uDarkness: { value: 0.43 },
    uWarmth: { value: 0.055 }
  },
  vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`,
  fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse;
uniform float uOffset;
uniform float uDarkness;
uniform float uWarmth;
varying vec2 vUv;
void main() {
  vec4 color = texture2D(tDiffuse, vUv);
  vec2 centered = (vUv - 0.5) * vec2(1.0, 0.82);
  float vignette = 1.0 - smoothstep(0.18, 0.82, dot(centered, centered) * uOffset);
  color.rgb *= mix(1.0 - uDarkness, 1.0, vignette);
  float luma = dot(color.rgb, vec3(0.2126, 0.7152, 0.0722));
  color.rgb = mix(vec3(luma), color.rgb, 1.055);
  color.rgb += vec3(0.025, 0.012, -0.008) * uWarmth * (1.0 - luma);
  gl_FragColor = color;
}
`
};

export interface PostPipeline {
  composer: EffectComposer;
  bloom: UnrealBloomPass;
  smaa: SMAAPass | null;
  vignette: ShaderPass;
  setSize(width: number, height: number, pixelRatio: number): void;
  dispose(): void;
}

export function createPostPipeline(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: Camera,
  options: { bloom: boolean; smaa: boolean }
): PostPipeline {
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = sceneConfig.exposure;
  renderer.outputColorSpace = SRGBColorSpace;

  const size = renderer.getDrawingBufferSize(new Vector2());
  const composer = new EffectComposer(renderer);

  const renderPass = new RenderPass(scene, camera);
  renderPass.clearColor = new Color(sceneConfig.background);
  composer.addPass(renderPass);

  const bloom = new UnrealBloomPass(
    new Vector2(size.x, size.y),
    sceneConfig.bloom.strength,
    sceneConfig.bloom.radius,
    sceneConfig.bloom.threshold
  );
  bloom.enabled = options.bloom;
  composer.addPass(bloom);

  let smaa: SMAAPass | null = null;
  if (options.smaa) {
    smaa = new SMAAPass();
    composer.addPass(smaa);
  }

  const output = new OutputPass();
  composer.addPass(output);

  const vignette = new ShaderPass(VignetteGradeShader);
  vignette.material.transparent = false;
  composer.addPass(vignette);

  return {
    composer,
    bloom,
    smaa,
    vignette,
    setSize(width: number, height: number, pixelRatio: number): void {
      composer.setPixelRatio(pixelRatio);
      composer.setSize(width, height);
      bloom.setSize(width * pixelRatio, height * pixelRatio);
      smaa?.setSize(width * pixelRatio, height * pixelRatio);
    },
    dispose(): void {
      composer.dispose();
    }
  };
}

export function renderPipeline(pipeline: PostPipeline, deltaSeconds: number): void {
  pipeline.composer.render(deltaSeconds);
}
