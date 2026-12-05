import { MathUtils, PerspectiveCamera, Vector3 } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { sceneConfig, type CameraShot } from "../config/scene";
import type { FocusPreset } from "../entities/poseMath";

export type CameraMode = "cinematic" | "orbit" | "reduced-motion";

export interface CameraRigOptions {
  canvas: HTMLCanvasElement;
  reducedMotion: boolean;
  initialFocus?: FocusPreset | undefined;
  onModeChange?: ((mode: CameraMode) => void) | undefined;
}

export class CameraRig {
  readonly camera: PerspectiveCamera;
  readonly controls: OrbitControls;
  private readonly shots: readonly CameraShot[];
  private readonly desiredPosition = new Vector3();
  private readonly desiredTarget = new Vector3();
  private readonly focusStartPos = new Vector3();
  private readonly focusStartTarget = new Vector3();
  private readonly focusEndPos = new Vector3();
  private readonly focusEndTarget = new Vector3();
  private readonly shotPositions: readonly Vector3[];
  private readonly shotTargets: readonly Vector3[];
  private readonly minTarget = new Vector3(-96, 0, -76);
  private readonly maxTarget = new Vector3(96, 26, 76);
  private readonly portraitOffset = new Vector3();
  private portraitScale = 1;
  private elapsed = 0;
  private focusTweenElapsed = 0;
  private focusTweenDuration = 0;
  private activeFocus: FocusPreset = "overview";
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
    this.controls.minDistance = 11;
    this.controls.maxDistance = 190;
    this.controls.minPolarAngle = 0.2;
    this.controls.maxPolarAngle = 1.48;
    this.controls.target.set(...first.target);
    this.controls.enabled = false;
    this.controls.update();

    if (options.initialFocus && options.initialFocus !== "overview") {
      this.activeFocus = options.initialFocus;
      this.finishCinematic(options.reducedMotion ? "reduced-motion" : "orbit", options.onModeChange);
      this.setFocus(options.initialFocus, true);
    } else if (options.reducedMotion) {
      this.finishCinematic("reduced-motion", options.onModeChange);
    } else {
      this.mode = "cinematic";
      options.onModeChange?.(this.mode);
    }
  }

  get currentMode(): CameraMode {
    return this.mode;
  }

  get currentFocus(): FocusPreset {
    return this.activeFocus;
  }

  get duration(): number {
    return this.shots.reduce((total, shot) => total + shot.duration, 0);
  }

  get currentTime(): number {
    return this.elapsed;
  }

  setFocus(preset: FocusPreset, immediate = false, onModeChange?: (mode: CameraMode) => void): void {
    this.activeFocus = preset;
    const view = sceneConfig.camera.focusPresets[preset];
    if (this.mode === "cinematic") {
      this.mode = "orbit";
      this.controls.enabled = true;
      onModeChange?.(this.mode);
    }
    if (immediate || this.mode === "reduced-motion") {
      this.focusTweenDuration = 0;
      this.camera.position.set(...view.position);
      this.controls.target.set(...view.target);
      this.controls.update();
      return;
    }
    this.focusStartPos.copy(this.camera.position);
    this.focusStartTarget.copy(this.controls.target);
    this.focusEndPos.set(...view.position);
    this.focusEndTarget.set(...view.target);
    this.focusTweenElapsed = 0;
    this.focusTweenDuration = 0.72;
  }

  snapFocus(): void {
    if (this.focusTweenDuration <= 0) return;
    this.focusTweenDuration = 0;
    this.camera.position.copy(this.focusEndPos);
    this.controls.target.copy(this.focusEndTarget);
    this.controls.update();
  }

  replay(onModeChange?: (mode: CameraMode) => void): void {
    const first = this.shots[0];
    if (!first || this.mode === "reduced-motion") return;
    this.activeFocus = "overview";
    this.focusTweenDuration = 0;
    this.elapsed = 0;
    this.camera.position.set(...first.position);
    this.controls.target.set(...first.target);
    this.mode = "cinematic";
    this.controls.enabled = false;
    this.controls.update();
    onModeChange?.(this.mode);
  }

  update(deltaSeconds: number, onModeChange?: (mode: CameraMode) => void): void {
    const dt = Math.max(0, deltaSeconds);
    if (this.mode === "cinematic") {
      this.elapsed += dt;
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
    } else if (this.focusTweenDuration > 0) {
      this.focusTweenElapsed += dt;
      const t = MathUtils.clamp(this.focusTweenElapsed / this.focusTweenDuration, 0, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      this.camera.position.copy(this.focusStartPos).lerp(this.focusEndPos, eased);
      this.controls.target.copy(this.focusStartTarget).lerp(this.focusEndTarget, eased);
      if (t >= 1) {
        this.focusTweenDuration = 0;
      }
    }

    this.controls.target.clamp(this.minTarget, this.maxTarget);
    if (this.mode === "orbit") {
      this.camera.position.y = MathUtils.clamp(this.camera.position.y, 3.2, 150);
      this.camera.position.x = MathUtils.clamp(this.camera.position.x, -175, 175);
      this.camera.position.z = MathUtils.clamp(this.camera.position.z, -175, 175);
    }
    this.controls.update();
  }

  resize(width: number, height: number): void {
    const aspect = width / Math.max(1, height);
    this.camera.aspect = aspect;
    const baseFov = sceneConfig.camera.fov;
    this.camera.fov =
      aspect < 1 ? MathUtils.clamp(baseFov / Math.pow(Math.max(0.35, aspect), 0.52), baseFov, 68) : baseFov;
    this.camera.updateProjectionMatrix();

    const nextScale = aspect < 1 ? MathUtils.clamp(1 + (1 - aspect) * 0.58, 1, 1.38) : 1;
    if (this.mode !== "cinematic" && Math.abs(nextScale - this.portraitScale) > 0.005) {
      const ratio = nextScale / this.portraitScale;
      this.portraitOffset.copy(this.camera.position).sub(this.controls.target).multiplyScalar(ratio);
      this.camera.position.copy(this.controls.target).add(this.portraitOffset);
      this.controls.update();
    }
    this.portraitScale = nextScale;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.controls.dispose();
  }

  private finishCinematic(mode: CameraMode, onModeChange?: (mode: CameraMode) => void): void {
    const view = sceneConfig.camera.focusPresets[this.activeFocus];
    this.controls.target.set(...view.target);
    this.portraitOffset
      .set(...view.position)
      .sub(this.controls.target)
      .multiplyScalar(this.portraitScale);
    this.camera.position.copy(this.controls.target).add(this.portraitOffset);
    this.mode = mode;
    this.controls.enabled = true;
    this.controls.update();
    onModeChange?.(mode);
  }
}

export function cinematicDuration(): number {
  return sceneConfig.camera.shots.reduce((total, shot) => total + shot.duration, 0);
}
