# Performance — Stage 1

## Budget status

| المؤشر                          | الهدف النهائي | قياس المرحلة 1                     | الحالة                                |
| ------------------------------- | ------------- | ---------------------------------- | ------------------------------------- |
| Draw calls                      | < 150         | 48 سطح مكتب / 38 جوال              | ضمن الحد في مشهد المرحلة              |
| Initial runtime payload         | < 15MB        | 778,354 bytes تقريبًا دون sourcemap | ضمن الحد                              |
| Full `dist` including sourcemap | < 15MB        | 4,079,117 bytes                    | ضمن الحد                              |
| Procedural maps                 | 27 × 512px    | 27 × 512px                         | مكتمل                                 |
| Shadow map                      | 2048          | 2048                               | مكتمل                                 |
| Cinematic                       | 3–5 ثوانٍ      | 5.069s سطح مكتب / 4.495s جوال      | ضمن النطاق، مع فرق frame quantization |
| 60 FPS هاتف متوسط/منخفض         | Stage 5       | 11 FPS في Chromium/SwiftShader     | ليس دليل جهاز؛ مؤجل للقياس الحقيقي    |
| 45 FPS مكتبي/متوسط              | Stage 5       | 9 FPS في Chromium/SwiftShader عالي | ليس دليل جهاز؛ مؤجل للقياس الحقيقي    |

**تنبيه:** أرقام FPS وframe time أعلاه من SwiftShader داخل Chromium في بيئة sandbox/CI، وليست من GPU حقيقي. لا نقدمها كدليل على تحقيق أهداف Stage 5. كما لا يجوز استخدام أهداف Stage 5 لرفض مشهد المرحلة 1، لكن يجب عدم إخفاء الفارق.

## Captured metrics

المصدر: `docs/reports/stage-1-metrics.json` و`stage-1-metrics-mobile.json`، وتولدهما اختبارات Playwright من `window.__RTD3D__`.

| القياس         | Desktop Chromium | Mobile Chromium |
| -------------- | ---------------- | --------------- |
| Quality        | high             | medium          |
| CSS viewport   | 1440×900         | 412×915         |
| WebGL          | WebGL2           | WebGL2          |
| Load to ready  | 11,136ms         | 8,214ms         |
| FPS            | 9                | 11              |
| Frame time     | 107.6ms          | 94.1ms          |
| Draw calls     | 48               | 38              |
| Triangles      | 120,638          | 64,042          |
| Textures       | 27               | 27              |
| Shadow map     | 2048             | 2048            |
| PNG evidence   | 622,884 bytes    | 325,096 bytes   |
| Console errors | 0                | 0               |

## Optimizations already applied

- Instancing for grass, trees, rocks, mountains, fences and cobbles.
- Merged citadel meshes by material; four draw calls for the large stone/wood/metal backdrop.
- Static matrix freezing after scene graph setup.
- Shadow map auto-update disabled after the initial render because the sun and environment are static.
- Quality presets cap pixel ratio, terrain tessellation and instance counts.
- Procedural maps generated in a single pixel pass per material, avoiding triple noise evaluation.
- No per-frame allocation in camera, prop animation, lava pulse, input or stats paths.
- Composer render targets are disposed explicitly on pagehide.

## Stage 5 plan for unmet real-device targets

1. Measure on a physical mid-range Android and a mid-range desktop with the production build.
2. Capture CPU/GPU profiles and separate fill-rate, shadow, postprocessing and JavaScript costs.
3. Reduce high/medium pixel ratio, bloom mips, shadow distance and instance density before touching gameplay readability.
4. Consider baked lighting or texture arrays if material/texture switches dominate.
5. Keep the numeric targets unchanged; if hardware still misses them, report the shortfall and the remediation plan rather than silently lowering the target.
