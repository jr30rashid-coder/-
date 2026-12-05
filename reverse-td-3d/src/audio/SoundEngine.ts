export type SoundCueId =
  "summon" | "spellMeteor" | "spellHaste" | "spellNova" | "towerBreak" | "bossSpawn" | "victory" | "defeat" | "uiTap";

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;
  private volume = 0.75;
  private adSuspended = false;
  private destroyed = false;

  constructor(initialMuted = false, initialVolume = 0.75) {
    this.muted = initialMuted;
    this.volume = Math.max(0, Math.min(1, initialVolume));
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this.handleVisibility);
    }
  }

  get isMuted(): boolean {
    return this.muted;
  }

  unlock(): void {
    if (this.destroyed || this.muted || this.adSuspended) return;
    const context = this.ensureContext();
    if (context?.state === "suspended") {
      void context.resume().catch(() => undefined);
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.syncMasterGain();
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.syncMasterGain();
  }

  setAdSuspended(suspended: boolean): void {
    this.adSuspended = suspended;
    this.syncMasterGain();
  }

  play(cue: SoundCueId, pan = 0): void {
    if (this.destroyed || this.muted || this.adSuspended) return;
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
    const context = this.ensureContext();
    if (!context || !this.masterGain || context.state !== "running") return;

    const now = context.currentTime;
    const panner = context.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-0.85, Math.min(0.85, pan)), now);
    panner.connect(this.masterGain);

    switch (cue) {
      case "summon":
        this.tone(context, panner, "triangle", 110, 178, 0.22, 0.24, now);
        this.tone(context, panner, "sine", 220, 330, 0.16, 0.14, now + 0.04);
        break;
      case "spellMeteor":
        this.tone(context, panner, "sawtooth", 390, 62, 0.42, 0.28, now);
        this.tone(context, panner, "triangle", 95, 38, 0.48, 0.34, now + 0.06);
        break;
      case "spellHaste":
        this.tone(context, panner, "triangle", 262, 392, 0.18, 0.2, now);
        this.tone(context, panner, "sine", 392, 587, 0.24, 0.18, now + 0.07);
        break;
      case "spellNova":
        this.tone(context, panner, "sine", 520, 180, 0.32, 0.24, now);
        this.tone(context, panner, "triangle", 310, 465, 0.28, 0.18, now + 0.04);
        break;
      case "towerBreak":
        this.tone(context, panner, "sawtooth", 145, 44, 0.36, 0.28, now);
        break;
      case "bossSpawn":
        this.tone(context, panner, "sawtooth", 98, 98, 0.48, 0.26, now);
        this.tone(context, panner, "triangle", 147, 147, 0.48, 0.22, now + 0.03);
        break;
      case "victory":
        this.tone(context, panner, "triangle", 293.66, 293.66, 0.18, 0.22, now);
        this.tone(context, panner, "triangle", 369.99, 369.99, 0.18, 0.22, now + 0.14);
        this.tone(context, panner, "triangle", 440, 587.33, 0.42, 0.26, now + 0.28);
        break;
      case "defeat":
        this.tone(context, panner, "sine", 246.94, 185, 0.44, 0.22, now);
        break;
      case "uiTap":
        this.tone(context, panner, "sine", 480, 620, 0.07, 0.12, now);
        break;
    }
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.handleVisibility);
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
      this.masterGain = null;
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const win = globalThis as unknown as {
      AudioContext?: typeof AudioContext;
      webkitAudioContext?: typeof AudioContext;
    };
    const AudioCtor = win.AudioContext ?? win.webkitAudioContext;
    if (!AudioCtor) return null;
    try {
      this.ctx = new AudioCtor();
      this.masterGain = this.ctx.createGain();
      this.masterGain.connect(this.ctx.destination);
      this.syncMasterGain();
      return this.ctx;
    } catch {
      return null;
    }
  }

  private syncMasterGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const hidden = typeof document !== "undefined" && document.visibilityState === "hidden";
    const target = this.muted || this.adSuspended || hidden ? 0 : this.volume * 0.45;
    this.masterGain.gain.setValueAtTime(target, this.ctx.currentTime);
  }

  private tone(
    ctx: AudioContext,
    dest: AudioNode,
    type: OscillatorType,
    startHz: number,
    endHz: number,
    duration: number,
    peakGain: number,
    startTime: number
  ): void {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startHz, startTime);
    if (endHz !== startHz) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(24, endHz), startTime + duration);
    }
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(0.025, duration * 0.25));
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    osc.connect(env);
    env.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private handleVisibility = (): void => {
    this.syncMasterGain();
  };
}
