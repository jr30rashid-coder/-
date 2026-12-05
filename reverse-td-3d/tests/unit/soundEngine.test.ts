import { describe, expect, it, vi } from "vitest";
import { SoundEngine, type SoundCueId } from "../../src/audio/SoundEngine";

class FakeAudioParam {
  value = 0;
  setValueAtTime = vi.fn((val: number) => {
    this.value = val;
  });
  linearRampToValueAtTime = vi.fn((val: number) => {
    this.value = val;
  });
  exponentialRampToValueAtTime = vi.fn((val: number) => {
    this.value = val;
  });
}

class FakeNode {
  connect = vi.fn();
}

class FakeGainNode extends FakeNode {
  gain = new FakeAudioParam();
}

class FakeOscillatorNode extends FakeNode {
  type: OscillatorType = "sine";
  frequency = new FakeAudioParam();
  start = vi.fn();
  stop = vi.fn();
}

class FakeStereoPannerNode extends FakeNode {
  pan = new FakeAudioParam();
}

class FakeAudioContext {
  state: AudioContextState = "running";
  currentTime = 1;
  destination = {};
  oscillatorsCreated = 0;

  createGain(): FakeGainNode {
    return new FakeGainNode();
  }

  createOscillator(): FakeOscillatorNode {
    this.oscillatorsCreated += 1;
    return new FakeOscillatorNode();
  }

  createStereoPanner(): FakeStereoPannerNode {
    return new FakeStereoPannerNode();
  }

  resume = vi.fn(() => {
    this.state = "running";
    return Promise.resolve();
  });

  close = vi.fn(() => Promise.resolve());
}

describe("Stage 4 procedural SoundEngine", () => {
  it("synthesizes all game sound cues locally, handles panning, mute, ad suspension, and disposal", () => {
    const win = globalThis as unknown as { AudioContext?: unknown };
    const createdContexts: FakeAudioContext[] = [];
    class StubAudioContext extends FakeAudioContext {
      constructor() {
        super();
        createdContexts.push(this);
      }
    }
    win.AudioContext = StubAudioContext;

    const sound = new SoundEngine(false, 0.7);
    sound.unlock();
    const ctx = createdContexts[0];
    expect(ctx).toBeDefined();

    const cues: SoundCueId[] = [
      "summon",
      "spellMeteor",
      "spellHaste",
      "spellNova",
      "towerBreak",
      "bossSpawn",
      "victory",
      "defeat",
      "uiTap"
    ];
    for (const cue of cues) {
      sound.play(cue, -0.4);
    }
    const createdBeforeMute = ctx?.oscillatorsCreated ?? 0;
    expect(createdBeforeMute).toBeGreaterThanOrEqual(cues.length);

    sound.setMuted(true);
    expect(sound.isMuted).toBe(true);
    sound.play("summon", 0.3);
    expect(ctx?.oscillatorsCreated).toBe(createdBeforeMute);

    sound.setMuted(false);
    sound.setAdSuspended(true);
    sound.play("summon", 0);
    expect(ctx?.oscillatorsCreated).toBe(createdBeforeMute);

    sound.setAdSuspended(false);
    sound.setVolume(0.5);
    sound.play("uiTap");
    expect(ctx?.oscillatorsCreated).toBeGreaterThan(createdBeforeMute);

    sound.destroy();
    delete win.AudioContext;
  });
});
