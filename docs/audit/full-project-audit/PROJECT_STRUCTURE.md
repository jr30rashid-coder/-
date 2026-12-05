# جرد الهيكل الكامل للمشروع والخريطة المعمارية (PROJECT STRUCTURE)

يوثق هذا التقرير جميع المجلدات والملفات البرمجية والتكوينية والاختبارية الخاصة بلعبة **الهجوم المعاكس: سادة الظلام** داخل `reverse-td-3d/` بالإضافة إلى ارتباطها بجذر المستودع، مع تحديد حالة الاستخدام الفعلي لكل وحدة وعلاقتها ببقية الأنظمة.

---

## 1. شجرة المجلدات الرئيسية والفرعية

```text
/home/user/- (جذر المستودع jr30rashid-coder/-)
├── .github/workflows/
│   └── reverse-td-3d-ci.yml          # مسار فحص CI الفعلي للعبة على GitHub Actions
├── [ملفات مشروع أندرويد مستقل قديم: app/, gradle/, build.gradle.kts, README.md ...]
├── docs/audit/full-project-audit/    # مجلد تقارير التدقيق الشامل الحالي (مستقل تماماً)
└── reverse-td-3d/                    # الجذر الفعلي للعبة الهجوم المعاكس: سادة الظلام
    ├── .devcontainer/                # إعداد بيئة GitHub Codespaces
    ├── .github/                      # قوالب وسير عمل محلي مصمم لمستودع مستقل مستقبلاً
    ├── public/assets/fonts/          # خطوط Cairo المحلية (.woff2) + رخصة OFL-1.1
    ├── scripts/
    │   └── validate-assets.mjs       # بوابة التحقق الصارمة من الأصول وحجم الحزمة ومنع الروابط الخارجية
    ├── src/
    │   ├── main.ts                   # نقطة الدخول وربط الواجهة والمحرك والحفظ والصوت والإعلانات
    │   ├── global.d.ts               # تعريفات الأنواع العامة وواجهة الفحص الآلي (__RTD3D__)
    │   ├── config/                   # إعدادات المشهد والجودة وجدول التوازن المركزي
    │   ├── engine/                   # المحرك الرئيسي ودورة الحياة والتخلص من موارد GPU
    │   ├── camera/                   # نظام الكاميرا السينمائية والمدارية والتأطير المستجيب
    │   ├── rendering/                # خط المعالجة البعدية (Bloom, SMAA, Vignette, ACES)
    │   ├── materials/                # توليد البيكسلات ومصنع خامات PBR الـ 27
    │   ├── world/                    # التضاريس، السماء، الإضاءة، الغابة، البوابة المظلمة، القلعة
    │   ├── entities/                 # هياكل وحركات الوحوش، الفرسان، الأبراج، وظلال التلامس
    │   ├── gameplay/                 # شبكة A*، المحاكاة الحتمية، القائد الآلي، ومزامن الرسم القتالي
    │   ├── audio/                    # مُركّب المؤثرات الصوتية الإجرائي (Web Audio API)
    │   ├── save/                     # نظام الحفظ v2، الترحيل، الترقيات، والإنجازات
    │   ├── ads/                      # طبقة تجريد الإعلانات الآمنة والمعزولة
    │   ├── i18n/                     # قواميس الترجمة العربية (RTL) والإنجليزية (LTR)
    │   ├── ui/                       # متغيرات التصميم اللونية ومعالجة معاملات الرابط (URL)
    │   └── styles/                   # أنماط الواجهة النحيفة والنوافذ والاستجابة للشاشات
    ├── tests/
    │   ├── unit/                     # 17 ملف اختبار وحدات وتغطية (Vitest + jsdom)
    │   └── e2e/                      # اختبار التكامل البصري والوظيفي الشامل (Playwright)
    ├── docs/
    │   ├── ARCHITECTURE.md           # وثيقة المعمارية الفنية
    │   ├── PERFORMANCE.md            # ميزانيات الأداء وحدود الرسومات
    │   ├── STAGE_GATES.md            # سياسة بوابات المراحل الخمس
    │   ├── TESTING.md                # استراتيجية الفحص الآلي واليدوي
    │   ├── reports/                  # تقارير وقياسات JSON للمراحل 1..4
    │   └── screenshots/              # 15 لقطة PNG مرجعية للمراحل 1..4
    └── dist/                         # مخرجات البناء الإنتاجي (تُخدم حالياً على المنفذ 5173)
```

---

## 2. الجرد التفصيلي لجميع الوحدات والملفات

### أ. ملفات الإعداد والبناء والنشر

| المسار | الوظيفة | مستخدم فعلياً؟ | العلاقة بالأنظمة | الحالة والملاحظات |
| --- | --- | --- | --- | --- |
| `.github/workflows/reverse-td-3d-ci.yml` | تشغيل الفحص الكامل (Typecheck, Lint, Format, Vitest, Build, Validate, Playwright) عند كل دفع أو PR | **نعم (فعّال)** | يشغّل أوامر `reverse-td-3d/package.json` | مكتمل وأخضر (`Run 47560605306`)؛ ملاحظة: اسم أرتيفاكت اللقطات لا يزال `stage-3-evidence`. |
| `reverse-td-3d/.github/workflows/ci.yml` و`pages.yml` | مسارات CI وGitHub Pages مجهزة لحالة نقل المجلد إلى مستودع مستقل | **خاملة حالياً** | لا يقرؤها GitHub إلا إذا كانت في جذر المستودع | سليمة، و`PAGES_ENABLED` مضبوط افتراضياً على عدم النشر دون إذن المالك. |
| `reverse-td-3d/package.json` | تعريف الاعتماديات وأوامر البناء والفحص والإصدار (`4.0.0-stage4`) | **نعم** | يتحكم في Vite, TSC, ESLint, Vitest, Playwright | مكتمل؛ يعتمد حصرياً على `three@^0.187.0` وقت التشغيل. |
| `reverse-td-3d/vite.config.ts` | إعداد حزم البناء (`base: './'`) وخادم التطوير والمعاينة (`host: 0.0.0.0`, `allowedHosts: true`, CORS) | **نعم** | يبني `dist/` ويخدم المعاينة الحية على `:5173` | مكتمل ومتوافق مع بيئات العرض المضمنة (iframes). |
| `reverse-td-3d/tsconfig.json` | إعدادات TypeScript الصارمة (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) | **نعم** | يفحص `src/`, `tests/`, `vite.config.ts`, `playwright.config.ts` | مكتمل بلا أخطاء. |
| `reverse-td-3d/eslint.config.js` | قواعد التدقيق البرمجي الصارم (`strictTypeChecked` + منع `console.log` وإلزام `interface`) | **نعم** | يفحص جميع ملفات `.ts` | مكتمل (`0` تحذيرات أو أخطاء). |
| `reverse-td-3d/vitest.config.ts` | إعداد اختبارات الوحدات وتغطية `v8` بعتبة إلزامية `>= 80%` | **نعم** | يشغّل `tests/unit/*.test.ts` | مكتمل؛ لا يشمل `Engine.ts` و`main.ts` في التغطية لأنهما يُفحصان عبر Playwright WebGL. |
| `reverse-td-3d/playwright.config.ts` | إعداد متصفحي الفحص (`desktop-chromium 1440×900` و`mobile-chromium 412×915`) مع `SwiftShader` | **نعم** | يشغّل `tests/e2e/stage4.spec.ts` على المنفذ `4173` | مكتمل مع `--bypass-lock` لتجنب التعارض مع خادم `:5173`. |
| `reverse-td-3d/scripts/validate-assets.mjs` | منع أي رابط `http://` أو `https://` أو `TODO`/`FIXME` والتحقق من الخطوط الـ 5 والخامات الـ 9 وحجم `dist <= 15 MiB` | **نعم** | بوابة إلزامية في CI ومحلياً | مكتمل وصارم جداً (يرفض حتى `xmlns` القياسية في SVG إن احتوت رابطاً). |

---

### ب. ملفات إعداد اللعبة والتوازن (`src/config/`)

| المسار | الوظيفة | مستخدم فعلياً؟ | العلاقة بالأنظمة | الحالة والملاحظات |
| --- | --- | --- | --- | --- |
| `src/config/scene.ts` | إعداد البذرة (`741_932`)، الضباب، الـ Bloom، مسار الكاميرا السينمائي، 6 زوايا تركيز، الشمس، ومستويات الجودة (`low`, `medium`, `high`, `auto`) | **نعم** | يغذي `Engine`, `CameraRig`, `Sky`, `PostProcessing`, `main` | مكتمل؛ زاوية `overview` لا تُظهر البوابة الغربية في الكادر الافتراضي. |
| `src/config/balance.ts` | المصدر الوحيد لجميع أرقام اللعب: الشبكة، الاقتصاد، النجوم، 5 وحوش، 3 تعاويذ، 4 أبراج، 3 فرسان، 3 زعماء، 10 مراحل، والطور اللانهائي + `validateBalance()` | **نعم** | يغذي `BattleSimulation`, `TacticalDarkBot`, `BattleRenderer`, `Engine`, `main` | مكتمل ومفحوص آلياً عند بدء المحرك. |

---

### ج. ملفات محرك الرسومات والكاميرا والخامات (`src/engine/`, `src/camera/`, `src/rendering/`, `src/materials/`)

| المسار | الوظيفة | مستخدم فعلياً؟ | العلاقة بالأنظمة | الحالة والملاحظات |
| --- | --- | --- | --- | --- |
| `src/engine/Engine.ts` | منسق دورة الحياة الكامل: تهيئة WebGL2، البيئة المضيئة، العالم، المحاكاة، البوت، حلقة الإطار، التقاط الصوت والنتيجة، والتقاط الأشعة (`Raycaster`) | **نعم** | القلب الجامع لكل وحدات `world`, `entities`, `gameplay`, `rendering`, `camera` | مكتمل (`stage: 4`)؛ يقدّم المحاكاة `2.2s` في `finishStartup()`. |
| `src/engine/dispose.ts` | تحرير الهندسيات والمواد والنسيجات بشكل صريح لمنع تسرب GPU | **نعم** | يستدعيه `Engine.destroy()` ومرحلة بناء البيئة | مكتمل. |
| `src/camera/CameraRig.ts` | لقطة افتتاحية مدتها `5s` من 4 مقاطع ثم تسليم سلس إلى `OrbitControls` مقيدة مع دعم الوضع العمودي (`FOV <= 68°` وتكبير مسافة التأطير) | **نعم** | يُقاد بواسطة `Engine` ويتلقى أوامر التركيز والإعادة | مكتمل؛ تنبيه: دالة `setFocus(..., true)` الفورية لا تضرب المسافة في `portraitScale` بعكس `finishCinematic()`. |
| `src/rendering/PostProcessing.ts` | خط `EffectComposer` (Render + UnrealBloom + SMAA + Output + VignetteGrade) مع `ACESFilmicToneMapping` | **نعم** | يُستدعى في كل إطار عبر `renderPipeline()` | مكتمل؛ عتبة الـ Bloom مرتفعة (`1.65`) فتحصر التوهج في الحمم والبلورات والصدع فقط. |
| `src/materials/proceduralPixels.ts` | مولد خرائط البيكسل الحتمية (`Albedo`, `Tangent-Space Sobel Normal`, `Roughness`) لـ 9 خامات طبيعية ومعدنية | **نعم** | يغذي `ProceduralTextureFactory` | مكتمل (`650+` سطر من التوليد الرياضي الخالص). |
| `src/materials/ProceduralTextureFactory.ts` | تحويل مصفوفات البيكسل إلى `CanvasTexture` وبناء `MeshStandardMaterial` مع تتبع إحصاءات الذاكرة والتخلص | **نعم** | يُستدعى عبر `textures.ts` عند التحميل | مكتمل ومغطى باختبارات وحدات شاملة. |
| `src/materials/textures.ts` | واجهة بناء مكتبة المواد التسع (`createMaterialLibrary`) مع شريط التقدم | **نعم** | يُستدعى في `Engine.create()` | مكتمل. |

---

### د. ملفات العالم والبيئة ثلاثية الأبعاد (`src/world/`)

| المسار | الوظيفة | مستخدم فعلياً؟ | العلاقة بالأنظمة | الحالة والملاحظات |
| --- | --- | --- | --- | --- |
| `src/world/heightfield.ts` | معادلات الارتفاعات الحتمية (`fbm` + تسوية ممر الطريق وهضبة القلعة وبوابة الصدع) ومنحنى الطريق `pathCenterZ(x)` | **نعم** | مرجع مشترك لـ `Terrain`, `Props`, `Fortress`, `Portal`, `Towers`, `simulation`, `astar` | مكتمل ومتسق رياضياً بين الرسم والمحاكاة. |
| `src/world/Terrain.ts` | شبكة التضاريس الملونة رأسياً (`terrain-dawn-forest`)، شريط الطريق الترابي (`road-stone-path`)، ورقعة الرمل (`riverbank-sand`) | **نعم** | يُنشأ مرة واحدة في `Engine.create()` | مكتمل تقنياً؛ رقعة الرمل معزولة بلا نهر أو مياه؛ الدالتان `terrainHeightAt` و`worldEdgeHeight` للتصدير الاختباري فقط. |
| `src/world/Sky.ts` | قبة السماء بشيدر تدرج فجري وقرص الشمس + `HemisphereLight` + `DirectionalLight` بظلال `PCFShadowMap` | **نعم** | يُنشأ في `Engine.create()` | يعمل، لكن تدرج السماء الأزرق والقرص الشمسي يقعان فوق زاوية رؤية الكاميرا الافتراضية. |
| `src/world/Props.ts` | غابة منخفضة المضلعات عبر `InstancedMesh`: خصل عشب، أشجار صنوبر وأشجار ورقية، صخور، جبال مغطاة بالثلج، أسوار خشبية، 26 دعامة تكتيكية، وذرات غبار مضيئة (`motes`) | **نعم** | يُنشأ في `Engine.create()` وتُحدّث الذرات كل إطار | يعمل؛ كثافة العشب ضعيفة جداً (`2000` خصلة موزعة على `44,100 m²`). |
| `src/world/Portal.ts` | بوابة الصدع المظلم عند `x = -80` بمسلات بركانية ورونيات متوهجة وشيدر دوامة GLSL و12 شظية صخرية دائرة وإضاءة نقطية بنفسجية | **نعم** | يُحدّث عبر `BattleRenderer` بحالات `PortalState` الأربع | مكتمل بصرياً، لكنه يقع خارج الكادر الافتراضي للكاميرا (`overview`). |
| `src/world/Fortress.ts` | قلعة الفجر البشرية (`x = 74`) والبوابة الأمامية المحصنة (`x = 53`) والأسوار الستائرية والبوابة الحديدية المنزلقة والرايتان والمشاعل وحطام الحصار و90 حجر طريق | **نعم** | يُحدّث عبر `BattleRenderer` حسب حالة التضرر واختراق البوابة | مكتمل؛ الرايتان الملكيتان محجوبتان خلف البوابة الأمامية المضافة في المرحلة 2. |

---

### هـ. ملفات الشخصيات والأبراج والأنيميشن (`src/entities/`)

| المسار | الوظيفة | مستخدم فعلياً؟ | العلاقة بالأنظمة | الحالة والملاحظات |
| --- | --- | --- | --- | --- |
| `src/entities/meshBuilder.ts` | أدوات دمج وخبز الهندسيات (`bakeGeometry`, `fuseParts`) لتقليل `Draw Calls` | **نعم** | أساس لبناء جميع الوحوش والفرسان والأبراج والدعامات | مكتمل. |
| `src/entities/Stage2Palette.ts` | اشتقاق 16 مادة لونية ومعدنية ومتوهجة من مكتبة المواد التسع دون مضاعفة النسيجات | **نعم** | يغذي `Monsters`, `Paladins`, `Towers`, `Portal`, `BattleRenderer` | مكتمل. |
| `src/entities/poseMath.ts` | حساب الحركات الإجرائية للمفاصل (`idle`, `march`, `attack`, `hit`) ومعاملات التضرر للأبنية والبوابة | **نعم** | يُستدعى كل إطار في `BattleRenderer` | مكتمل؛ لا توجد حالة أنيميشن خامسة للموت (`death`)؛ الدوال `resolveActiveAnimState` و`resolveActiveDamageState` و`resolvePortalState` بقيت من معرض المرحلة 2 ولا تُستدعى وقت التشغيل. |
| `src/entities/Monsters.ts` | بناء الهياكل المفصلية لفئات الوحوش الخمس (`buildMonsterRig`) وتطبيق الوضعيات (`applyMonsterPose`) | **جزئي (دالة يتيمة)** | `BattleRenderer` يستدعي `buildMonsterRig` و`applyMonsterPose` | الدالة `createMonsters()` (السطور 534–578) **غير مستخدمة وقت التشغيل** منذ المرحلة 3 (تُستخدم في اختبار الوحدة فقط). |
| `src/entities/Paladins.ts` | بناء هندسيات رتب الفرسان الثلاث (`createRankGeometries`, `instantiatePaladin`, `applyPaladinPose`) | **جزئي (دالة يتيمة)** | `BattleRenderer` يستدعي الدوال الثلاث لبناء تجمع المدافعين والزعماء | الدالة `createPaladins()` (السطور 360–410) **غير مستخدمة وقت التشغيل** منذ المرحلة 3. |
| `src/entities/Towers.ts` | بناء الأبراج الأربعة (`ballista`, `pyre`, `arcanum`, `bastion`) بـ 4 حالات تضرر ومزامنة كل برج فردياً (`syncCombat`) | **نعم** | يُبنى في `Engine` ويُزامن في `BattleRenderer` | مكتمل؛ دالة `update()` الجماعية القديمة بقيت للتوافق الاختباري بينما يستخدم التشغيل الفعلي `syncCombat()`. |
| `src/entities/ContactShadows.ts` | ظلال تلامس ناعمة مجمّعة في `InstancedMesh` واحد تحت جميع الوحدات النشطة (`36` مرساة) | **نعم** | يُنشأ ويُحدّث داخل `BattleRenderer` | مكتمل وعالي الكفاءة. |

---

### و. ملفات اللعب والمحاكاة والخدمات الفوقية والواجهة (`src/gameplay/`, `src/audio/`, `src/save/`, `src/ads/`, `src/i18n/`, `src/ui/`, `src/styles/`)

| المسار | الوظيفة | مستخدم فعلياً؟ | العلاقة بالأنظمة | الحالة والملاحظات |
| --- | --- | --- | --- | --- |
| `src/gameplay/astar.ts` | شبكة ملاحة `48×16` وخوارزمية `A*` بكومة ثنائية ومصفوفات مسبقة التخصيص وتبسيط المسار بخط الرؤية | **نعم (للوحوش الأرضية فقط)** | مملوك داخل `BattleSimulation` | مكتمل للوحوش؛ **المدافعون لا يستخدمونه**. |
| `src/gameplay/simulation.ts` | المحاكاة القتالية الحتمية الكاملة: الوحوش، الفرسان، الزعماء، الأبراج، المتاريس، المقذوفات، التعاويذ، المانا، التوقيت، النجوم، الترقيات، والطور اللانهائي | **نعم** | يُدار بواسطة `Engine` ويقرؤه `BattleRenderer` والواجهة | مكتمل رياضياً. |
| `src/gameplay/bot.ts` | القائد الآلي التكتيكي الحتمي (`TacticalDarkBot`) ودالة التشغيل السريع للاختبارات (`runSeededBotMatch`) | **نعم** | يعمل داخل `Engine` عند تفعيل `botEnabled` | مفعّل افتراضياً عند فتح اللعبة (`currentBot = true`) مما يسبب لعب اللعبة لنفسها تلقائياً! |
| `src/gameplay/BattleRenderer.ts` | طبقة الربط الصفرية التخصيص بين `BattleSimulation` ومشهد `Three.js` (تجمعات الوحوش والمدافعين + 5 شبكات `InstancedMesh`) | **نعم** | يُستدعى في `Engine.syncDynamicEntities()` | مكتمل. |
| `src/audio/SoundEngine.ts` | توليد 9 مؤثرات صوتية محلية بـ `Web Audio API` مع توزيع ستيريو وكتم تلقائي عند الخلفية أو الإعلانات | **نعم** | يُفعّل عند أول نقرة ويستجيب لإشارات `Engine` وأزرار الواجهة | يعمل للمؤثرات التسعة؛ لا توجد موسيقى خلفية ولا أصوات ضربات السيوف/الأبراج، ودالة `setVolume()` غير مربوطة بمنزلق في الواجهة. |
| `src/save/SaveStore.ts` | حفظ واسترجاع التقدم (`localStorage` مخطط `v2`) وترحيل `v1 -> v2` وحساب الترقيات والمكافآت والإنجازات الثمانية | **نعم** | يُقرأ عند الإقلاع ويُحدّث عند نهاية المعركة أو شراء ترقية | يعمل؛ حقل `unlockedLevel` يُحدّث لكن الواجهة لا تقفل المراحل الأعلى به. |
| `src/ads/AdService.ts` | تجريد آمن للإعلانات (`none` افتراضياً، `mock`، وجسر `gamedistribution` عبر `window.gdsdk`) | **جزئي الربط** | مربوط بزر مضاعفة الجوهر (`showRewarded`) فقط | `showInterstitial()` منفذة ومختبرة برمجياً لكنها **لا تُستدعى في أي مكان داخل `main.ts`**. |
| `src/i18n/translations.ts` | قاموس نصوص ثنائي اللغة (عربي/إنجليزي) وتبديل اتجاه المستند `rtl`/`ltr` | **نعم** | يُغذّي جميع نصوص الواجهة والنوافذ | مكتمل (`100%` تطابق مفاتيح). |
| `src/ui/tokens.ts` | حقن متغيرات الألوان والخطوط والزوايا في جذر CSS (`:root`) | **نعم** | يُستدعى مرة واحدة عند بدء `bootstrap()` | مكتمل. |
| `src/ui/showcaseUrl.ts` | قراءة وتحديث معاملات الرابط (`?mode=`, `?focus=`, `?bot=`, `?skipIntro=`) | **جزئي (دوال يتيمة)** | يستخدم `main.ts` دوال المرحلة 3 (`parseStage3Query`, `buildStage3Search`) | الدوال الأربع الخاصة بمعرض المرحلة 2 (`parseShowcaseQuery`, `buildShowcaseSearch`, `cycleAnimSelection`, `cycleDamageSelection`) **غير مستخدمة وقت التشغيل**. |
| `src/main.ts` + `index.html` + `src/styles/main.css` | ربط شاشة التحميل، الشريط العلوي النحيف، شريط الأوامر السفلي، نافذة القيادة، نافذة النتيجة، واختصارات لوحة المفاتيح | **نعم** | الواجهة الأمامية الكاملة للعبة | مكتملة وفق تصميم المرحلة 4 النحيف. |

---

## 3. الخريطة المعمارية لتدفق النظام (من تشغيل اللعبة حتى نهاية المرحلة)

```text
[تشغيل المتصفح: index.html + src/main.ts]
       │
       ├── 1. تهيئة السمة واللغة والحفظ والصوت والإعلانات:
       │      ├── applyTokens() -> متغيرات CSS
       │      ├── SaveStore(localStorage) -> قراءة/ترحيل حفظ v2 + حساب UpgradeModifiers
       │      ├── SoundEngine(muted, volume) -> بانتظار أول تفاعل لفك قفل AudioContext
       │      ├── AdService(VITE_AD_PROVIDER) -> ضبط جسور الإيقاف/الكتم (onBeforeAd / onAfterAd)
       │      └── parseStage3Query(location.search) -> تحديد الطور والتركيز وحالة البوت
       │
       ├── 2. إنشاء المحرك ثلاثي الأبعاد Engine.create():
       │      ├── validateBalance(balanceConfig) -> التحقق الصارم من جدول التوازن
       │      ├── WebGLRenderer + EffectComposer (Render -> Bloom -> SMAA -> Output -> Vignette)
       │      ├── CameraRig -> بدء اللقطة السينمائية (5 ثوانٍ) أو القفز المباشر
       │      ├── Sky + Lighting + RoomEnvironment PMREM -> الإضاءة والظلال (2048px) والضباب
       │      ├── createMaterialLibrary() -> ProceduralTextureFactory يولّد 27 خريطة PBR (512×512)
       │      ├── بناء العالم الثابت وتجميد مصفوفاته (matrixAutoUpdate = false):
       │      │      ├── Terrain (التضاريس + الطريق + الرقعة الرملية)
       │      │      ├── Props (العشب + الأشجار + الصخور + الجبال + الأسوار + 26 دعامة + الذرات)
       │      │      ├── Fortress (القلعة + البوابة الأمامية + المشاعل + الرايات)
       │      │      ├── Portal (بوابة الصدع المظلم + 12 شظية دائرة)
       │      │      └── Towers (الأبراج الأربعة القابلة للتدمير)
       │      └── بناء طبقة المعركة الحية:
       │             ├── BattleSimulation(seed, initialUpgrades) + NavGrid (A* 48×16)
       │             ├── TacticalDarkBot(seed)
       │             └── BattleRenderer (22 وحشاً + 18 مدافعاً/زعيماً + 5 شبكات InstancedMesh)
       │
       ├── 3. حلقة اللعب المستمرة Engine.renderLoop(now):
       │      ├── مدخلات اللاعب (ضغطة واحدة في .action-dock / نقر مزدوج على الأرض / اختصارات 1-5, QWE)
       │      │      └── أو قرارات TacticalDarkBot كل 0.2 ثانية إذا كان botEnabled = true
       │      ├── BattleSimulation.step(dt) بخطوة ثابتة (0.05s):
       │      │      ├── تجدد المانا + إنقاص التبريد + إطلاق موجات الحامية والزعماء
       │      │      ├── تحديث الهالات + حركة A* للوحوش + الاشتباك والمقذوفات والتعاويذ
       │      │      └── فحص انهيار البوابة (فتح الممر) وانهيار القلعة (Victory / موجة Endless تالية) أو نفاد الوقت (Defeat)
       │      ├── رصد الأحداث في Engine -> إطلاق إشارات SoundEngine (summon, spell*, towerBreak, bossSpawn, victory/defeat)
       │      ├── BattleRenderer.sync(simulation, camera) -> تحديث المفاصل والمصفوفات وأشرطة الصحة بلا تخصيص ذاكرة
       │      ├── renderPipeline() -> رسم المشهد عبر EffectComposer
       │      └── onHudTick(snapshot) كل ~80ms -> تحديث .top-pill و#boss-pill ومؤشرات التبريد الدائرية (--cd)
       │
       └── 4. نهاية المرحلة onMatchEnd(snapshot):
              ├── SaveStore.recordMatch() -> منح جوهر الظلام (✦) + حفظ النجوم/أعلى موجة + فتح الإنجازات الجديدة
              └── إظهار نافذة #result-modal -> (مضاعفة الجوهر عبر AdService إن توفر / المرحلة التالية / إعادة / خريطة الحملة)
```
