# Stage gates

لا تبدأ أي مرحلة قبل إغلاق سابقتها والحصول على موافقة صريحة من المستخدم.

| المرحلة | النطاق                                                                        | بوابة الخروج                                                            |
| ------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| 1       | repository, engine, materials                                                 | مشهد غير بدائي، 27 خريطة، كاميرا، CI أخضر، صور، Codespaces، تقرير       |
| 2       | articulated monsters, destructible towers, paladins, portal, castle, props    | معرض حالات بصرية، نماذج وحركات، لا توسع في اللعب                        |
| 3       | movement, A*, combat, spells, mana/time/stars, ten levels, endless, bosses    | كل القيم في `config/balance.ts`, validation, seeded bot wins all levels |
| 4       | Arabic/English UI, local audio, saves, upgrades, achievements, ad abstraction | WCAG AA, local fonts/audio, fail-safe ads, persistence migrations       |
| 5       | optimization, deployment, approved enhancements                               | real-device budgets, Pages decision, Lighthouse, release                |

## Every gate

- CI green with link, zero console errors, current screenshots, docs updated.
- No incomplete markers, disabled tests or hidden failures.
- Unit coverage at least 80% for logic and Playwright evidence.
- Stage report contains accomplishments, deferrals, measurements, CI link and problems.
- Private repository by default; no public deployment without approval.

## Deployment policy

GitHub Pages for a private repository may require a paid plan or a public repository. `PAGES_ENABLED` must remain `false` until the user explicitly approves the visibility/plan decision. The workflow is present but does not publish by default.

## Release policy

Use Conventional Commits, stage branches/PRs where available, protected `main` where the plan permits, and `vN.0` tags/Releases only after the corresponding stage is approved. Stage 1 artifacts use `1.0.0-stage1` and are not a public game release.
