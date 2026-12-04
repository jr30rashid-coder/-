# Architecture — Stage 3

## Boundaries

المرحلة 3 تبني **محرك اللعب الحتمي الكامل (الحركة، خوارزمية `A*`، القتال، التعاويذ، المانا/المؤقت/النجوم، المستويات العشرة، الطور اللانهائي، والزعماء)** فوق عالم ونماذج المرحلة 2، مع احترام صارم لبوابات المراحل:

- **موجود في المرحلة 3:** جدول توازن مركزي موحّد (`src/config/balance.ts`) مع تحقق برمجي (`validateBalance`)، شبكة مسارات `A*` ثمانية الاتجاهات بدون تخصيص ذاكرة (`src/gameplay/astar.ts`)، محرك محاكاة بخطوة زمنية ثابتة `0.05s` (`src/gameplay/simulation.ts`)، قائد آلي حتمي يجتاز المستويات العشرة كافة (`src/gameplay/bot.ts`)، طبقة رسم قتالية مجمّعة بدون تخصيص في الإطار (`src/gameplay/BattleRenderer.ts`)، وواجهة تكتيكية من 8 عناصر تحكم فقط (`<= 8`).
- **مؤجل للمرحلة 4 و5:** شاشات القوائم الكاملة ونهاية المرحلة التفصيلية، الصوت التوليدي/المحلي، الحفظ والترقيات الدائمة والإنجازات، تجريد الإعلانات الآمن، والقياس النهائي على العتاد الحقيقي.

## Runtime graph

```text
main.ts
  ├─ locale / direction / tokens / quality / URL Stage 3 state (?mode=&focus=&bot=)
  ├─ Engine.create()
  │   ├─ validateBalance(balanceConfig)
  │   ├─ WebGLRenderer (WebGL2, ACES, PCF 2048)
  │   ├─ Scene + FogExp2 + local PMREM IBL
  │   ├─ CameraRig (5s cinematic ↔ 6 focus presets ↔ bounded damped orbit)
  │   ├─ MaterialLibrary (27 CanvasTextures, 9 PBR materials)
  │   ├─ Stage2Palette (shared derived PBR materials, 0 extra textures)
  │   ├─ Static world (frozen matrices):
  │   │   ├─ Terrain + road + riverbank
  │   │   └─ Instanced Dawnwood props + 26 tactical battlefield props + shader motes
  │   ├─ Deterministic Gameplay Core (fixed dt = 0.05s, zero frame allocations):
  │   │   ├─ NavGrid (48×16 8-way A* with dynamic tower/barricade/gate sync)
  │   │   ├─ BattleSimulation (5 monsters, 3 spells, 4 towers, 3 paladin ranks, 3 bosses, 10 levels + endless)
  │   │   └─ TacticalDarkBot (seeded AI commander using only public summonMonster / castSpell APIs)
  │   ├─ BattleRenderer (pooled 22 monster rigs + 14 defender/boss rigs + 5 InstancedMeshes):
  │   │   ├─ ContactShadows (36-slot instanced ground shadows)
  │   │   ├─ Destructible Barricades, Projectiles, Spell Shockwaves, Billboarded HP Bars
  │   │   └─ TowersBundle.syncCombat() + FortressBundle.update(..., gateBreached) + PortalBundle
  │   └─ EffectComposer (RenderPass → UnrealBloomPass → SMAAPass → OutputPass → Vignette)
  ├─ 8 interactive controls + 3D ground raycast spell targeting (dblclick) + keyboard shortcuts
  └─ Explicit GPU disposal on pagehide
```

## Determinism and zero-allocation policy

- `src/config/balance.ts` هو المصدر الوحيد لجميع أرقام اللعب (المانا، التبريد، الصحة، الدروع، السرعات، التعاويذ، الأبراج، الموجات، المستويات `1..10`، والطور اللانهائي)، مع فحص `validateBalance` عند الإقلاع وفي الاختبارات.
- `NavGrid` (`src/gameplay/astar.ts`) يستخدم مصفوفات مكتوبة مسبقة التخصيص (`Float32Array`, `Int32Array`, `Uint16Array`, `Uint8Array`) وكومة ثنائية (`Binary Heap`) مع تبسيط نقاط المسار (`Line-of-Sight Simplification`) دون أي `new` أثناء البحث.
- `BattleSimulation` (`src/gameplay/simulation.ts`) يعمل بخطوة زمنية ثابتة `0.05s` وبذرة `SeededRng` ثابتة (`741932`) مع تجميع مسبق لجميع فتحات الوحوش (`22`)، المدافعين والزعماء (`14`)، المقذوفات (`36`)، وتأثيرات التعاويذ (`10`).
- `BattleRenderer` (`src/gameplay/BattleRenderer.ts`) يزامن الهياكل المفصلية المجمّعة وخمس شبكات `InstancedMesh` (الظلال، المتاريس القابلة للتدمير، المقذوفات، حلقات التعاويذ، وأشرطة الصحة المواجهة للكاميرا) عبر متغيرات خدش (`scratch matrices/vectors/colors`) ثابتة دون أي تخصيص ذاكرة في الإطار.

## Accessibility and HUD limits

- إجمالي عناصر التحكم التفاعلية المرئية في الواجهة = **8 عناصر بالضبط** (ضمن الحد الأقصى الصارم `<= 8`):
  1. `#quality` (`<select>`)
  2. `#bot-toggle` (`<button>`)
  3. `#language` (`<button>`)
  4. `#mode-select` (`<select>`)
  5. `#unit-select` (`<select>`)
  6. `#summon-btn` (`<button>`)
  7. `#spell-select` (`<select>`)
  8. `#cast-btn` (`<button>`)
- جميع الأزرار والقوائم تحقق أبعاد لمس لا تقل عن `44×44 px` دون أي تداخل هندسي على سطح المكتب (`1440×900`) والجوال (`412×915`)، مع دعم كامل للعربية (`dir="rtl"`) والإنجليزية (`dir="ltr"`).
- اختصارات لوحة المفاتيح والماوس: `1`–`5` لاستدعاء الوحوش، `Q`/`W`/`E` أو النقر المزدوج على الميدان لإلقاء التعاويذ، `[` و`]` للمناظير، `Space` لإعادة الكاميرا السينمائية، `B` للقائد الآلي، `N` للمستوى التالي، `R` لإعادة المعركة، `F` لملء الشاشة، و`P` للإيقاف المؤقت.
