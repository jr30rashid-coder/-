import {
  FogExp2,
  PerspectiveCamera,
  Plane,
  PMREMGenerator,
  Raycaster,
  Scene,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
  type BufferGeometry,
  type Material,
  type Object3D,
  type Texture
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { SoundCueId } from "../audio/SoundEngine";
import { CameraRig, type CameraMode } from "../camera/CameraRig";
import {
  balanceConfig,
  SPELL_IDS,
  validateBalance,
  type BossId,
  type GameModeId,
  type SpellId
} from "../config/balance";
import { getQualitySettings, sceneConfig, type QualityLevel, type QualitySettings } from "../config/scene";
import { MONSTER_ARCHETYPES, type FocusPreset, type MonsterArchetype, type PortalState } from "../entities/poseMath";
import { createStage2Palette } from "../entities/Stage2Palette";
import { createTowers, type TowersBundle } from "../entities/Towers";
import { createBattleRenderer, type BattleRendererBundle } from "../gameplay/BattleRenderer";
import { TacticalDarkBot } from "../gameplay/bot";
import { BattleSimulation, type MatchOutcome } from "../gameplay/simulation";
import { createMaterialLibrary, type LoadProgress, type MaterialLibrary } from "../materials/textures";
import { createPostPipeline, renderPipeline, type PostPipeline } from "../rendering/PostProcessing";
import type { UpgradeModifiers } from "../save/SaveStore";
import { createFortress, type FortressBundle } from "../world/Fortress";
import { createPortal, PORTAL_SHARD_COUNT, type PortalBundle } from "../world/Portal";
import { createProps, type PropBundle } from "../world/Props";
import { configureRenderer, createLighting, type LightingRig } from "../world/Sky";
import { createRiverbankPatch, createTerrain, type TerrainBundle } from "../world/Terrain";
import { disposeBundles, disposeObject } from "./dispose";

export interface Stage4EntityCounts {
  monstersPool: number;
  defendersPool: number;
  towers: number;
  tacticalProps: number;
  portalShards: number;
}

export interface Stage4CombatTelemetry {
  mode: GameModeId;
  outcome: MatchOutcome;
  mana: number;
  maxMana: number;
  remainingSeconds: number;
  timeLimitSeconds: number;
  gateHp: number;
  gateMaxHp: number;
  keepHp: number;
  keepMaxHp: number;
  stars: 0 | 1 | 2 | 3;
  endlessWave: number;
  score: number;
  activeMonsters: number;
  activeDefenders: number;
  activeTowers: number;
  activeBossId: BossId | null;
  bossHp: number;
  bossMaxHp: number;
  totalSummoned: number;
  towersDestroyed: number;
  bossesDefeated: number;
  spellsCast: number;
  botEnabled: boolean;
  unitCounts: Record<MonsterArchetype, number>;
  unitCooldowns: Record<MonsterArchetype, number>;
  unitCooldownRatios: Record<MonsterArchetype, number>;
  spellCooldowns: Record<SpellId, number>;
  spellCooldownRatios: Record<SpellId, number>;
}

export interface EngineSnapshot {
  ready: boolean;
  stage: 4;
  version: string;
  seed: number;
  balanceValid: boolean;
  quality: QualityLevel;
  cameraMode: CameraMode;
  focus: FocusPreset;
  portalState: PortalState;
  counts: Stage4EntityCounts;
  combat: Stage4CombatTelemetry;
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
  initialMode?: GameModeId | undefined;
  initialFocus?: FocusPreset | undefined;
  initialBotEnabled?: boolean | undefined;
  initialUpgrades?: UpgradeModifiers | undefined;
  onProgress?: LoadProgress | undefined;
  onReady?: ((snapshot: EngineSnapshot) => void) | undefined;
  onCameraMode?: ((mode: CameraMode) => void) | undefined;
  onStats?: ((snapshot: EngineSnapshot) => void) | undefined;
  onHudTick?: ((snapshot: EngineSnapshot) => void) | undefined;
  onSoundCue?: ((cue: SoundCueId, pan?: number) => void) | undefined;
  onMatchEnd?: ((snapshot: EngineSnapshot) => void) | undefined;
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
  readonly simulation: BattleSimulation;
  readonly snapshot: EngineSnapshot;
  private readonly bot: TacticalDarkBot;
  private readonly cameraRig: CameraRig;
  private readonly pipeline: PostPipeline;
  private readonly library: MaterialLibrary;
  private readonly lighting: LightingRig;
  private readonly terrain: TerrainBundle;
  private readonly props: PropBundle;
  private readonly fortress: FortressBundle;
  private readonly portal: PortalBundle;
  private readonly battleRenderer: BattleRendererBundle;
  private readonly sandGeometry: BufferGeometry;
  private readonly sandMaterial: Material;
  private readonly environmentTarget: ReturnType<PMREMGenerator["fromScene"]>;
  private readonly resizeObserver: ResizeObserver;
  private readonly options: EngineOptions;
  private readonly drawingBufferSize = new Vector2();
  private readonly raycaster = new Raycaster();
  private readonly pointerNdc = new Vector2();
  private readonly groundPlane = new Plane(new Vector3(0, 1, 0), -1.2);
  private readonly rayHit = new Vector3();
  private readonly disposableBundles: DisposableWorld[] = [];
  private spellCdMul = 1;
  private prevTowersDestroyed = 0;
  private prevBossId: BossId | null = null;
  private prevOutcome: MatchOutcome = "playing";
  private elapsed = 0;
  private shadowElapsed = 0;
  private hudElapsed = 0;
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
    towers: TowersBundle,
    battleRenderer: BattleRendererBundle,
    simulation: BattleSimulation,
    bot: TacticalDarkBot,
    balanceValid: boolean,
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
    this.battleRenderer = battleRenderer;
    this.simulation = simulation;
    this.bot = bot;
    this.sandGeometry = sandGeometry;
    this.sandMaterial = sandMaterial;
    this.environmentTarget = environmentTarget;
    this.spellCdMul = options.initialUpgrades?.spellCooldownMultiplier ?? 1;

    const botEnabled = options.initialBotEnabled ?? true;

    this.snapshot = {
      ready: false,
      stage: 4,
      version: options.version,
      seed: sceneConfig.seed,
      balanceValid,
      quality: options.quality,
      cameraMode: cameraRig.currentMode,
      focus: cameraRig.currentFocus,
      portalState: simulation.portalState,
      counts: {
        monstersPool: balanceConfig.simulation.maxMonstersActive,
        defendersPool: balanceConfig.simulation.maxDefendersActive,
        towers: towers.towers.length,
        tacticalProps: props.tacticalCount,
        portalShards: PORTAL_SHARD_COUNT
      },
      combat: {
        mode: simulation.mode,
        outcome: simulation.outcome,
        mana: Math.floor(simulation.mana),
        maxMana: balanceConfig.economy.maxManaCap,
        remainingSeconds: Math.ceil(simulation.remainingSeconds),
        timeLimitSeconds: simulation.timeLimitSeconds,
        gateHp: Math.ceil(simulation.gateHp),
        gateMaxHp: simulation.gateMaxHp,
        keepHp: Math.ceil(simulation.keepHp),
        keepMaxHp: simulation.keepMaxHp,
        stars: simulation.stars,
        endlessWave: simulation.endlessWave,
        score: simulation.score,
        activeMonsters: simulation.activeMonsterCount,
        activeDefenders: simulation.activeDefenderCount,
        activeTowers: simulation.activeTowerCount,
        activeBossId: null,
        bossHp: 0,
        bossMaxHp: 0,
        totalSummoned: 0,
        towersDestroyed: 0,
        bossesDefeated: 0,
        spellsCast: 0,
        botEnabled,
        unitCounts: { imp: 0, gargoyle: 0, juggernaut: 0, necromancer: 0, behemoth: 0 },
        unitCooldowns: { imp: 0, gargoyle: 0, juggernaut: 0, necromancer: 0, behemoth: 0 },
        unitCooldownRatios: { imp: 0, gargoyle: 0, juggernaut: 0, necromancer: 0, behemoth: 0 },
        spellCooldowns: { abyssalMeteor: 0, darkHaste: 0, necroticNova: 0 },
        spellCooldownRatios: { abyssalMeteor: 0, darkHaste: 0, necroticNova: 0 }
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
    const validation = validateBalance(balanceConfig);
    if (!validation.valid) {
      throw new Error(`فشل التحقق من جدول التوازن: ${validation.errors.join("; ")}`);
    }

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
    scene.name = "reverse-td-stage-4";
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
    const towers = createTowers(sceneConfig.seed, library, palette);
    const battleRenderer = createBattleRenderer(sceneConfig.seed, balanceConfig, palette, towers, fortress, portal);
    scene.add(fortress.group, portal.group, towers.group, battleRenderer.group);

    const simulation = new BattleSimulation(sceneConfig.seed, balanceConfig);
    if (options.initialUpgrades) {
      simulation.setUpgradeModifiers(options.initialUpgrades);
    }
    simulation.reset(options.initialMode ?? 1);
    const bot = new TacticalDarkBot(sceneConfig.seed);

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
      towers,
      battleRenderer,
      simulation,
      bot,
      validation.valid,
      sand.geometry,
      sand.material as Material,
      environmentTarget
    );
    engine.disposableBundles.push(
      { materials: palette.materials },
      { geometries: props.geometries, materials: props.materials },
      { geometries: fortress.geometries, materials: fortress.materials, textures: fortress.textures },
      { geometries: portal.geometries, materials: portal.materials },
      { geometries: towers.geometries, materials: towers.materials },
      { geometries: battleRenderer.geometries, materials: battleRenderer.materials },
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

  setUpgradeModifiers(modifiers: UpgradeModifiers): void {
    this.spellCdMul = modifiers.spellCooldownMultiplier;
    this.simulation.setUpgradeModifiers(modifiers);
  }

  selectMode(mode: GameModeId): void {
    this.simulation.reset(mode);
    this.resetEventTrackers();
    this.syncDynamicEntities(0);
    this.renderer.shadowMap.needsUpdate = true;
    this.options.onHudTick?.(this.snapshot);
  }

  restartMode(): void {
    this.simulation.reset(this.simulation.mode);
    this.resetEventTrackers();
    this.syncDynamicEntities(0);
    this.renderer.shadowMap.needsUpdate = true;
    this.options.onHudTick?.(this.snapshot);
  }

  setBotEnabled(enabled: boolean): void {
    this.snapshot.combat.botEnabled = enabled;
    this.options.onHudTick?.(this.snapshot);
  }

  summonMonster(archetype: MonsterArchetype): boolean {
    const ok = this.simulation.summonMonster(archetype);
    if (ok) {
      this.options.onSoundCue?.("summon", -0.55);
      this.syncDynamicEntities(0);
      this.renderer.shadowMap.needsUpdate = true;
      this.options.onHudTick?.(this.snapshot);
    }
    return ok;
  }

  castSpell(spellId: SpellId, worldX?: number, worldZ?: number): boolean {
    const ok = this.simulation.castSpell(spellId, worldX, worldZ);
    if (ok) {
      const cue: SoundCueId =
        spellId === "abyssalMeteor" ? "spellMeteor" : spellId === "darkHaste" ? "spellHaste" : "spellNova";
      const pan = worldX !== undefined ? worldX / 75 : 0.1;
      this.options.onSoundCue?.(cue, pan);
      this.syncDynamicEntities(0);
      this.renderer.shadowMap.needsUpdate = true;
      this.options.onHudTick?.(this.snapshot);
    }
    return ok;
  }

  castSpellAtClientPoint(spellId: SpellId, clientX: number, clientY: number): boolean {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    this.pointerNdc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointerNdc, this.cameraRig.camera);
    const hit = this.raycaster.ray.intersectPlane(this.groundPlane, this.rayHit);
    if (!hit) return this.castSpell(spellId);
    const clampedX = Math.max(-76, Math.min(65, hit.x));
    const clampedZ = Math.max(-22, Math.min(22, hit.z));
    return this.castSpell(spellId, clampedX, clampedZ);
  }

  advanceSimulation(seconds: number): void {
    const stepDt = balanceConfig.simulation.fixedStepSeconds;
    const ticks = Math.max(1, Math.round(seconds / stepDt));
    for (let i = 0; i < ticks; i++) {
      if (this.snapshot.combat.botEnabled) {
        this.bot.update(this.simulation, stepDt);
      }
      this.simulation.step(stepDt);
    }
    this.elapsed += seconds;
    this.syncDynamicEntities(0);
    this.renderer.shadowMap.needsUpdate = true;
    this.options.onHudTick?.(this.snapshot);
  }

  setFocus(preset: FocusPreset, immediate = false): void {
    this.cameraRig.setFocus(preset, immediate, (mode) => {
      this.snapshot.cameraMode = mode;
      this.options.onCameraMode?.(mode);
    });
    this.snapshot.focus = preset;
  }

  replayCamera(): void {
    this.cameraRig.replay((mode) => {
      this.snapshot.cameraMode = mode;
      this.options.onCameraMode?.(mode);
    });
    this.snapshot.focus = this.cameraRig.currentFocus;
  }

  setPaused(paused: boolean): boolean {
    this.snapshot.paused = paused;
    this.lastFrameTime = performance.now();
    return this.snapshot.paused;
  }

  togglePause(): boolean {
    return this.setPaused(!this.snapshot.paused);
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
    if (this.ready && this.snapshot.paused) {
      this.renderer.shadowMap.needsUpdate = true;
      renderPipeline(this.pipeline, 0);
    }
  }

  renderFrame(): void {
    this.resize();
    this.cameraRig.snapFocus();
    this.syncDynamicEntities(0);
    this.cameraRig.update(0);
    this.renderer.shadowMap.needsUpdate = true;
    renderPipeline(this.pipeline, 0);
  }

  captureFrame(): string {
    this.renderFrame();
    return this.renderer.domElement.toDataURL("image/png");
  }

  async finishStartup(): Promise<void> {
    await document.fonts.ready;
    this.advanceSimulation(2.2);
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
    this.options.onHudTick?.(this.snapshot);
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

  private resetEventTrackers(): void {
    this.prevTowersDestroyed = 0;
    this.prevBossId = null;
    this.prevOutcome = "playing";
  }

  private syncDynamicEntities(dt: number): void {
    if (dt > 0) {
      if (this.snapshot.combat.botEnabled) {
        this.bot.update(this.simulation, dt);
      }
      this.simulation.step(dt);
    }

    this.props.update(this.elapsed);
    this.battleRenderer.sync(this.simulation, this.cameraRig.camera);

    const boss = this.simulation.activeBoss;
    const c = this.snapshot.combat;
    c.mode = this.simulation.mode;
    c.outcome = this.simulation.outcome;
    c.mana = Math.floor(this.simulation.mana);
    c.remainingSeconds = Math.ceil(this.simulation.remainingSeconds);
    c.timeLimitSeconds = this.simulation.timeLimitSeconds;
    c.gateHp = Math.ceil(this.simulation.gateHp);
    c.gateMaxHp = this.simulation.gateMaxHp;
    c.keepHp = Math.ceil(this.simulation.keepHp);
    c.keepMaxHp = this.simulation.keepMaxHp;
    c.stars = this.simulation.stars;
    c.endlessWave = this.simulation.endlessWave;
    c.score = this.simulation.score;
    c.activeMonsters = this.simulation.activeMonsterCount;
    c.activeDefenders = this.simulation.activeDefenderCount;
    c.activeTowers = this.simulation.activeTowerCount;
    c.activeBossId = boss?.bossId ?? null;
    c.bossHp = boss ? Math.ceil(boss.hp) : 0;
    c.bossMaxHp = boss?.maxHp ?? 0;
    c.totalSummoned = this.simulation.totalMonstersSummoned;
    c.towersDestroyed = this.simulation.towersDestroyed;
    c.bossesDefeated = this.simulation.bossesDefeated;
    c.spellsCast = this.simulation.spellsCast;

    for (const arch of MONSTER_ARCHETYPES) {
      c.unitCounts[arch] = 0;
      const cd = Math.max(0, this.simulation.unitCooldowns[arch]);
      const maxCd = Math.max(0.01, balanceConfig.monsters[arch].cooldownSeconds);
      c.unitCooldowns[arch] = cd;
      c.unitCooldownRatios[arch] = Math.min(1, cd / maxCd);
    }
    for (const m of this.simulation.monsters) {
      if (m.active && m.hp > 0) {
        c.unitCounts[m.archetype] += 1;
      }
    }
    for (const sp of SPELL_IDS) {
      const cd = Math.max(0, this.simulation.spellCooldowns[sp]);
      const maxCd = Math.max(0.01, balanceConfig.spells[sp].cooldownSeconds * this.spellCdMul);
      c.spellCooldowns[sp] = cd;
      c.spellCooldownRatios[sp] = Math.min(1, cd / maxCd);
    }

    this.snapshot.portalState = this.simulation.portalState;

    if (this.ready) {
      if (c.towersDestroyed > this.prevTowersDestroyed) {
        this.options.onSoundCue?.("towerBreak", 0.25);
      }
      if (c.activeBossId && c.activeBossId !== this.prevBossId) {
        this.options.onSoundCue?.("bossSpawn", 0.5);
      }
      if (c.outcome !== "playing" && this.prevOutcome === "playing") {
        this.options.onSoundCue?.(c.outcome === "victory" ? "victory" : "defeat", 0);
        this.options.onMatchEnd?.(this.snapshot);
      }
    }
    this.prevTowersDestroyed = c.towersDestroyed;
    this.prevBossId = c.activeBossId;
    this.prevOutcome = c.outcome;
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
    this.hudElapsed += rawDelta;

    this.cameraRig.update(rawDelta, (mode) => {
      this.snapshot.cameraMode = mode;
      this.options.onCameraMode?.(mode);
    });
    this.snapshot.cameraTime = this.cameraRig.currentTime;
    this.snapshot.focus = this.cameraRig.currentFocus;

    this.syncDynamicEntities(delta);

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

    if (this.hudElapsed >= 0.1) {
      this.hudElapsed = 0;
      if (this.ready) this.options.onHudTick?.(this.snapshot);
    }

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
