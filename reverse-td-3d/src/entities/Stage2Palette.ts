import { Color, DoubleSide, MeshStandardMaterial, type Material } from "three";
import type { MaterialLibrary } from "../materials/textures";

export interface Stage2Palette {
  obsidianArmor: MeshStandardMaterial;
  ashenHide: MeshStandardMaterial;
  crimsonCarapace: MeshStandardMaterial;
  necroticCloth: MeshStandardMaterial;
  boneHorn: MeshStandardMaterial;
  abyssalEye: MeshStandardMaterial;
  soulFlame: MeshStandardMaterial;
  magmaCore: MeshStandardMaterial;
  steelPlate: MeshStandardMaterial;
  gildedTrim: MeshStandardMaterial;
  sunTabard: MeshStandardMaterial;
  templarCape: MeshStandardMaterial;
  arcaneCrystal: MeshStandardMaterial;
  charredWood: MeshStandardMaterial;
  scorchedStone: MeshStandardMaterial;
  ironBound: MeshStandardMaterial;
  materials: readonly Material[];
}

export function createStage2Palette(library: MaterialLibrary): Stage2Palette {
  const stone = library.entries.get("stone");
  const volcanic = library.entries.get("volcanic");
  const wood = library.entries.get("wood");
  const metal = library.entries.get("metal");
  const lava = library.entries.get("lava");
  const sand = library.entries.get("sand");
  const snow = library.entries.get("snow");
  if (!stone || !volcanic || !wood || !metal || !lava || !sand || !snow) {
    throw new Error("مكتبة خامات المرحلة الثانية غير مكتملة");
  }

  const obsidianArmor = volcanic.material.clone();
  obsidianArmor.color = new Color(0x302e3a);
  obsidianArmor.metalness = 0.42;
  obsidianArmor.roughness = 0.56;

  const ashenHide = volcanic.material.clone();
  ashenHide.color = new Color(0x524c54);
  ashenHide.roughness = 0.84;

  const crimsonCarapace = volcanic.material.clone();
  crimsonCarapace.color = new Color(0x7c2d26);
  crimsonCarapace.roughness = 0.68;

  const necroticCloth = stone.material.clone();
  necroticCloth.color = new Color(0x281e38);
  necroticCloth.roughness = 0.94;
  necroticCloth.side = DoubleSide;

  const boneHorn = sand.material.clone();
  boneHorn.color = new Color(0xd6ccb4);
  boneHorn.roughness = 0.62;

  const abyssalEye = new MeshStandardMaterial({
    color: 0xffb347,
    emissive: new Color(0xff6b1a),
    emissiveIntensity: 2.8,
    roughness: 0.25,
    metalness: 0.1
  });

  const soulFlame = new MeshStandardMaterial({
    color: 0xa66cff,
    emissive: new Color(0x8844ff),
    emissiveIntensity: 3.1,
    roughness: 0.2,
    metalness: 0.1
  });

  const magmaCore = lava.material.clone();
  magmaCore.emissiveIntensity = 3.2;

  const steelPlate = metal.material.clone();
  steelPlate.color = new Color(0xc0cad0);
  steelPlate.metalness = 0.84;
  steelPlate.roughness = 0.34;

  const gildedTrim = metal.material.clone();
  gildedTrim.color = new Color(0xe4be62);
  gildedTrim.metalness = 0.88;
  gildedTrim.roughness = 0.3;

  const sunTabard = snow.material.clone();
  sunTabard.color = new Color(0x1f4f73);
  sunTabard.roughness = 0.88;

  const templarCape = snow.material.clone();
  templarCape.color = new Color(0x183d5c);
  templarCape.roughness = 0.9;
  templarCape.side = DoubleSide;

  const arcaneCrystal = new MeshStandardMaterial({
    color: 0x7be0ff,
    emissive: new Color(0x39b8ff),
    emissiveIntensity: 2.75,
    roughness: 0.18,
    metalness: 0.25
  });

  const charredWood = wood.material.clone();
  charredWood.color = new Color(0x4c3c2d);
  charredWood.roughness = 0.92;

  const scorchedStone = stone.material.clone();
  scorchedStone.color = new Color(0x6e6c66);
  scorchedStone.roughness = 0.9;

  const ironBound = metal.material.clone();
  ironBound.color = new Color(0x5d666b);
  ironBound.metalness = 0.78;
  ironBound.roughness = 0.48;

  const materials: Material[] = [
    obsidianArmor,
    ashenHide,
    crimsonCarapace,
    necroticCloth,
    boneHorn,
    abyssalEye,
    soulFlame,
    magmaCore,
    steelPlate,
    gildedTrim,
    sunTabard,
    templarCape,
    arcaneCrystal,
    charredWood,
    scorchedStone,
    ironBound
  ];

  return {
    obsidianArmor,
    ashenHide,
    crimsonCarapace,
    necroticCloth,
    boneHorn,
    abyssalEye,
    soulFlame,
    magmaCore,
    steelPlate,
    gildedTrim,
    sunTabard,
    templarCape,
    arcaneCrystal,
    charredWood,
    scorchedStone,
    ironBound,
    materials
  };
}
