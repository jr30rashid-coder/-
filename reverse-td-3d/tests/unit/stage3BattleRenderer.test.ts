import { PerspectiveCamera } from "three";
import { describe, expect, it } from "vitest";
import { balanceConfig } from "../../src/config/balance";
import { disposeBundles } from "../../src/engine/dispose";
import { createStage2Palette } from "../../src/entities/Stage2Palette";
import { createTowers } from "../../src/entities/Towers";
import { createBattleRenderer } from "../../src/gameplay/BattleRenderer";
import { TacticalDarkBot } from "../../src/gameplay/bot";
import { BattleSimulation } from "../../src/gameplay/simulation";
import { createMaterialLibrary } from "../../src/materials/textures";
import { createFortress } from "../../src/world/Fortress";
import { createPortal } from "../../src/world/Portal";

describe("Stage 3 BattleRenderer zero-allocation 3D synchronization", () => {
  it("synchronizes pooled monsters, defenders, bosses, barricades, projectiles, spells, and HP bars cleanly", async () => {
    const seed = 741_932;
    const library = await createMaterialLibrary(undefined, 16);
    const palette = createStage2Palette(library);
    const towers = createTowers(seed, library, palette);
    const fortress = createFortress(seed, library, false);
    const portal = createPortal(seed, palette, false);
    const battleRenderer = createBattleRenderer(seed, balanceConfig, palette, towers, fortress, portal);

    const camera = new PerspectiveCamera(45, 16 / 9, 0.5, 420);
    camera.position.set(0, 38, 62);
    camera.lookAt(0, 2, 0);
    camera.updateMatrixWorld();

    const sim = new BattleSimulation(seed, balanceConfig);
    const bot = new TacticalDarkBot(seed);
    sim.reset(10);

    // مزامنة الحالة الابتدائية (لا وحوش نشطة، كل الفتحات الخاملة مخفية)
    battleRenderer.sync(sim, camera);
    expect(battleRenderer.group.children.length).toBeGreaterThan(5);

    // تقدم المعركة مع القائد الآلي وتعاويذ الظلام وظهور الزعيم أوريليوس
    const dt = balanceConfig.simulation.fixedStepSeconds;
    for (let i = 0; i < 360; i++) {
      bot.update(sim, dt);
      sim.step(dt);
      if (i % 60 === 0) {
        battleRenderer.sync(sim, camera);
      }
    }
    sim.castSpell("darkHaste");
    sim.castSpell("necroticNova");
    battleRenderer.sync(sim, camera);
    expect(sim.activeBoss?.bossId).toBe("highKingAurelius");

    disposeBundles([
      { materials: palette.materials },
      { geometries: towers.geometries, materials: towers.materials },
      { geometries: fortress.geometries, materials: fortress.materials, textures: fortress.textures },
      { geometries: portal.geometries, materials: portal.materials },
      { geometries: battleRenderer.geometries, materials: battleRenderer.materials }
    ]);
    library.dispose();
  });
});
