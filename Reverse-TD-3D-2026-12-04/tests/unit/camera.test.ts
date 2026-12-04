import { describe, expect, it } from "vitest";
import { CameraRig } from "../../src/camera/CameraRig";

describe("CameraRig", () => {
  it("finishes after five seconds", () => {
    const canvas = document.createElement("canvas");
    canvas.width = 800;
    canvas.height = 600;
    const modes: string[] = [];
    const rig = new CameraRig({ canvas, reducedMotion: false, onModeChange: (m) => modes.push(m) });
    for (let i = 0; i < 110; i++) rig.update(0.05, (m) => modes.push(m));

    expect(rig.duration).toBe(5);
    expect(rig.currentMode).toBe("orbit");
    expect(modes).toContain("orbit");
    rig.dispose();
  });
});
