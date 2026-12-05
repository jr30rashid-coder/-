# Stage 4 Gate Report — Minimalist Action HUD, Audio, Persistence, Upgrades & Fail-Safe Ads (`4.0.0-stage4`)

## 1. Executive Summary

Stage 4 (`4.0.0-stage4`) overhauls the combat interface into a **Minimalist Mobile & Desktop Action Game HUD** while delivering the full Stage 4 meta-progression, local procedural Web Audio synthesis, versioned persistence with schema migration, achievements, and fail-safe ad abstraction:

1. **Zero `<select>` Dropdowns & ~90%+ Open 3D Viewport**:
   - Removed all `<select>` dropdowns and opaque dashboard cards from combat.
   - **Top Slim Floating Pill (`34px` mobile / `36px` desktop, `<= 38px`)** with glassmorphism (`backdrop-filter: blur(14px)`) displaying **only** Citadel HP bar + `%`, Mana counter, and Timer, accompanied by a floating `44×44px` menu trigger disc (`#menu-btn`) and an on-demand `#boss-pill` that appears strictly during boss waves.
   - **Bottom Floating One-Tap Action Command Dock (`.action-dock`)**: 8 icon cards (`5` monsters + `3` spells) with mana cost pills, live radial `conic-gradient` cooldown sweeps (`--cd`), countdown badges, and mana-ready border glows. One tap immediately summons or casts without secondary confirmation steps; double-tapping/double-clicking the 3D ground raycasts targeted spells.
2. **Independent Campaign Map, Upgrades, Achievements & Settings (`#command-modal` & `#result-modal`)**:
   - Level selection (`1–10` with `★★★` ratings + `Endless` wave/score banner) lives inside a dedicated pause/command modal rather than cluttering the combat screen.
   - **4 Permanent Upgrade Tracks (`mana`, `vitality`, `power`, `sorcery`, up to Tier 5)** purchased with **Dark Essence (`✦`)** and wired directly into `BattleSimulation` (`UpgradeModifiers`).
   - **8 Tracked Achievements** with progress badges and automatic unlock evaluation.
   - Bilingual **Arabic (`RTL`) / English (`LTR`)** segmented switch, Audio mute toggle, Auto-Commander toggle, and Quality selector.
3. **Portrait & Landscape Responsive Adaptation**:
   - `CameraRig.resize()` dynamically widens vertical FOV (up to `68°`) and scales framing distance in portrait (`aspect < 1`) so narrow mobile viewports (`412×915`) keep towers, siege lanes, and the Citadel gate inside frame, while `Engine.resize()` re-renders cleanly even when paused during device rotation (`915×412`).
4. **100% Offline Procedural Audio, Versioned Saves & Fail-Safe Ads**:
   - `SoundEngine.ts`: Zero-asset `Web Audio API` synthesizer generating 9 stereo-panned game cues (`summon`, `spellMeteor`, `spellHaste`, `spellNova`, `towerBreak`, `bossSpawn`, `victory`, `defeat`, `uiTap`) with automatic `visibilitychange` and ad-break suspension.
   - `SaveStore.ts`: Schema `version: 2`, `v1 -> v2` migration (`migrateSaveData`), and corruption-safe `localStorage` fallback.
   - `AdService.ts`: Fail-safe provider (`"none"` default, `"mock"`, `"gamedistribution"` host SDK bridge) with zero external URLs and guaranteed `onBeforeAd`/`onAfterAd` pause/mute cleanup.

## 2. Automated Verification & Metrics

| Gate Check                                              | Target                                                    | Measured Result                                                                                    |
| ------------------------------------------------------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| TypeScript (`npm run typecheck`)                        | `0` errors (`strict`, `exactOptionalPropertyTypes`)       | **Pass (`0` errors)**                                                                              |
| ESLint (`npm run lint`)                                 | `0` errors, `0` warnings                                  | **Pass (`0` problems)**                                                                            |
| Unit Tests (`npm test`)                                 | `>= 80%` Stmts / Branch / Funcs / Lines                   | **Pass (`17` files, `57` tests: `96.06%` Stmts, `87.83%` Branch, `95.94%` Funcs, `97.47%` Lines)** |
| Asset & Bundle Gate (`npm run validate:assets`)         | `0` external URLs, `27` procedural maps, `dist <= 15 MiB` | **Pass (`distBytes: 4,718,568`, `27` maps @ `512×512`, `failures: []`)**                           |
| Combat `<select>` Dropdowns                             | `0`                                                       | **`0`**                                                                                            |
| Top Slim Pill Height                                    | `<= 38px`                                                 | **`34px` (Mobile) / `36px` (Desktop)**                                                             |
| Touch Target Minimum                                    | `>= 44×44px`, `0` overlaps                                | **Pass (`45×50px` mobile dock, `56×62px` desktop dock, `44×44px` menu trigger)**                   |
| Draw Calls                                              | `< 150`                                                   | **`94` (Desktop) / `144` (Mobile)**                                                                |
| Playwright E2E (`desktop-chromium` + `mobile-chromium`) | Pass with `0` console/page errors                         | **Pass (`2/2` green, `consoleErrors: []`)**                                                        |

## 3. Visual Evidence

- `docs/screenshots/stage-4-mobile-portrait-hud.png` (`412×915` logical / `1082×2402` DPR, Arabic RTL combat HUD)
- `docs/screenshots/stage-4-mobile-landscape-hud.png` (`915×412` logical, English LTR Boss Level 10 combat HUD)
- `docs/screenshots/stage-4-desktop-hud.png` (`1440×900`, Arabic RTL desktop combat HUD)
- `docs/screenshots/stage-4-campaign-modal.png` (`412×915`, independent Campaign Map modal)
- `docs/screenshots/stage-4-upgrades-modal.png` (`1440×900`, Permanent Upgrades modal after purchasing Power Tier 1)

> **Honesty Note on Headless CI Rendering:** Automated E2E metrics (`stage-4-metrics*.json`) are captured under software WebGL2 (`ANGLE / SwiftShader`) on a 2-vCPU CI container; software `frameMs` is not representative of hardware-accelerated mobile/desktop GPUs. Draw-call budgets (`94–144 < 150`), zero hot-loop allocations, and `InstancedMesh` pooling enforce real-device GPU efficiency.
