# الهجوم المعاكس: سادة الظلام

**Reverse Assault: Lords of Darkness** — مشروع Reverse Tower Defense ثلاثي الأبعاد يعمل في المتصفح. اللاعب يقود الوحوش لاختراق دفاعات البشر وتدمير القلعة قبل نفاد الوقت، بدلاً من بناء الأبراج.

> **الحالة:** المرحلة 1 فقط قيد المراجعة. لا توجد بعد وحوش أو أبراج قابلة للتدمير أو قتال أو مراحل لعب؛ هذه deliberate foundation gate وليست نسخة لعب.

## المرحلة 1: النواة والمشهد

- Three.js `0.187.0` مع TypeScript strict وVite و`base: './'`.
- مشهد عربي بعنوان «الطريق إلى آخر معقل» بتضاريس إجرائية حتمية، طريق حجري، غابة، جبال وثلوج، ضفة رملية، قلعة بعيدة، رايات ومشاعل.
- إضاءة PBR: Hemisphere + Directional، Environment IBL محلي، ACES Filmic، ضباب FogExp2، وPCF shadow map بدقة 2048.
- خط معالجة: RenderPass ← UnrealBloomPass ← SMAAPass ← OutputPass ← Vignette/Color grade.
- `ProceduralTextureFactory`: ‏27 خريطة `CanvasTexture` محلية 512px (`albedo` + `normal` مماسية + `roughness`) لتسع خامات مدمجة في `MeshStandardMaterial` مع تتبع وتحرير كامل للذاكرة.
- OrbitControls بتخميد وحدود، جولة سينمائية 5 ثوانٍ، دعم reduced-motion، جودة auto/low/medium/high، RTL/EN وخط Cairo محلي.
- لا أي أصول شبكية أو مفاتيح أو تحليلات أو إعلانات في هذه المرحلة.

## التشغيل

يتطلب Node.js `22.22.3` وnpm.

```bash
npm ci
npm run dev
```

- التطوير: `http://localhost:5173`
- المعاينة الإنتاجية: `npm run build && npm run preview` ثم `http://localhost:4173`
- Codespaces: الحاوية تعرض المنفذين 5173 و4173 تلقائيًا.

### أوامر التحقق

```bash
npm run typecheck
npm run lint
npm run format:check
npm run validate:assets
npm test
npm run build
npm run test:e2e
```

Playwright يستخدم Chromium وSwiftShader. يمكن تحديد ملف Chromium محليًا عبر `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` والمنفذ عبر `E2E_PORT`؛ CI يستخدم إعداد Playwright الافتراضي.

## هيكل المشروع

```text
src/
  camera/        كاميرا سينمائية وOrbitControls المحدود
  config/        إعدادات المشهد والجودة والثوابت
  engine/        دورة الحياة، renderer، القياس والتخلص من GPU
  i18n/          عربي/إنجليزي واتجاه RTL/LTR
  materials/     توليد بكسلات PBR وبناء Three materials
  rendering/     composer وbloom وSMAA وOutput وvignette
  styles/        Cairo والواجهة المتجاوبة وحركة مخفضة
  ui/            design tokens
  utils/         RNG حتمي
  world/         التضاريس والبيئة والقلعة والدعائم
tests/unit/      Vitest/v8
tests/e2e/       Playwright/Chromium
docs/            المعمارية والأداء والتقارير والصور
public/assets/   خط Cairo المحلي وبياناته فقط
```

## الأداء والقيود

قياسات SwiftShader داخل Chromium ليست دليل أداء لهاتف أو حاسوب حقيقي. لا ندّعي 60 FPS بناءً عليها. القياسات المحلية وقياسات CI محفوظة في `docs/reports`. أهداف المرحلة 5 (60 FPS هاتف متوسط/منخفض، 45 FPS مكتبي/متوسط، أقل من 150 draw call و15MB تحميل أولي) ستُقاس على أجهزة حقيقية أو تُوثق خطة معالجتها.

Three r187 أزال `PCFSoftShadowMap` ولم يعد يقبلها دون تحذير؛ يستخدم المشروع `PCFShadowMap`، وهو مسار PCF المدعوم في الإصدار الحديث، مع خريطة 2048. هذا يحافظ على цель الظلال الناعمة دون إبقاء API محذوف.

## الترخيص

المشروع خاص وجميع الحقوق محفوظة. راجع [LICENSE](LICENSE). الاعتماديات والخطوط لها تراخيصها المذكورة في [CREDITS.md](CREDITS.md) و[ASSETS.md](ASSETS.md).

## سياسة المراحل

لا تبدأ مرحلة قبل إغلاق سابقتها والحصول على موافقة صريحة. راجع [docs/STAGE_GATES.md](docs/STAGE_GATES.md) و[تقرير المرحلة 1](docs/reports/stage-1.md).
