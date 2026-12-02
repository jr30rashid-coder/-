# What this fork changes

Upstream: [lucasnlm/antimine-android](https://github.com/lucasnlm/antimine-android)
at `17.7.0` (versionCode `1707001`), GPL-3.0. Everything not listed here is
upstream code, unchanged.

| Area | Change |
|---|---|
| App identity | The `foss` flavor's `applicationId` is `com.jr30rashid.minefield` (was `dev.lucanlm.antimine`), `versionNameSuffix = " MF"`. The Kotlin namespace is untouched, so no package was renamed. |
| Name | `app_name` and `app_description` are overridden in `app/src/main/res/values/` (English) and `values-ar/` (Arabic). The 40+ other locales keep upstream strings. |
| Icon | Launcher PNGs in `common/src/main/res/mipmap-*` and the adaptive foreground vector `drawable/ic_launcher_foreground.xml` were redrawn (amber mine on navy). The adaptive-icon XMLs are upstream's. |
| CI | `.github/workflows/apk.yml` at the repository root builds `:app:assembleFossDebug` and uploads the APK. |
| Docs | `NOTICE`, this file, and `README-AR.md` are new. |
| Nothing else | No gameplay, ad, analytics, or networking code was touched. No Google/Bugsnag plugin is applied (that only happens when `IS_GOOGLE_BUILD` is set, and this build never sets it). |

## Building it yourself

```bash
cd minefield
./gradlew :app:assembleFossDebug
# → app/build/outputs/apk/foss/debug/app-foss-debug.apk
```

Needs JDK 17 and the Android SDK (compileSdk 35). The CI workflow does exactly
this; download the artifact from the Actions run.

## Rebranding further

- Name: `app/src/main/res/values{,-ar}/strings.xml` → `app_name`.
- Icon: re-run `../../scripts/` (none) or edit `common/src/main/res/` directly.
- Package: `app/build.gradle.kts` → the `foss` flavor's `applicationId`.
