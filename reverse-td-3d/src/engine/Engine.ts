import {
  Color,
  FogExp2,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  SRGBColorSpace,
  Vector2,
  WebGLRenderer,
  type BufferGeometry,
  type Material,
  type Object3D,
  type Texture
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { CameraRig, type CameraMode } from "../camera/CameraRig";
import { getQualitySettings, sceneConfig, type QualityLevel, type QualitySettings } from "../config/scene";
import { createContactShadows, type ContactShadowAnchor, type ContactShadowsBundle } from "../entities/ContactShadows";
import { createMonsters, type MonstersBundle } from "../entities/Monsters";
import { createPaladins, type PaladinsBundle } from "../entities/Paladins";
import {
  resolveActiveAnimState,
  resolveActiveDamageState,
  resolvePortalState,
  type ActorAnimState,
  type AnimSelection,
  type DamageSelection,
  type DamageState,
  type FocusPreset,
  type PortalState
} from "../entities/poseMath";
import { createStage2Palette } from "../entities/Stage2Palette";
import { createTowers, type TowersBundle } from "../entities/Towers";
import { createMaterialLibrary, type LoadProgress, type MaterialLibrary } from "../materials/textures";
import { createPostPipeline, renderPipeline, type PostPipeline } from "../rendering/PostProcessing";
import { createFortress, type FortressBundle } from "../world/Fortress";
import { createPortal, PORTAL_SHARD_COUNT, type PortalBundle } from "../world/Portal";
import { createProps, type PropBundle } from "../world/Props";
import { configureRenderer, createLighting, type LightingRig } from "../world/Sky";
import { createRiverbankPatch, createTerrain, type TerrainBundle } from "../world/Terrain";
import { disposeBundles, disposeObject } from "./dispose";

export interface Stage2EntityCounts {
  monsters: number;
  paladins: number;
  towers: number;
  tacticalProps: number;
  portalShards: number;
}

export interface EngineSnapshot {
  ready: boolean;
  stage: 2;
  version: string;
  seed: number;
  quality: QualityLevel;
  cameraMode: CameraMode;
  focus: FocusPreset;
  animSelection: AnimSelection;
  damageSelection: DamageSelection;
  activeAnimState: ActorAnimState;
  activeDamageState: DamageState;
  portalState: PortalState;
  counts: Stage2EntityCounts;
  cameraTime: number;
  cinematicDuration: number;
  fps: number;
  frameMs: number;
  drawCalls: number;
  triangles: number;
  textureCount: number;
  shadowMapSize: number;
  webgl: boolean;
  paused: boolean;
  renderer: string;
  errors: string[];
}

export interface EngineOptions {
  container: HTMLElement;
  quality: QualityLevel;
  version: string;
  reducedMotion: boolean;
  initialFocus?: FocusPreset | undefined;
  initialAnim?: AnimSelection | undefined;
  initialDamage?: DamageSelection | undefined;
  onProgress?: LoadProgress | undefined;
  onReady?: ((snapshot: EngineSnapshot) => void) | undefined;
  onCameraMode?: ((mode: CameraMode) => void) | undefined;
  onStats?: ((snapshot: EngineSnapshot) => void) | undefined;
  onContextLost?: (() => void) | undefined;
}

interface DisposableWorld {
  geometries?: readonly BufferGeometry[];
  materials?: readonly Material[];
  textures?: readonly Texture[];
}

export class Engine {
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  readonly snapshot: EngineSnapshot;
  private readonly cameraRig: CameraRig;
  private readonly pipeline: PostPipeline;
  private readonly library: MaterialLibrary;
  private readonly lighting: LightingRig;
  private readonly terrain: TerrainBundle;
  private readonly props: PropBundle;
  private readonly fortress: FortressBundle;
  private readonly portal: PortalBundle;
  private readonly monsters: MonstersBundle;
  private readonly paladins: PaladinsBundle;
  private readonly contactShadows: ContactShadowsBundle;
  private readonly towers: TowersBundle;
  private readonly sandGeometry: BufferGeometry;
  private readonly sandMaterial: Material;
  private readonly environmentTarget: ReturnType<PMREMGenerator["fromScene"]>;
  private readonly resizeObserver: ResizeObserver;
  private readonly options: EngineOptions;
  private readonly drawingBufferSize = new Vector2();
  private readonly disposableBundles: DisposableWorld[] = [];
  private elapsed = 0;
  private shadowElapsed = 0;
  private lastFrameTime = performance.now();
  private statsElapsed = 0;
  private statsFrames = 0;
  private ready = false;
  private destroyed = false;

  private constructor(
    options: EngineOptions,
    renderer: WebGLRenderer,
    scene: Scene,
    cameraRig: CameraRig,
    pipeline: PostPipeline,
    library: MaterialLibrary,
    lighting: LightingRig,
    terrain: TerrainBundle,
    props: PropBundle,
    fortress: FortressBundle,
    portal: PortalBundle,
    monsters: MonstersBundle,
    paladins: PaladinsBundle,
    contactShadows: ContactShadowsBundle,
    towers: TowersBundle,
    sandGeometry: BufferGeometry,
    sandMaterial: Material,
    environmentTarget: ReturnType<PMREMGenerator["fromScene"]>
  ) {
    this.options = options;
    this.renderer = renderer;
    this.scene = scene;
    this.cameraRig = cameraRig;
    this.pipeline = pipeline;
    this.library = library;
    this.lighting = lighting;
    this.terrain = terrain;
    this.props = props;
    this.fortress = fortress;
    this.portal = portal;
    this.monsters = monsters;
    this.paladins = paladins;
    this.contactShadows = contactShadows;
    this.towers = towers;
    this.sandGeometry = sandGeometry;
    this.sandMaterial = sandMaterial;
    this.environmentTarget = environmentTarget;

    const animSelection = options.initialAnim ?? "march";
    const damageSelection = options.initialDamage ?? "intact";
    const activeAnimState = resolveActiveAnimState(animSelection, 0);
    const activeDamageState = resolveActiveDamageState(damageSelection, 0);

    this.snapshot = {
      ready: false,
      stage: 2,
      version: options.version,
      seed: sceneConfig.seed,
      quality: options.quality,
      cameraMode: cameraRig.currentMode,
      focus: cameraRig.currentFocus,
      animSelection,
      damageSelection,
      activeAnimState,
      activeDamageState,
      portalState: resolvePortalState(activeDamageState),
      counts: {
        monsters: monsters.rigs.length,
        paladins: paladins.rigs.length,
        towers: towers.towers.length,
        tacticalProps: props.tacticalCount,
        portalShards: PORTAL_SHARD_COUNT
      },
      cameraTime: 0,
      cinematicDuration: cameraRig.duration,
      fps: 0,
      frameMs: 0,
      drawCalls: 0,
      triangles: 0,
      textureCount: library.textureCount,
      shadowMapSize: 0,
      webgl: true,
      paused: false,
      renderer: renderer.capabilities.isWebGL2 ? "WebGL2" : "WebGL",
      errors: []
    };

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(options.container);
    window.addEventListener("resize", this.handleResize, { passive: true });
    document.addEventListener("visibilitychange", this.handleVisibility);
    renderer.domElement.addEventListener("webglcontextlost", this.handleContextLost);
    renderer.domElement.addEventListener("webglcontextrestored", this.handleContextRestored);
    this.resize();
    this.syncDynamicEntities(0);
    this.freezeStaticWorld(scene);
  }

  static async create(options: EngineOptions): Promise<Engine> {
    const renderer = new WebGLRenderer({
      antialias: false,
      alpha: false,
      depth: true,
      stencil: false,
      powerPreference: "high-performance"
    });
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.domElement.tabIndex = -1;
    renderer.domElement.setAttribute("aria-label", options.container.getAttribute("aria-label") ?? "3D");
    options.container.replaceChildren(renderer.domElement);

    const quality: QualitySettings = getQualitySettings(options.quality, window.devicePixelRatio || 1);
    configureRenderer(renderer, quality.shadowMapSize);
    renderer.setPixelRatio(quality.pixelRatio);
    renderer.setSize(options.container.clientWidth, options.container.clientHeight, false);

    const scene = new Scene();
    scene.name = "reverse-td-stage-2";
    scene.fog = new FogExp2(sceneConfig.fogColor, sceneConfig.fogDensity);

    const cameraRig = new CameraRig({
      canvas: renderer.domElement,
      reducedMotion: options.reducedMotion,
      initialFocus: options.initialFocus,
      onModeChange: options.onCameraMode
    });
    const pipeline = createPostPipeline(renderer, scene, cameraRig.camera, {
      bloom: quality.bloom,
      smaa: quality.smaa
    });
    const lighting = createLighting(scene, quality.shadowMapSize);

    const pmrem = new PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const environmentTarget = pmrem.fromScene(room, 0.045);
    scene.environment = environmentTarget.texture;
    scene.environmentIntensity = 0.52;
    disposeObject(room);
    pmrem.dispose();

    const library = await createMaterialLibrary(options.onProgress);
    const palette = createStage2Palette(library);
    const lowQuality = options.quality === "low";

    const terrain = createTerrain(sceneConfig.seed, quality.terrainSegments, library);
    const sand = createRiverbankPatch(sceneConfig.seed, library);
    scene.add(terrain.mesh, terrain.road, sand);

    const props = createProps(sceneConfig.seed, library, quality.grassInstances, quality.treeInstances);
    scene.add(props.group);

    const fortress = createFortress(sceneConfig.seed, library, lowQuality);
    const portal = createPortal(sceneConfig.seed, palette, lowQuality);
    const monsters = createMonsters(sceneConfig.seed, palette);
    const paladins = createPaladins(sceneConfig.seed, palette);
    const shadowAnchors: ContactShadowAnchor[] = [
      ...monsters.rigs.map((rig) => ({
        root: rig.root,
        pelvis: rig.pelvis,
        basePelvisY: rig.basePelvisY,
        baseRadius:
          rig.archetype === "behemoth"
            ? 1.95
            : rig.archetype === "juggernaut"
              ? 1.55
              : rig.archetype === "gargoyle"
                ? 1.35
                : 1.15,
        tint: new Color(0x0b0614)
      })),
      ...paladins.rigs.map((rig) => ({
        root: rig.root,
        pelvis: rig.pelvis,
        basePelvisY: rig.basePelvisY,
        baseRadius: rig.rank === "archmarshal" ? 1.25 : 1.12,
        tint: new Color(0x0d1118)
      }))
    ];
    const contactShadows = createContactShadows(shadowAnchors);
    const towers = createTowers(sceneConfig.seed, library, palette);
    scene.add(fortress.group, portal.group, monsters.group, paladins.group, contactShadows.mesh, towers.group);

    const engine = new Engine(
      options,
      renderer,
      scene,
      cameraRig,
      pipeline,
      library,
      lighting,
      terrain,
      props,
      fortress,
      portal,
      monsters,
      paladins,
      contactShadows,
      towers,
      sand.geometry,
      sand.material as Material,
      environmentTarget
    );
    engine.disposableBundles.push(
      { materials: palette.materials },
      { geometries: props.geometries, materials: props.materials },
      { geometries: fortress.geometries, materials: fortress.materials, textures: fortress.textures },
      { geometries: portal.geometries, materials: portal.materials },
      { geometries: monsters.geometries },
      { geometries: paladins.geometries },
      { geometries: contactShadows.geometries, materials: contactShadows.materials },
      { geometries: towers.geometries, materials: towers.materials },
      {
        geometries: [terrain.geometry, terrain.roadGeometry],
        materials: [terrain.mesh.material as Material, terrain.roadMaterial]
      }
    );
    engine.snapshot.shadowMapSize = quality.shadowMapSize;
    return engine;
  }

  start(): void {
    this.lastFrameTime = performance.now();
    this.renderer.setAnimationLoop(this.frame);
  }

  setFocus(preset: FocusPreset, immediate = false): void {
    this.cameraRig.setFocus(preset, immediate, (mode) => {
      this.snapshot.cameraMode = mode;
      this.options.onCameraMode?.(mode);
    });
    this.snapshot.focus = preset;
  }

  setAnimSelection(selection: AnimSelection): void {
    this.snapshot.animSelection = selection;
    this.syncDynamicEntities(this.elapsed);
    this.renderer.shadowMap.needsUpdate = true;
  }

  setDamageSelection(selection: DamageSelection): void {
    this.snapshot.damageSelection = selection;
    this.syncDynamicEntities(this.elapsed);
    this.renderer.shadowMap.needsUpdate = true;
  }

  replayCamera(): void {
    this.cameraRig.replay((mode) => {
      this.snapshot.cameraMode = mode;
      this.options.onCameraMode?.(mode);
    });
    this.snapshot.focus = this.cameraRig.currentFocus;
  }

  togglePause(): boolean {
    this.snapshot.paused = !this.snapshot.paused;
    this.lastFrameTime = performance.now();
    return this.snapshot.paused;
  }

  resize(): void {
    if (this.destroyed) return;
    const width = Math.max(1, this.options.container.clientWidth);
    const height = Math.max(1, this.options.container.clientHeight);
    const ratio = this.renderer.getPixelRatio();
    this.cameraRig.resize(width, height);
    this.renderer.setSize(width, height, false);
    this.pipeline.setSize(width, height, ratio);
    this.renderer.getDrawingBufferSize(this.drawingBufferSize);
  }

  captureFrame(): string {
    this.cameraRig.snapFocus();
    this.syncDynamicEntities(this.elapsed);
    this.cameraRig.update(0);
    this.renderer.shadowMap.needsUpdate = true;
    renderPipeline(this.pipeline, 0);
    return this.renderer.domElement.toDataURL("image/png");
  }

  async finishStartup(): Promise<void> {
    await document.fonts.ready;
    this.syncDynamicEntities(0);
    this.renderer.info.reset();
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    renderPipeline(this.pipeline, 0);
    await new Promise<void>((resolve) => globalThis.setTimeout(resolve, 0));
    this.ready = true;
    this.snapshot.ready = true;
    this.snapshot.drawCalls = this.renderer.info.render.calls;
    this.snapshot.triangles = this.renderer.info.render.triangles;
    this.options.onReady?.(this.snapshot);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    window.removeEventListener("resize", this.handleResize);
    document.removeEventListener("visibilitychange", this.handleVisibility);
    this.renderer.domElement.removeEventListener("webglcontextlost", this.handleContextLost);
    this.renderer.domElement.removeEventListener("webglcontextrestored", this.handleContextRestored);
    this.cameraRig.dispose();
    this.pipeline.dispose();
    this.lighting.dispose();
    for (const light of this.portal.lights) light.dispose();
    for (const light of this.fortress.lights) light.dispose();
    disposeBundles(this.disposableBundles);
    disposeBundles([{ geometries: [this.sandGeometry], materials: [this.sandMaterial] }]);
    this.library.dispose();
    this.environmentTarget.dispose();
    this.scene.environment = null;
    this.scene.clear();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private syncDynamicEntities(elapsedSeconds: number): void {
    const activeAnim = resolveActiveAnimState(this.snapshot.animSelection, elapsedSeconds);
    const activeDamage = resolveActiveDamageState(this.snapshot.damageSelection, elapsedSeconds);
    const portalState = resolvePortalState(activeDamage);

    this.snapshot.activeAnimState = activeAnim;
    this.snapshot.activeDamageState = activeDamage;
    this.snapshot.portalState = portalState;

    this.props.update(elapsedSeconds);
    this.portal.update(elapsedSeconds, portalState);
    this.monsters.update(elapsedSeconds, activeAnim);
    this.paladins.update(elapsedSeconds, activeAnim);
    this.contactShadows.update();
    this.towers.update(elapsedSeconds, activeDamage);
    this.fortress.update(elapsedSeconds, activeDamage);
  }

  private frame = (timestamp: number): void => {
    if (this.destroyed || this.snapshot.paused || document.visibilityState === "hidden") {
      this.lastFrameTime = timestamp;
      return;
    }
    const rawDelta = Math.max(0, (timestamp - this.lastFrameTime) / 1000);
    const delta = Math.min(rawDelta, 0.08);
    this.lastFrameTime = timestamp;
    this.elapsed += delta;
    this.shadowElapsed += rawDelta;

    this.cameraRig.update(rawDelta, (mode) => {
      this.snapshot.cameraMode = mode;
      this.options.onCameraMode?.(mode);
    });
    this.snapshot.cameraTime = this.cameraRig.currentTime;
    this.snapshot.focus = this.cameraRig.currentFocus;

    this.syncDynamicEntities(this.elapsed);

    const shadowInterval = this.options.quality === "low" ? 0.45 : 0.22;
    if (this.shadowElapsed >= shadowInterval) {
      this.shadowElapsed = 0;
      this.renderer.shadowMap.needsUpdate = true;
    }

    this.renderer.info.reset();
    renderPipeline(this.pipeline, delta);

    this.statsElapsed += rawDelta;
    this.statsFrames++;
    this.snapshot.drawCalls = this.renderer.info.render.calls;
    this.snapshot.triangles = this.renderer.info.render.triangles;
    if (this.statsElapsed >= 0.5) {
      this.snapshot.fps = Math.round(this.statsFrames / this.statsElapsed);
      this.snapshot.frameMs = Math.round((this.statsElapsed / this.statsFrames) * 10000) / 10;
      this.statsElapsed = 0;
      this.statsFrames = 0;
      if (this.ready) this.options.onStats?.(this.snapshot);
    }
  };

  private handleResize = (): void => this.resize();

  private handleVisibility = (): void => {
    this.lastFrameTime = performance.now();
  };

  private handleContextLost = (event: Event): void => {
    event.preventDefault();
    this.snapshot.webgl = false;
    this.snapshot.errors.push("webgl-context-lost");
    this.options.onContextLost?.();
  };

  private handleContextRestored = (): void => {
    window.location.reload();
  };

  private freezeStaticWorld(scene: Scene): void {
    scene.updateMatrixWorld(true);
    const freeze = (object: Object3D): void => {
      object.updateMatrix();
      object.matrixAutoUpdate = false;
    };
    this.terrain.mesh.traverse(freeze);
    this.terrain.road.traverse(freeze);
    this.props.group.traverse(freeze);
    freeze(this.terrain.mesh);
    freeze(this.terrain.road);
    freeze(this.props.group);
  }
}

export function webglAvailable(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2"));
  } catch {
    return false;
  }
}

export function perspectiveFromRig(rig: CameraRig): PerspectiveCamera {
  return rig.camera;
}

export type { CameraMode };
