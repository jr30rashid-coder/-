# Testing and evidence — Stage 3

## Commands

```bash
npm ci
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
npm run validate:assets
npx playwright install --with-deps chromium
npm run test:e2e
```

## Unit test coverage (Vitest + v8)

تشمل اختبارات الوحدة (`51` اختبارًا عبر `14` ملفًا):

- `tests/unit/balance.test.ts` — التحقق البرمجي من سلامة `balanceConfig`، كشف القيم الفاسدة، وحساب النجوم (`1..3`).
- `tests/unit/astar.test.ts` — التحقق من إيجاد مسارات `A*` ثمانية الاتجاهات، الالتفاف حول العوائق المتاريس والأبراج، واحتجاز البوابة قبل اختراقها ثم فتح المسار بعد تحطيمها.
- `tests/unit/campaignBot.test.ts` — **إثبات آلي حتمي بأن القائد الآلي (`TacticalDarkBot`) يفوز بجميع المستويات العشرة (`1..10`) بثلاث نجوم** بما فيها مواجهات الزعماء الثلاثة (`inquisitorSolaris`, `archmageAethel`, `highKingAurelius`)، مع إثبات التطابق الحتمي التام وتصاعد موجات الطور اللانهائي (`Wave 8`, `score: 158,232`).
- `tests/unit/stage3BattleRenderer.test.ts` — التحقق من مزامنة الهياكل المجمّعة وشبكات `InstancedMesh` الخمس وأشرطة الصحة والزعماء والتخلص النظيف من موارد GPU (`dispose`).
- بالإضافة إلى جميع حزم المراحل 1 و2 (`poseMath`, `stage2Entities`, `camera`, `showcaseUrl`, `proceduralTextureFactory`, `proceduralPixels`, `heightfield`, `i18n`, `rng`, `sceneConfig`).

إجمالي التغطية المحققة: **`96.92%` جمل · `88.74%` فروع · `99.39%` دوال · `97.99%` أسطر** (تتجاوز عتبة الـ `80%` الإلزامية بفارق واسع).

## End-to-End Playwright evidence

- `docs/screenshots/stage-3-scene.png` — اشتباك حي في غابة الفجر على سطح المكتب (`1440×900`).
- `docs/screenshots/stage-3-boss-aurelius.png` — مواجهة الزعيم الملك الأعلى أوريليوس في المستوى العاشر (`1440×900`).
- `docs/screenshots/stage-3-endless.png` — اجتياح بوابة قلعة الفجر في الطور اللانهائي (`1440×900`).
- `docs/screenshots/stage-3-mobile.png` — اشتباك حي بواجهة عربية RTL متجاوبة على الجوال (`412×915`).
- `docs/reports/stage-3-metrics.json` & `stage-3-metrics-mobile.json`
- `docs/reports/stage-3-cinematic-desktop-chromium.json` & `stage-3-cinematic-mobile-chromium.json`

## Known limits

- قياسات FPS في SwiftShader داخل CI/الحاوية برمجية بحتة ولا تمثل أداء GPU حقيقي على الهاتف أو الحاسوب.
