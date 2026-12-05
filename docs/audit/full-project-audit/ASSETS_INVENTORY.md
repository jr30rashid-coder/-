# جرد الأصول والخامات والخطوط والأكواد غير المستخدمة (ASSETS INVENTORY)

يلتزم المشروع بسياسة **صفر أصول ثنائية خارجية غير موثقة وصفر روابط شبكية وقت التشغيل**، ويتم التحقق من ذلك آلياً عبر `reverse-td-3d/scripts/validate-assets.mjs` ومستندات `ASSETS.md` و`CREDITS.md`.

---

## 1. ملفات الأصول الثابتة الفعلية على القرص (`public/assets/`)

لا توجد على القرص سوى ملفات عائلة خط **Cairo** الأربعة ورخصتها الرسمية (إجمالي `61,923` بايت = `60.47 KiB`):

| المسار الفعلي | النوع | الحجم بالبايت | الترخيص والمصدر | حالة الاستخدام |
| --- | --- | --- | --- | --- |
| `public/assets/fonts/cairo-arabic-400-normal.woff2` | خط ويب عربي عادي | `13,292 B` | `SIL Open Font License 1.1` (`@fontsource/cairo`) | **مستخدم فعلياً** في `@font-face` داخل `main.css` |
| `public/assets/fonts/cairo-arabic-700-normal.woff2` | خط ويب عربي عريض | `13,952 B` | `SIL Open Font License 1.1` | **مستخدم فعلياً** للعناوين والأرقام العربية |
| `public/assets/fonts/cairo-latin-400-normal.woff2` | خط ويب لاتيني عادي | `15,016 B` | `SIL Open Font License 1.1` | **مستخدم فعلياً** للوضع الإنجليزي والأرقام |
| `public/assets/fonts/cairo-latin-700-normal.woff2` | خط ويب لاتيني عريض | `15,284 B` | `SIL Open Font License 1.1` | **مستخدم فعلياً** |
| `public/assets/fonts/Cairo-OFL.txt` | نص الرخصة القانونية | `4,379 B` | `SIL OFL 1.1` (Mohamed Gaber / Giza Project) | **إلزامي قانونياً** ويُنسخ إلى `dist/assets/fonts/` |

---

## 2. الخامات الإجرائية المولّدة وقت التشغيل (`Procedural PBR Textures`)

يولّد `ProceduralTextureFactory.ts` عبر دوال `proceduralPixels.ts` **9 مجموعات خامات × 3 خرائط (`Albedo` + `Normal` + `Roughness`) = 27 نسيج `CanvasTexture` بدقة `512×512`** (`~28.3 MiB` في ذاكرة GPU عند فك الضغط مع الـ mipmaps، وصفر بايت كملفات صور على القرص):

| معرف الخامة (`id`) | الاستخدام في المشهد | الخرائط المولّدة | التكرار (`Repeat`) | الحالة |
| --- | --- | --- | --- | --- |
| `grass` | سطح تضاريس الوادي (`terrain-dawn-forest`) | Albedo + Sobel Normal + Roughness | `22 × 22` | **مستخدم** |
| `dirt` | شريط الطريق الترابي (`road-stone-path`) | Albedo + Sobel Normal + Roughness | `1 × 26` | **مستخدم** |
| `stone` | الصخور، رصف الطريق، قواعد الأبراج، ودرع الغرغول الحجري | Albedo + Sobel Normal + Roughness | `1×1` إلى `2×2` | **مستخدم** |
| `castleWall` | جدران وأبراج قلعة الفجر والبوابة الأمامية | Albedo + Sobel Normal + Roughness | `3 × 3` | **مستخدم** |
| `roofSlate` | الأسقف المخروطية الزرقاء للقلعة وأردية الفرسان والرايات | Albedo + Sobel Normal + Roughness | `2 × 2` | **مستخدم** |
| `timber` | الأسوار الخشبية، المتاريس، الصناديق، وهياكل الباليستا | Albedo + Sobel Normal + Roughness | `2 × 2` | **مستخدم** |
| `bark` | جذوع أشجار الصنوبر والأشجار الورقية وعصا سيد الأرواح | Albedo + Sobel Normal + Roughness | `1 × 2` | **مستخدم** |
| `sand` | رقعة الرمل (`riverbank-sand`) | Albedo + Sobel Normal + Roughness | `6 × 6` | **مستخدم** (رغم غياب النهر) |
| `volcanic` | بوابة الصدع المظلم، النتوءات البركانية، ودروع وجلود وحوش الظلام | Albedo + Sobel Normal + Roughness | `2 × 2` | **مستخدم بكثافة** |

---

## 3. النماذج ثلاثية الأبعاد، الأيقونات، والأصوات (توليد برمجي 100%)

- **النماذج ثلاثية الأبعاد (`glTF / OBJ / FBX`):** **`0` ملفات خارجية.** جميع الشخصيات والأبراج والقلعة والبوابة والأشجار مبنية برمجياً من هندسيات `Three.js` المخبوزة والمدمجة (`src/entities/meshBuilder.ts`).
- **الأيقونات المتجهية (`SVG`):** **`9` أيقونات متجهية مدمجة مباشرة في `index.html`** (أيقونة ترس القائمة + 5 أيقونات وحوش + 3 أيقونات تعاويذ)، مرسومة محلياً بدون أي سمة رابط خارجي للامتثال لبوابة `validate-assets.mjs`.
- **المؤثرات الصوتية (`MP3 / OGG / WAV`):** **`0` ملفات خارجية.** جميع المؤثرات التسعة (`uiTap`, `summon`, `spellMeteor`, `spellHaste`, `spellNova`, `towerBreak`, `bossSpawn`, `victory`, `defeat`) تُركّب لحظياً عبر مذبذبات ومرشحات وضوضاء `Web Audio API` داخل `src/audio/SoundEngine.ts`.

---

## 4. حجم مخرجات البناء الإنتاجي (`reverse-td-3d/dist/`)

| الملف الناتج | الحجم بالبايت | النسبة من الحزمة الفعلية | ملاحظات فنية ومهمة للإنتاج |
| --- | --- | --- | --- |
| `dist/index.html` | `16,796 B` (`16.4 KiB`) | `1.8%` | يضم هيكل الواجهة والأيقونات المتجهية المدمجة |
| `dist/assets/index-BSm8nXCG.css` | `14,912 B` (`14.6 KiB`) | `1.6%` | أنماط الواجهة النحيفة والنوافذ |
| `dist/assets/index-DLAunuks.js` | `834,894 B` (`815.3 KiB`، ونحو `~225 KiB` مضغوطاً بـ gzip) | `89.9%` | يضم مكتبة `Three.js` كاملة + المحرك + العالم + المحاكاة + الصوت + الواجهة |
| `dist/assets/fonts/*` (5 ملفات) | `61,923 B` (`60.5 KiB`) | `6.7%` | خطوط Cairo الأربعة + نص رخصة OFL |
| **إجمالي التحميل الفعلي للاعب** | **`928,525 B` (`~0.89 MiB` فقط!)** | **`100%`** | خفيف وسريع التحميل للغاية على شبكات الجوال |
| `dist/assets/index-DLAunuks.js.map` | `3,789,715 B` (`3.61 MiB`) | (ملف خريطة مصدر للتصحيح فقط) | يرفع إجمالي حجم مجلد `dist/` على القرص إلى `4,718,240 B` (`4.50 MiB` من أصل سقف `15 MiB`)؛ يُنصح بإيقاف `sourcemap: true` أو جعله `hidden` عند النشر التجاري النهائي. |

---

## 5. ملفات التوثيق واللقطات المرجعية (`reverse-td-3d/docs/`)

- **لقطات الشاشة (`docs/screenshots/`):** `15` ملف PNG بإجمالي `20.1 MiB` توثق المراحل `1` (`2` لقطات)، `2` (`4` لقطات)، `3` (`4` لقطات)، و`4` (`5` لقطات) — وهي أدلة تدقيق خارج حزمة `dist/`.
- **التقارير والقياسات (`docs/reports/`):** `9` ملفات (`stage-1..4.md` + ملفات `metrics.json`).

---

## 6. جرد الأكواد والدوال غير المستخدمة وقت التشغيل (Dead / Legacy Showcase Code)

لا توجد ملفات كاملة مهجورة داخل `src/`، ولكن توجد **دوال محددة بقيت من المراحل السابقة لأغراض اختبارات الوحدات فقط ولا تُستدعى في اللعبة الحية**:

1. `createMonsters()` في `src/entities/Monsters.ts` (`السطور 534–578`) — بقايا استعراض المرحلة 2.
2. `createPaladins()` في `src/entities/Paladins.ts` (`السطور 360–410`) — بقايا استعراض المرحلة 2.
3. `TowersBundle.update()` في `src/entities/Towers.ts` (`السطور 443–450`) — استُبدلت بـ `syncCombat()`.
4. `resolveActiveAnimState()`, `resolveActiveDamageState()`, `resolvePortalState()` في `src/entities/poseMath.ts` — دوال تدوير الاستعراض في المرحلة 2.
5. `parseShowcaseQuery()`, `buildShowcaseSearch()`, `cycleAnimSelection()`, `cycleDamageSelection()` في `src/ui/showcaseUrl.ts` — استُبدلت بدوال المرحلة 3 (`parseStage3Query`, `buildStage3Search`).
6. `adService.showInterstitial()` في `src/ads/AdService.ts` — جاهزة ومختبرة لكن غير مستدعاة في `src/main.ts`.
