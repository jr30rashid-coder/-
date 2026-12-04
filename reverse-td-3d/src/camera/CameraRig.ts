import { MathUtils, PerspectiveCamera, Vector3 } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { sceneConfig, type CameraShot } from "../config/scene";

export type CameraMode = "cinematic" | "orbit" | "reduced-motion";

export interface CameraRigOptions {
  canvas: HTMLCanvasElement;
  reducedMotion: boolean;
  onModeChange?: ((mode: CameraMode) => void) | undefined;
}

export class CameraRig {
  readonly camera: PerspectiveCamera;
  readonly controls: OrbitControls;
  private readonly shots: readonly CameraShot[];
  private readonly desiredPosition = new Vector3();
  private readonly desiredTarget = new Vector3();
  private readonly shotPositions: readonly Vector3[];
  private readonly shotTargets: readonly Vector3[];
  private readonly minTarget = new Vector3(-92, 0, -72);
  private readonly maxTarget = new Vector3(92, 22, 72);
  private elapsed = 0;
  private mode: CameraMode = "cinematic";
  private disposed = false;

  constructor(options: CameraRigOptions) {
    this.camera = new PerspectiveCamera(sceneConfig.camera.fov, 1, sceneConfig.camera.near, sceneConfig.camera.far);
    this.shots = sceneConfig.camera.shots;
    this.shotPositions = this.shots.map((shot) => new Vector3(...shot.position));
    this.shotTargets = this.shots.map((shot) => new Vector3(...shot.target));
    const first = this.shots[0];
    if (!first) throw new Error("لقطة الكاميرا الأولى مفقودة");
    this.camera.position.set(...first.position);
    this.controls = new OrbitControls(this.camera, options.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.rotateSpeed = 0.58;
    this.controls.zoomSpeed = 0.78;
    this.controls.panSpeed = 0.62;
    this.controls.screenSpacePanning = false;
    this.controls.minDistance = 24;
    this.controls.maxDistance = 190;
    this.controls.minPolarAngle = 0.22;
    this.controls.maxPolarAngle = 1.46;
    this.controls.target.set(...first.target);
    this.controls.enabled = false;
    this.controls.update();

    if (options.reducedMotion) {
      this.finishCinematic("reduced-motion", options.onModeChange);
    } else {
      this.mode = "cinematic";
      options.onModeChange?.(this.mode);
    }
  }

  get currentMode(): CameraMode {
    return this.mode;
  }

  get duration(): number {
    return this.shots.reduce((total, shot) => total + shot.duration, 0);
  }

  get currentTime(): number {
    return this.elapsed;
  }

  replay(onModeChange?: (mode: CameraMode) => void): void {
    const first = this.shots[0];
    if (!first || this.mode === "reduced-motion") return;
    this.elapsed = 0;
    this.camera.position.set(...first.position);
    this.controls.target.set(...first.target);
    this.mode = "cinematic";
    this.controls.enabled = false;
    this.controls.update();
    onModeChange?.(this.mode);
  }

  update(deltaSeconds: number, onModeChange?: (mode: CameraMode) => void): void {
    if (this.mode === "cinematic") {
      this.elapsed += Math.max(0, deltaSeconds);
      let cursor = 0;
      let shotIndex = 0;
      for (; shotIndex < this.shots.length - 1; shotIndex++) {
        const shot = this.shots[shotIndex];
        if (!shot) break;
        if (this.elapsed <= cursor + shot.duration) break;
        cursor += shot.duration;
      }
      const current = this.shots[shotIndex];
      const nextIndex = Math.min(shotIndex + 1, this.shots.length - 1);
      const currentPosition = this.shotPositions[shotIndex];
      const nextPosition = this.shotPositions[nextIndex];
      const currentTarget = this.shotTargets[shotIndex];
      const nextTarget = this.shotTargets[nextIndex];
      if (current && currentPosition && nextPosition && currentTarget && nextTarget) {
        const local = MathUtils.clamp((this.elapsed - cursor) / current.duration, 0, 1);
        const eased = local * local * local * (local * (local * 6 - 15) + 10);
        this.desiredPosition.copy(currentPosition).lerp(nextPosition, eased);
        this.desiredTarget.copy(currentTarget).lerp(nextTarget, eased);
        this.camera.position.copy(this.desiredPosition);
        this.controls.target.copy(this.desiredTarget);
      }
      if (this.elapsed >= this.duration) {
        this.finishCinematic("orbit", onModeChange);
      }
    }

    this.controls.target.clamp(this.minTarget, this.maxTarget);
    if (this.mode === "orbit") {
      this.camera.position.y = MathUtils.clamp(this.camera.position.y, 4, 150);
      this.camera.position.x = MathUtils.clamp(this.camera.position.x, -175, 175);
      this.camera.position.z = MathUtils.clamp(this.camera.position.z, -175, 175);
    }
    this.controls.update();
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.controls.dispose();
  }

  private finishCinematic(mode: CameraMode, onModeChange?: (mode: CameraMode) => void): void {
    const last = this.shots[this.shots.length - 1];
    if (last) {
      this.camera.position.set(...sceneConfig.camera.gameplayPosition);
      this.controls.target.set(...sceneConfig.camera.gameplayTarget);
    }
    this.mode = mode;
    this.controls.enabled = true;
    this.controls.update();
    onModeChange?.(mode);
  }
}

export function cinematicDuration(): number {
  return sceneConfig.camera.shots.reduce((total, shot) => total + shot.duration, 0);
}
