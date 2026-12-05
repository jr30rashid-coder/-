import { describe, expect, it } from "vitest";
import { CameraRig } from "../../src/camera/CameraRig";
import { sceneConfig } from "../../src/config/scene";

describe("CameraRig", () => {
  it("finishes after five seconds and hands off to orbit", () => {
    const canvas = document.createElement("canvas");
    canvas.width = 800;
    canvas.height = 600;
    const modes: string[] = [];
    const rig = new CameraRig({ canvas, reducedMotion: false, onModeChange: (m) => modes.push(m) });
    for (let i = 0; i < 110; i++) rig.update(0.05, (m) => modes.push(m));

    expect(rig.duration).toBe(5);
    expect(rig.currentMode).toBe("orbit");
    expect(rig.currentFocus).toBe("overview");
    expect(modes).toContain("orbit");
    rig.dispose();
  });

  it("supports Stage 2 showcase focus presets with smooth tweening and immediate jump", () => {
    const canvas = document.createElement("canvas");
    canvas.width = 800;
    canvas.height = 600;
    const rig = new CameraRig({ canvas, reducedMotion: false, initialFocus: "monsters" });
    expect(rig.currentFocus).toBe("monsters");
    expect(rig.currentMode).toBe("orbit");
    expect(rig.camera.position.x).toBeCloseTo(sceneConfig.camera.focusPresets.monsters.position[0], 3);

    rig.setFocus("towers", false);
    expect(rig.currentFocus).toBe("towers");
    for (let i = 0; i < 20; i++) rig.update(0.05);
    expect(rig.camera.position.x).toBeCloseTo(sceneConfig.camera.focusPresets.towers.position[0], 1);

    rig.replay();
    expect(rig.currentMode).toBe("cinematic");
    expect(rig.currentFocus).toBe("overview");

    rig.resize(412, 915);
    expect(rig.camera.fov).toBeGreaterThan(sceneConfig.camera.fov);
    expect(rig.camera.fov).toBeLessThanOrEqual(68);

    rig.resize(915, 412);
    expect(rig.camera.fov).toBe(sceneConfig.camera.fov);
    rig.dispose();
  });
});
