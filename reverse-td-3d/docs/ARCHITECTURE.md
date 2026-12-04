# Architecture — Stage 2

## Boundaries

المرحلة 2 تبني **النماذج المفصلية والأبراج القابلة للتدمير وبوابة الصدع والقلعة ومعرض الحالات البصرية** فوق نواة المرحلة 1، مع احترام صارم لبوابات المراحل:

- **موجود في المرحلة 2:** 5 وحوش مفصلية، 6 فرسان مدافعين مفصليين، 4 أبراج دفاعية بـ 4 حالات تدمير، بوابة صدع مظلم مع دوامة GLSL وشظايا محومة، قلعة فجر محدثة ببوابة أمامية وحالات حصار، 26 عنصرًا تكتيكيًا عبر `InstancedMesh`، وشريط معاينة تفاعلي بـ 6 عناصر تحكم فقط.
- **مؤجل للمرحلة 3 و4:** خوارزمية `A*`، الحركة القتالية على المسار، حساب الضرر الفعلي، التعاويذ، المانا/المؤقت/النجوم، المستويات العشرة والزعماء، الصوت المحلي، نظام الحفظ والترقيات، وتجريد الإعلانات.

## Runtime graph

```text
main.ts
  ├─ locale / direction / tokens / quality / URL showcase state
  ├─ Engine.create()
  │   ├─ WebGLRenderer (WebGL2, ACES, PCF 2048)
  │   ├─ Scene + FogExp2 + local PMREM IBL
  │   ├─ CameraRig (5s cinematic ↔ 6 focus presets ↔ bounded damped orbit)
  │   ├─ MaterialLibrary (27 CanvasTextures, 9 PBR materials)
  │   ├─ Stage2Palette (shared derived PBR materials, 0 extra textures)
  │   ├─ Static world (frozen matrices):
  │   │   ├─ Terrain + road + riverbank
  │   │   └─ Instanced Dawnwood props + 26 tactical battlefield props + shader motes
  │   ├─ Dynamic Stage 2 showcase entities (zero frame allocations):
  │   │   ├─ Portal (obsidian monoliths + GLSL vortex + 12 instanced orbiting shards)
  │   │   ├─ Monsters (5 articulated rigs: imp, gargoyle, juggernaut, necromancer, behemoth)
  │   │   ├─ Paladins (6 articulated rigs across vanguard, templar, archmarshal)
  │   │   ├─ Towers (4 destructible towers × 4 damage tiers: intact/damaged/critical/destroyed)
  │   │   └─ Fortress (Dawn Citadel + Barbican portcullis + siege breach states)
  │   └─ EffectComposer (RenderPass → UnrealBloomPass → SMAAPass → OutputPass → Vignette)
  ├─ Interactive showcase controls (#focus-select, #anim-select, #damage-select, keys 1–6)
  └─ Explicit GPU disposal on pagehide
```

## Determinism and zero-allocation policy

- `SeededRng` (Mulberry32) يضبط مواضع العناصر والأنقاض والشظايا ببذرة ثابتة (`741932`).
- `src/entities/poseMath.ts` يحسب زوايا المفاصل الـ 18 لكل وحش وفارس عبر تعديل كائن `ArticulatedPose` مُخصّص مسبقًا (`scratchPose`) دون أي `new` داخل حلقة الإطار.
- كل جزء صلب في الطرف المفصلي أو بدن البرج يُدمج مسبقًا عند الإنشاء عبر `fuseParts` (`mergeGeometries`) مع تصريف الهندسيات المؤقتة فورًا.
- حالات التدمير الأربع (`intact`, `damaged`, `critical`, `destroyed`) تستخدم شبكات أنقاض واختراق مسبقة الإنشاء تُبدّل عبر `.visible` وتدرج اللون والميل دون إعادة بناء أي `BufferGeometry` وقت التشغيل.
- العالم الساكن (`Terrain`, `Road`, `Props`) يُجمّد مصفوفاته (`matrixAutoUpdate = false`)، بينما تبقى العقد الحركية فقط نشطة.

## Accessibility and HUD limits

- إجمالي عناصر التحكم التفاعلية المرئية في الواجهة = **6 عناصر** (أقل من الحد الأقصى الصارم البالغ 8 عناصر):
  1. `#quality` (`<select>`)
  2. `#language` (`<button>`)
  3. `#replay` (`<button>`)
  4. `#focus-select` (`<select>`)
  5. `#anim-select` (`<select>`)
  6. `#damage-select` (`<select>`)
- جميع الأزرار والقوائم الأصلية تحقق ارتفاع لمس لا يقل عن `44px` على سطح المكتب والهاتف، مع دعم كامل للعربية (`dir="rtl"`) والإنجليزية (`dir="ltr"`).
- اختصارات لوحة المفاتيح: `1`–`6` لتبديل منظور المعاينة، `F` لملء الشاشة، و`P` للإيقاف المؤقت.
