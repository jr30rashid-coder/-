# Assets

## سياسة عامة

- لا URLs خارجية في كود التشغيل، ولا مفاتيح أو أسرار.
- أي أصل خارجي مستقبلي يجب أن يكون CC0 أو متوافقًا، يُنزّل إلى `public/assets`، تُتحقق رخصته، ويُسجل هنا وفي CREDITS قبل الدمج.
- عند تعذر أصل خارجي، يولّد بديل إجرائي متماسك ويسجل هنا.
- الأصول المولدة حتمية وقابلة لإعادة البناء، ولا تحتاج إلى تنزيل وقت التشغيل.

## procedural PBR materials (`ProceduralTextureFactory`)

تُنشأ الخرائط التالية محليًا في المتصفح عند التهيئة عبر `src/materials/ProceduralTextureFactory.ts` بدقة **512×512 لكل خريطة**، وبذرة ثابتة من `src/materials/proceduralPixels.ts`، وتُدمج مباشرة في `MeshStandardMaterial` مع `map` (sRGB) و`normalMap` (Tangent-Space Sobel، خطي) و`roughnessMap` (خطي) وتتبع كامل للتخلص (`dispose`) لمنع تسرب الذاكرة.

| المعرف   | Albedo                   | Normal (Tangent-Space) | Roughness     | الاستخدام في المشهد               |
| -------- | ------------------------ | ---------------------- | ------------- | --------------------------------- |
| stone    | CanvasTexture            | CanvasTexture          | CanvasTexture | القلعة، البوابة، الحجارة          |
| volcanic | CanvasTexture            | CanvasTexture          | CanvasTexture | الجبال والصخور البركانية الداكنة  |
| grass    | CanvasTexture            | CanvasTexture          | CanvasTexture | الأرض والأعشاب                    |
| snow     | CanvasTexture            | CanvasTexture          | CanvasTexture | قمم الجبال الثلجية                |
| sand     | CanvasTexture            | CanvasTexture          | CanvasTexture | الضفة الرملية                     |
| metal    | CanvasTexture            | CanvasTexture          | CanvasTexture | البوابات والمباخر (metalness عالٍ) |
| wood     | CanvasTexture            | CanvasTexture          | CanvasTexture | جذوع الأشجار والأسوار والبوابة    |
| dirt     | CanvasTexture            | CanvasTexture          | CanvasTexture | الطريق الترابي                    |
| lava     | CanvasTexture + emissive | CanvasTexture          | CanvasTexture | جمر المباخر المتوهج               |

المجموع: **9 خامات × 3 خرائط = 27 خريطة**، مع color space مناسب: sRGB للألوان وlinear للـ normal/roughness. التغليف `RepeatWrapping` وanisotropy ‏4.

## procedural models and textures

| الأصل                                            | المصدر                           | الترخيص                 |
| ------------------------------------------------ | -------------------------------- | ----------------------- |
| Terrain heightfield and vertex colors            | `src/world/heightfield.ts`       | مشروع خاص               |
| Road ribbon and riverbank                        | `src/world/Terrain.ts`           | مشروع خاص               |
| Instanced trees, grass, rocks, mountains, fences | `src/world/Props.ts`             | مشروع خاص               |
| Citadel, gate, banners, braziers, cobbles        | `src/world/Fortress.ts`          | مشروع خاص               |
| Banner 256×384                                   | Canvas 2D procedural sun emblem  | مشروع خاص               |
| Sky gradient, sun disc, motes                    | GLSL procedural                  | مشروع خاص               |
| Local IBL                                        | Three.js RoomEnvironment + PMREM | MIT (مكتبة) / ناتج محلي |

## fonts

| الملف                                               | الاستخدام              | الترخيص |
| --------------------------------------------------- | ---------------------- | ------- |
| `public/assets/fonts/cairo-arabic-400-normal.woff2` | نص عربي عادي           | OFL-1.1 |
| `public/assets/fonts/cairo-arabic-700-normal.woff2` | عناوين عربية           | OFL-1.1 |
| `public/assets/fonts/cairo-latin-400-normal.woff2`  | أرقام ونص إنجليزي عادي | OFL-1.1 |
| `public/assets/fonts/cairo-latin-700-normal.woff2`  | عناوين إنجليزية        | OFL-1.1 |
| `public/assets/fonts/Cairo-OFL.txt`                 | نص الترخيص             | OFL-1.1 |

## generated evidence

- `docs/screenshots/stage-1-scene.png` — لقطة سطح مكتب من canvas الفعلي.
- `docs/screenshots/stage-1-mobile.png` — لقطة محاكاة Chromium للجوال.
- `docs/reports/stage-1-metrics*.json` — قياسات وقت الالتقاط.
- لا تُعد هذه الصور أصول runtime؛ هي أدلة مرحلة فقط.
