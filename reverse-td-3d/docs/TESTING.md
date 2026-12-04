# Testing and evidence — Stage 2

## Commands

```bash
npm ci
npm run typecheck
npm run lint
npm run format:check
npm run validate:assets
npm test
npm run build
npx playwright install --with-deps chromium
npm run test:e2e
```

## Unit test coverage (Vitest + v8)

تشمل اختبارات الوحدة (`38` اختبارًا عبر `9` ملفات):

- `tests/unit/poseMath.test.ts` — التحقق من حركات جميع الوحوش الخمسة والفرسان الثلاثة عبر الحالات الأربع (`idle`, `march`, `attack`, `hit`)، وتناوب الحالات، ومقاييس التدمير المتدرجة، وعدم تخصيص الذاكرة.
- `tests/unit/stage2Entities.test.ts` — التحقق من بناء الهياكل المفصلية، انتقالات حالات التدمير الأربع للأبراج والقلعة، شظايا البوابة، والتخلص الكامل من الذاكرة (`dispose`).
- `tests/unit/camera.test.ts` — الجولة السينمائية والانتقال السلس والفوري لمناظير المعرض الستة.
- `tests/unit/proceduralTextureFactory.test.ts`, `proceduralPixels.test.ts`, `heightfield.test.ts`, `i18n.test.ts`, `rng.test.ts`, `sceneConfig.test.ts`.

إجمالي التغطية المحققة: **`99.18%` جمل · `88.53%` فروع · `100%` دوال · `99.38%` أسطر** (تتجاوز عتبة الـ `80%` الإلزامية).

## End-to-End Playwright evidence

- `docs/screenshots/stage-2-scene.png` — الميدان الكامل لسطح المكتب (`1440×900`).
- `docs/screenshots/stage-2-mobile.png` — الميدان الكامل للجوال (`412×915`).
- `docs/screenshots/stage-2-monsters.png` — لقطة قريبة للوحوش المفصلية الخمسة وبوابة الصدع أثناء وضعية `attack`.
- `docs/screenshots/stage-2-towers-destroyed.png` — لقطة قريبة للأبراج الأربعة والقلعة في حالة `destroyed`.
- `docs/reports/stage-2-metrics.json` & `stage-2-metrics-mobile.json`
- `docs/reports/stage-2-cinematic-desktop-chromium.json` & `stage-2-cinematic-mobile-chromium.json`

## Known limits

- قياسات FPS في SwiftShader داخل CI/الحاوية برمجية بحتة ولا تمثل أداء GPU حقيقي على الهاتف أو الحاسوب.
