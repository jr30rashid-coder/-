# Assets

## سياسة عامة

- لا URLs خارجية في كود التشغيل، ولا مفاتيح أو أسرار.
- أي أصل خارجي مستقبلي يجب أن يكون CC0 أو متوافقًا، يُنزّل إلى `public/assets`، تُتحقق رخصته، ويُسجل هنا وفي CREDITS قبل الدمج.
- الأصول المولدة إجرائيًا حتمية وقابلة لإعادة البناء بالكامل دون تنزيل شبكي وقت التشغيل.

## procedural PBR materials (`ProceduralTextureFactory`)

تُنشأ الخرائط التالية محليًا في المتصفح عند التهيئة عبر `src/materials/ProceduralTextureFactory.ts` بدقة **512×512 لكل خريطة**، وبذرة ثابتة من `src/materials/proceduralPixels.ts`، وتُدمج في `MeshStandardMaterial` مع `map` (sRGB) و`normalMap` (Tangent-Space Sobel، خطي) و`roughnessMap` (خطي) وتتبع كامل للتخلص (`dispose`). تعيد `Stage2Palette` استخدام هذه الخرائط الـ 27 نفسها عبر مواد مشتقة للوحوش والفرسان والأبراج والبوابة دون زيادة عدد النسيجات في الذاكرة.

| المعرف   | Albedo                   | Normal (Tangent-Space) | Roughness | الاستخدام في المرحلة 2                                      |
| -------- | ------------------------ | ---------------------- | --------- | ----------------------------------------------------------- |
| stone    | CanvasTexture            | CanvasTexture          | Roughness | القلعة، الأبراج الأربعة، الأنقاض، الحجارة                   |
| volcanic | CanvasTexture            | CanvasTexture          | Roughness | بوابة الصدع، دروع الوحوش، الغرغول، المعالم الرونية          |
| grass    | CanvasTexture            | CanvasTexture          | Roughness | التضاريس وأوراق الأشجار                                     |
| snow     | CanvasTexture            | CanvasTexture          | Roughness | قمم الجبال، عباءات وشعارات فرسان النور وأسقف الأبراج        |
| sand     | CanvasTexture            | CanvasTexture          | Roughness | الضفة الرملية، قرون وعصي الوحوش العظمية                     |
| metal    | CanvasTexture            | CanvasTexture          | Roughness | دروع وأسلحة الفرسان، مدافع الأبراج، البوابة الحديدية        |
| wood     | CanvasTexture            | CanvasTexture          | Roughness | الأشجار، الأسوار، هيكل المنجنيق، المتاريس والعوارض المحترقة |
| dirt     | CanvasTexture            | CanvasTexture          | Roughness | الطريق الرئيسي                                              |
| lava     | CanvasTexture + emissive | CanvasTexture          | Roughness | نواة الصهارة في الوحوش، برج المشعل، وجمر الاختراق والتدمير  |

المجموع الثابت في الذاكرة: **9 خامات × 3 خرائط = 27 خريطة PBR** بدقة `512×512`.

## procedural 3D models, rigs and shaders

| الأصل                                              | المصدر                                        | الترخيص                 |
| -------------------------------------------------- | --------------------------------------------- | ----------------------- |
| 5 Articulated Monsters (`imp`..`behemoth`)         | `src/entities/Monsters.ts` + `poseMath.ts`    | مشروع خاص               |
| 6 Articulated Paladins (`vanguard`..`archmarshal`) | `src/entities/Paladins.ts` + `poseMath.ts`    | مشروع خاص               |
| 4 Destructible Towers (4 damage states each)       | `src/entities/Towers.ts` + `meshBuilder.ts`   | مشروع خاص               |
| Abyssal Dark Rift Portal + 12 orbiting shards      | `src/world/Portal.ts` (GLSL + InstancedMesh)  | مشروع خاص               |
| Dawn Citadel + Barbican + siege breach states      | `src/world/Fortress.ts`                       | مشروع خاص               |
| Tactical props (barricades, standards, crates)     | `src/world/Props.ts` (InstancedMesh)          | مشروع خاص               |
| Terrain heightfield, road ribbon, riverbank        | `src/world/heightfield.ts`, `Terrain.ts`      | مشروع خاص               |
| Banner 256×384                                     | Canvas 2D procedural sun emblem               | مشروع خاص               |
| Sky gradient, sun disc, forest motes               | `src/world/Sky.ts`, `Props.ts` (GLSL)         | مشروع خاص               |
| Local IBL                                          | Three.js `RoomEnvironment` + `PMREMGenerator` | MIT (مكتبة) / ناتج محلي |
| Procedural Web Audio SFX (9 stereo cues)           | `src/audio/SoundEngine.ts` (Web Audio API)    | مشروع خاص               |
| Inline HUD Vector Icons (Units, Spells, Citadel)   | `index.html` (Zero-URL inline `<svg>`)        | مشروع خاص               |

## fonts

| الملف                                               | الاستخدام              | الترخيص |
| --------------------------------------------------- | ---------------------- | ------- |
| `public/assets/fonts/cairo-arabic-400-normal.woff2` | نص عربي عادي           | OFL-1.1 |
| `public/assets/fonts/cairo-arabic-700-normal.woff2` | عناوين عربية           | OFL-1.1 |
| `public/assets/fonts/cairo-latin-400-normal.woff2`  | أرقام ونص إنجليزي عادي | OFL-1.1 |
| `public/assets/fonts/cairo-latin-700-normal.woff2`  | عناوين إنجليزية        | OFL-1.1 |
| `public/assets/fonts/Cairo-OFL.txt`                 | نص الترخيص             | OFL-1.1 |

## generated evidence

- `docs/screenshots/stage-4-mobile-portrait-hud.png` — واجهة اللعب النحيفة على الجوال العمودي (`412×915`) مع كبسولة الحالة العلوية وشريط الأوامر السفلي بلمسة واحدة.
- `docs/screenshots/stage-4-mobile-landscape-hud.png` — واجهة اللعب المستجيبة على الجوال الأفقي (`915×412`) مع كبسولة الزعيم والواجهة الإنجليزية.
- `docs/screenshots/stage-4-desktop-hud.png` — واجهة اللعب النحيفة على سطح المكتب (`1440×900`) مع بقاء أكثر من 90% من الميدان مفتوحًا.
- `docs/screenshots/stage-4-campaign-modal.png` — خريطة الحملة المستقلة (`1–10` + الطور اللانهائي).
- `docs/screenshots/stage-4-upgrades-modal.png` — نافذة الترقيات الدائمة باستخدام جوهر الظلام.
- `docs/reports/stage-4-metrics*.json` — قياسات وقت الالتقاط والتحقق الآلي لبوابة المرحلة الرابعة.
