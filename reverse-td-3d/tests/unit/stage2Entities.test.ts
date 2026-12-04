import { Color } from "three";
import { describe, expect, it } from "vitest";
import { disposeBundles } from "../../src/engine/dispose";
import { createContactShadows } from "../../src/entities/ContactShadows";
import { createMonsters } from "../../src/entities/Monsters";
import { createPaladins } from "../../src/entities/Paladins";
import { ACTOR_ANIM_STATES, DAMAGE_STATES, PORTAL_STATES } from "../../src/entities/poseMath";
import { createStage2Palette } from "../../src/entities/Stage2Palette";
import { createTowers } from "../../src/entities/Towers";
import { createMaterialLibrary } from "../../src/materials/textures";
import { createFortress } from "../../src/world/Fortress";
import { createPortal, PORTAL_SHARD_COUNT } from "../../src/world/Portal";
import { createProps } from "../../src/world/Props";

describe("Stage 2 3D entity bundles, damage states, and clean disposal", () => {
  it("builds articulated monsters, paladins, destructible towers, portal, castle, and tactical props", async () => {
    const seed = 741_932;
    const library = await createMaterialLibrary(undefined, 16);
    const palette = createStage2Palette(library);

    const monsters = createMonsters(seed, palette);
    expect(monsters.rigs).toHaveLength(5);
    const gargoyle = monsters.rigs.find((r) => r.archetype === "gargoyle");
    const necromancer = monsters.rigs.find((r) => r.archetype === "necromancer");
    expect(gargoyle?.leftWing).not.toBeNull();
    expect(gargoyle?.rightWing).not.toBeNull();
    expect(necromancer?.cape).not.toBeNull();

    for (const state of ACTOR_ANIM_STATES) {
      monsters.update(1.25, state);
    }

    const paladins = createPaladins(seed, palette);
    expect(paladins.rigs).toHaveLength(6);
    for (const state of ACTOR_ANIM_STATES) {
      paladins.update(0.95, state);
    }

    const contactShadows = createContactShadows([
      ...monsters.rigs.map((rig) => ({
        root: rig.root,
        pelvis: rig.pelvis,
        basePelvisY: rig.basePelvisY,
        baseRadius: 1.4,
        tint: new Color(0x0b0614)
      })),
      ...paladins.rigs.map((rig) => ({
        root: rig.root,
        pelvis: rig.pelvis,
        basePelvisY: rig.basePelvisY,
        baseRadius: 1.15,
        tint: new Color(0x0d1118)
      }))
    ]);
    expect(contactShadows.mesh.count).toBe(11);
    contactShadows.update();

    const towers = createTowers(seed, library, palette);
    expect(towers.towers).toHaveLength(4);

    towers.update(0.5, "intact");
    for (const t of towers.towers) {
      expect(t.crown.visible).toBe(true);
      expect(t.turret.visible).toBe(true);
      expect(t.rubbleLight.visible).toBe(false);
      expect(t.wreckedTurret.visible).toBe(false);
      expect(t.breachGroup.visible).toBe(false);
    }

    towers.update(1.0, "damaged");
    for (const t of towers.towers) {
      expect(t.crown.visible).toBe(true);
      expect(t.turret.visible).toBe(true);
      expect(t.rubbleLight.visible).toBe(true);
      expect(t.rubbleHeavy.visible).toBe(false);
    }

    towers.update(1.5, "critical");
    for (const t of towers.towers) {
      expect(t.crown.visible).toBe(false);
      expect(t.turret.visible).toBe(true);
      expect(t.rubbleHeavy.visible).toBe(true);
      expect(t.breachGroup.visible).toBe(true);
    }

    towers.update(2.0, "destroyed");
    for (const t of towers.towers) {
      expect(t.crown.visible).toBe(false);
      expect(t.turret.visible).toBe(false);
      expect(t.wreckedTurret.visible).toBe(true);
      expect(t.breachGroup.visible).toBe(true);
    }

    const portal = createPortal(seed, palette, false);
    expect(portal.shards.count).toBe(PORTAL_SHARD_COUNT);
    for (const pState of PORTAL_STATES) {
      portal.update(1.4, pState);
    }

    const fortress = createFortress(seed, library, false);
    for (const dState of DAMAGE_STATES) {
      fortress.update(1.1, dState);
    }

    const props = createProps(seed, library, 40, 12);
    expect(props.tacticalCount).toBe(26);
    props.update(1.0);

    disposeBundles([
      { materials: palette.materials },
      { geometries: monsters.geometries },
      { geometries: paladins.geometries },
      { geometries: contactShadows.geometries, materials: contactShadows.materials },
      { geometries: towers.geometries, materials: towers.materials },
      { geometries: portal.geometries, materials: portal.materials },
      { geometries: fortress.geometries, materials: fortress.materials, textures: fortress.textures },
      { geometries: props.geometries, materials: props.materials }
    ]);
    library.dispose();
    expect(library.textureCount).toBe(27);
  });
});
