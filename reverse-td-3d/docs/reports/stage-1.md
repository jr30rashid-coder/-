# Stage 1 report — repository, engine, materials

**Project:** الهجوم المعاكس: سادة الظلام / Reverse Assault: Lords of Darkness
**Date:** 2026-12-04
**Version:** `1.0.0-stage1`
**Status:** Stage 1 complete and verified (ready for Stage 2 upon approval)

## Scope delivered

- Project structure inside `reverse-td-3d/` connected to root GitHub Actions CI (`.github/workflows/reverse-td-3d-ci.yml`), Vite 8, TypeScript 6 strict, Three.js r187, `base: './'`.
- Non-placeholder stylized low-poly Dawnwood scene: heightfield terrain, winding packed-earth & cobble road, riverbank, instanced forest/grass/rocks, snowy mountains, citadel backdrop, gate, sun banners, braziers and atmospheric motes.
- Lightweight `ProceduralTextureFactory` generating nine procedural PBR materials with 512px `CanvasTexture` maps (`albedo` + seamless Sobel tangent-space `normalMap` + `roughnessMap` = 27 maps) integrated into `MeshStandardMaterial` with full lifecycle tracking (`dispose()`) to prevent memory leaks, plus local PMREM IBL.
- PBR lighting: hemisphere + directional key, ACES Filmic, calibrated `FogExp2` (`0.0026`), bloom threshold tuned for HDR emissives (`1.65`), and 2048 PCF shadows.
- EffectComposer: RenderPass, UnrealBloomPass, SMAAPass, OutputPass and a vignette/color-grade pass.
- Five-second cinematic camera and bounded, damped OrbitControls, plus reduced-motion and quality presets.
- Arabic RTL/English LTR foundation, local Cairo woff2, design tokens, safe-area responsive layout, 44px controls, F/P shortcuts and explicit GPU disposal.
- Vitest/v8 (31 unit tests including `ProceduralTextureFactory` creation & memory-leak disposal verification), Playwright/Chromium SwiftShader E2E, ESLint, Prettier, asset-budget validator, and Codespaces configuration.

## Evidence

- Scene screenshot: [../screenshots/stage-1-scene.png](../screenshots/stage-1-scene.png)
- Mobile screenshot: [../screenshots/stage-1-mobile.png](../screenshots/stage-1-mobile.png)
- Desktop metrics: [stage-1-metrics.json](stage-1-metrics.json)
- Mobile metrics: [stage-1-metrics-mobile.json](stage-1-metrics-mobile.json)
- Cinematic timing: [desktop](stage-1-cinematic-desktop-chromium.json) / [mobile](stage-1-cinematic-mobile-chromium.json)
- Root CI workflow: `/.github/workflows/reverse-td-3d-ci.yml`

![Stage 1 scene](../screenshots/stage-1-scene.png)

## Verification summary

| Check                             | Result                                                   |
| --------------------------------- | -------------------------------------------------------- |
| TypeScript strict                 | pass                                                     |
| ESLint `--max-warnings 0`         | pass                                                     |
| Prettier check                    | pass                                                     |
| Asset validator                   | pass, 9 materials, 27 maps, no external runtime URLs     |
| Unit tests                        | 31 passed / 31 (incl. `ProceduralTextureFactory` & leak) |
| Statements / lines coverage       | 98.88% / 99.15%                                          |
| Branch / function coverage        | 85.62% / 100%                                            |
| Production build                  | pass                                                     |
| Playwright Chromium               | 4 passed / 4                                             |
| Console errors during E2E         | 0                                                        |
| Runtime payload without sourcemap | ~712 KB including local fonts                            |

## Measurements

| Metric                  | Desktop high | Mobile medium |
| ----------------------- | -----------: | ------------: |
| Viewport                |     1440×900 |       412×915 |
| Load to ready           |     10,469ms |       8,697ms |
| FPS, SwiftShader        |            9 |             9 |
| Frame time, SwiftShader |        109ms |       112.4ms |
| Draw calls              |           40 |            38 |
| Triangles               |      120,054 |        61,166 |
| Procedural textures     |           27 |            27 |
| Shadow map              |         2048 |          2048 |
| Cinematic wall clock    |       4.364s |        5.084s |

These FPS values are software-rendered SwiftShader sandbox measurements, not real-device GPU evidence. The Stage 5 device targets remain open and unchanged.

## Problems resolved

1. **Fog & framing calibration.** Reduced `FogExp2` density from `0.0115` (which obscured >93% of midground/citadel contrast) to `0.0026`, aligned gameplay camera framing down the valley corridor toward the Citadel on both desktop and portrait mobile, tuned `UnrealBloomPass` threshold to `1.65` so snow caps remain crisp while lava embers glow, and fixed road triangle winding order so the road renders cleanly without backface culling.
2. **Lightweight `ProceduralTextureFactory`.** Replaced per-pixel object allocations and bump-only height maps with precomputed periodic noise grids and seamless Sobel tangent-space normal maps (`normalMap`) + `roughnessMap` bound to `MeshStandardMaterial` (`drawCalls` reduced from 48 to 40 on desktop), with deterministic unit tests verifying creation and leak-free disposal.
3. **Root CI integration.** Added `.github/workflows/reverse-td-3d-ci.yml` at repository root targeting `reverse-td-3d/`.
4. **Three r187 shadow constant.** Uses `PCFShadowMap` with 2048 shadow map size because Three r187 removed the deprecated `PCFSoftShadowMap` alias.

## Deferred to later approved gates

- Stage 2: articulated monsters, destructible towers, Paladins, portal, gameplay castle and visual state gallery.
- Stage 3: movement, seeded A*, combat, spells, mana/time/stars, ten levels, endless mode, bosses and seeded-bot victories.
- Stage 4: complete UI, procedural spatial audio, versioned saves, 6×5 upgrades, achievements and fail-safe ad abstraction.
- Stage 5: real-device optimization, Lighthouse, deployment and approved enhancements.
