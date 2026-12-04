# Changelog

كل التغييرات الجوهرية موثقة هنا. يتبع المشروع Conventional Commits وبوابات مراحل متتابعة.

## [1.0.0-stage1] - 2026-12-04

### Added

- تنفيذ `ProceduralTextureFactory` خفيف الوزن وعالي الجودة لتوليد خرائط `Albedo` و`Normal` (Tangent-Space Sobel) و`Roughness` عبر `CanvasTexture` ودمجها في `MeshStandardMaterial` مع تتبع كامل لدورة الحياة ومنع تسرب الذاكرة، مدعوماً باختبارات وحدة شاملة (`tests/unit/proceduralTextureFactory.test.ts`).
- ربط سير عمل GitHub Actions بجذر المستودع (`.github/workflows/reverse-td-3d-ci.yml`) لتشغيل بوابة الجودة آلياً عند كل دفع أو طلب دمج.
- مشروع Vite + TypeScript strict + Three.js r187 مع `base: './'` وهيكل مرحلة أولى.
- مشهد غابة فجر منخفض متعدد الأوجه: تضاريس، طريق، غابة instanced، جبال وثلوج، رمل، قلعة خلفية، رايات ومشاعل.
- 27 خريطة CanvasTexture محلية 512px لتسع خامات PBR، مع MeshStandard/Physical materials.
- IBL محلي، FogExp2، ACES Filmic، ظلال PCF 2048، وEffectComposer يضم RenderPass وUnrealBloomPass وSMAAPass وOutputPass وvignette.
- كاميرا سينمائية 5 ثوانٍ وOrbitControls محدود مع damping ودعم reduced-motion.
- واجهة عربية/إنجليزية RTL/LTR أساسية، خط Cairo محلي، tokens، جودة وتكبير واستكشاف.
- RNG حتمي، اختبارات Vitest/v8 بتغطية أعلى من 80% واختبارات Playwright/Chromium.
- CI مع cache وtype-check وlint وformat وفحص أصول وتغطية وبناء وChromium وE2E ورفع التقارير وdist.
- Codespaces devcontainer على المنفذين 5173 و4173، ووثائق Assets/Credits/Architecture/Performance.

### Changed

- ضبط كثافة الضباب (`FogExp2` من `0.0115` إلى `0.0026`) وزاوية الكاميرا وعتبة `UnrealBloom` وإصلاح اتجاه أوجه هندسة الطريق الحجري ليظهر المشهد والقلعة والطريق بوضوح سينمائي كامل على سطح المكتب والهاتف.
- استخدام `PCFShadowMap` بدل الاسم `PCFSoftShadowMap` الذي أزيل في Three r187؛ بقي هدف 2048 والفلترة الناعمة دون تحذيرات runtime.
- توليد خرائط المادة الثلاث عبر جداول ضجيج مسبقة الحساب في `ProceduralTextureFactory` دون تخصيص كائنات لكل بكسل.

### Deferred

- الوحوش والمجسمات المتمفصلة والأبراج القابلة للتدمير والقتال والمراحل واللعب إلى المرحلة 2 و3 بعد الموافقة.
- واجهة HUD الكاملة والصوت والحفظ والترقيات والإنجازات والإعلانات إلى المرحلة 4.
- النشر العام وLighthouse وضبط الأجهزة الحقيقية إلى المرحلة 5 بعد حسم خطة/ظهور المستودع.
