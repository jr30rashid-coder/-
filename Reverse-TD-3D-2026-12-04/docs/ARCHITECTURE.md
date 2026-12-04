# Architecture — Stage 1

## Boundaries

المرحلة 1 تبني **foundation** فقط. لا توجد أنظمة Stage 2/3/4 في الشيفرة: لا وحدات قتال، لا أبراج قابلة للتدمير، لا موجات، لا تعاويذ، لا حفظ تقدم، لا إعلانات ولا صوت. القلعة والبيئة هنا backdrop للعرض البصري، وستُعاد هندستها/تُربط بحالة اللعب في المراحل المعتمدة.

## Runtime graph

```text
main.ts
  ├─ locale/direction/tokens/quality selection
  ├─ Engine.create()
  │   ├─ WebGLRenderer (WebGL2, ACES, PCF 2048)
  │   ├─ Scene + FogExp2 + local PMREM IBL
  │   ├─ CameraRig (cinematic ↔ bounded damped orbit)
  │   ├─ MaterialLibrary (27 CanvasTextures, 9 materials)
  │   ├─ Terrain + road + riverbank
  │   ├─ Instanced props + shader motes
  │   ├─ Citadel backdrop + banners + braziers
  │   └─ EffectComposer
  ├─ start/stop/pause/replay/fullscreen
  └─ explicit GPU disposal on pagehide
```

## Determinism and allocation policy

- `SeededRng` (Mulberry32) و`hashSeed` يوفران بذورًا قابلة لإعادة الإنتاج. بذرة المشهد `741932`.
- توليد noise وheightfield وmaterial pixels دوال حتمية؛ لا يعتمد شكل المشهد على `Math.random`.
- لا تخصيصات في حلقة الإطار للمسارات الساخنة: متجهات الكاميرا المؤقتة وuniforms وrenderer info تُستخدم مجددًا.
- التوليد الأولي للخامات والنسيج مسموح له بتخصيص Canvas/ImageData. بعد التهيئة لا تُنشأ خامات جديدة.
- الأشجار والصخور والعشب والجبال والأسوار وأحجار الطريق تستخدم `InstancedMesh`.
- العالم الساكن يُجمّد بعد `updateMatrixWorld`؛ خريطة الظلال تُبنى ثم تتوقف عن التحديث لأن الشمس والعالم ساكنان.

## Rendering

- `renderer.outputColorSpace = SRGBColorSpace`.
- الألوان albedo تُعلم sRGB؛ height/roughness تبقى linear.
- `RenderPass → UnrealBloomPass → SMAAPass (medium/high) → OutputPass → VignetteGrade`.
- OutputPass يقوم بـtone mapping وcolor-space conversion. Vignette يعمل بعده على الصورة النهائية.
- Three r187 أزال `PCFSoftShadowMap` ويحولها تحذيريًا إلى `PCFShadowMap`. نستخدم البديل الحديث مباشرةً مع 2048 لتجنب تحذير console؛ يظل shadow sampling بنمط PCF المدعوم.
- `RoomEnvironment` يولّد PMREM محليًا للإضاءة غير المباشرة؛ لا HDR خارجي.

## Resize, lifecycle and failure handling

- `ResizeObserver` plus window resize; drawing buffer and composer are updated together.
- Pixel ratio is capped by quality (low 1, medium 1.5, high 2).
- `pagehide` disposes geometries, materials, textures, render targets, controls and renderer.
- WebGL context loss is surfaced in the Arabic error UI and snapshot. Restore reloads cleanly.
- Any startup exception shows the error state instead of a blank screen.
- External URLs are rejected by `scripts/validate-assets.mjs`.

## Accessibility and input

- Base controls are native `<button>`/`<select>` with at least 44px targets.
- Arabic is default with `lang=ar dir=rtl`; English toggles `lang=en dir=ltr`.
- Focus-visible, safe areas, `prefers-reduced-motion`, `prefers-contrast`, and mobile layouts are covered.
- Keyboard: `F` fullscreen and `P` pause in Stage 1. Gameplay shortcuts arrive with their systems in later gates.
- No more than eight interactive HUD elements; Stage 1 has three controls.

## Testing strategy

- Unit tests cover RNG, terrain, material pixels, quality selection, locale persistence and camera timing.
- Coverage thresholds are 80% globally and configured over logic modules, not Three rendering shells.
- Playwright checks real WebGL2, zero console errors/warnings, same-origin requests, local Cairo, 27 maps, 2048 shadows, RTL/LTR, 44px controls, non-blank scene PNGs, cinematic handoff and pause.
- Evidence JSON is written by the tests, not hand-typed.

## Deferred decisions

- No Web Worker in Stage 1. A* worker is only justified after profiling Stage 3 pathfinding.
- No audio, ads or analytics. `AD_PROVIDER` defaults to `none` and no ad SDK is bundled.
- No public Pages deployment from the private repository without an explicit user decision.
