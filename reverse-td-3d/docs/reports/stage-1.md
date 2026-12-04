# Stage 1 report — repository, engine, materials

**Project:** الهجوم المعاكس: سادة الظلام / Reverse Assault: Lords of Darkness
**Date:** 2026-12-04
**Version:** `1.0.0-stage1`
**Status:** blocked by GitHub repository-creation permission; Stage 2 has not started

## Scope delivered

- Private-by-default project structure, Vite 8, TypeScript 6 strict, Three.js r187, `base: './'`.
- Non-placeholder stylized low-poly Dawnwood scene: heightfield terrain, stone road, riverbank, instanced forest/grass/rocks, snowy mountains, citadel backdrop, gate, banners, braziers and atmospheric motes.
- Nine procedural PBR materials with 512px albedo, height/bump and roughness maps (27 maps), MeshStandard/Physical materials and local PMREM IBL.
- PBR lighting: hemisphere + directional key, ACES Filmic, FogExp2 and 2048 PCF shadows.
- EffectComposer: RenderPass, UnrealBloomPass, SMAAPass, OutputPass and a vignette/color-grade pass.
- Five-second cinematic camera and bounded, damped OrbitControls, plus reduced-motion and quality presets.
- Arabic RTL/English LTR foundation, local Cairo woff2, design tokens, safe-area responsive layout, 44px controls, F/P shortcuts and explicit GPU disposal.
- Vitest/v8, Playwright/Chromium SwiftShader, ESLint, Prettier, asset-budget validator, CI/Codespaces/Pages-gated configuration and project documentation.

## Evidence

- Scene screenshot: [../screenshots/stage-1-scene.png](../screenshots/stage-1-scene.png)
- Mobile screenshot: [../screenshots/stage-1-mobile.png](../screenshots/stage-1-mobile.png)
- Desktop metrics: [stage-1-metrics.json](stage-1-metrics.json)
- Mobile metrics: [stage-1-metrics-mobile.json](stage-1-metrics-mobile.json)
- Cinematic timing: [desktop](stage-1-cinematic-desktop-chromium.json) / [mobile](stage-1-cinematic-mobile-chromium.json)
- CI run: blocked because the connected GitHub token cannot create the requested private repository
- Codespaces validation: blocked for the same reason

![Stage 1 scene](../screenshots/stage-1-scene.png)

## Local verification

| Check                             | Result                                               |
| --------------------------------- | ---------------------------------------------------- |
| TypeScript strict                 | pass                                                 |
| ESLint `--max-warnings 0`         | pass                                                 |
| Prettier check                    | pass                                                 |
| Asset validator                   | pass, 9 materials, 27 maps, no external runtime URLs |
| Unit tests                        | 25 passed / 25                                       |
| Statements / lines coverage       | 100% / 100%                                          |
| Branch / function coverage        | 96.87% / 100%                                        |
| Production build                  | pass                                                 |
| Playwright Chromium               | 4 passed / 4                                         |
| Console errors during E2E         | 0                                                    |
| Full dist                         | 4,079,117 bytes including sourcemap                  |
| Runtime payload without sourcemap | about 778 KB including local fonts                   |

## Measurements

| Metric                  | Desktop high | Mobile medium |
| ----------------------- | -----------: | ------------: |
| Viewport                |     1440×900 |       412×915 |
| Load to ready           |     11,136ms |       8,214ms |
| FPS, SwiftShader        |            9 |            11 |
| Frame time, SwiftShader |      107.6ms |        94.1ms |
| Draw calls              |           48 |            38 |
| Triangles               |      120,638 |        64,042 |
| Procedural textures     |           27 |            27 |
| Shadow map              |         2048 |          2048 |
| Cinematic wall clock    |       5.069s |        4.495s |

These FPS values are software-rendered sandbox measurements, not real-device evidence. The Stage 5 device targets remain open and unchanged.

## Problems and decisions

1. **Playwright CDN blocked in the sandbox.** The browser was installed from a temporary local package outside the repository and passed through `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`. No browser binary or path is committed; CI installs Chromium normally.
2. **Three r187 removed `PCFSoftShadowMap`.** Using it logs a runtime warning. The supported `PCFShadowMap` path is used with a 2048 map, retaining the intended soft PCF shadow goal without console warnings.
3. **Private Pages.** The Pages workflow is gated by `PAGES_ENABLED=false`. Publishing requires the user's explicit decision because private-repository Pages may require a paid plan or public visibility.
4. **Software FPS.** Low SwiftShader FPS is documented rather than presented as hardware performance. No target was changed.
5. **No Stage 2/3 expansion.** The citadel is a static visual backdrop, not a destructible gameplay tower, and no monsters, combat, waves, spells, save progression or ads were added.

## Deferred to later approved gates

- Stage 2: articulated monsters, destructible towers, Paladins, portal, gameplay castle and visual state gallery.
- Stage 3: movement, seeded A*, combat, spells, mana/time/stars, ten levels, endless mode, bosses and seeded-bot victories.
- Stage 4: complete UI, procedural spatial audio, versioned saves, 6×5 upgrades, achievements and fail-safe ad abstraction.
- Stage 5: real-device optimization, Lighthouse, deployment and approved enhancements.

## GitHub permission blocker

`gh repo create reverse-td-3d --private` failed with `GraphQL: Resource not accessible by integration (createRepository)`. The current token can push to the existing session repository but cannot create a new repository. Therefore a real CI run and Codespaces validation cannot be produced honestly.

**Required user action:** create an empty private repository named `reverse-td-3d` under `jr30rashid-coder` with no initial README/gitignore, then grant this Arena GitHub connection access to it, or reconnect GitHub with repository-creation permission. After that, the existing local project can be pushed to that repository and the required CI/Codespaces evidence can be run.

## Gate decision

Local implementation and browser evidence are complete, but the required remote repository, CI and Codespaces evidence are blocked by the permission above. Stage 1 is not presented as fully closed, and Stage 2 will not begin without the required repository access and the user's approval.
