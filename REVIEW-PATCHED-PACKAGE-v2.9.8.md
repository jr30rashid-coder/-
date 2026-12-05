# مراجعة حزمة `OurFreeModel-source-v2.9.8-patched (2).zip`

**تاريخ المراجعة:** 2026‑12‑05 · **المرجع للمقارنة:** فرع `arena/4fc98505-repo` عند `c3cc831` (v2.9.9)
**مصدر الحزمة:** Google Drive — `OurFreeModel-source-v2.9.8-patched (2).zip` · 197,141 بايت · 59 ملفاً

---

## 1. ما تحتويه الحزمة

ملفات **مسطّحة** (لا شجرة `app/src/...`) — 59 ملفاً: 27 ملف Kotlin، 3 ملفات موارد XML، 6 أيقونات، 5 أصول JSON/TXT، `build.gradle.kts` + نسخة مكرّرة `build.gradle (1).kts`، `proguard-rules.pro`، `ci-emulator-test.sh`، وأربعة مستندات: `REVIEW.md`، `SECRETS_FOUND.md`، `README_SOURCE.md`، `changes.diff` (21.9KB = تعديلات Claude نفسها).

**لا يوجد** أي ملف توقيع (`*.p12/*.jks`)، ولا `local.properties`، ولا مجلد `build/`.

---

## 2. التحقق من الادعاءات (مقارنة فعلية بالملفات، لا بالوصف)

| ما ادّعاه المستند/REVIEW | الحقيقة بعد الفحص | الحكم |
|---|---|---|
| `OfmKeepAliveService.kt` + `keepAliveMode` + `KeepAlivePolicyTest` | موجودة فعلاً وبجودة معقولة، والخدمة مُعلنة في Manifest مع `foregroundServiceType="dataSync"` والأذونات الأربعة | ✅ صحيح |
| اختبارات `SecurityGuardsExtraTest` + `KeepAlivePolicyTest` | موجودة (7 اختبارات) | ✅ صحيح |
| تهدئة البوابة (مهلة قراءة 10ث + حظر بعد المحاولات) | منفّذة: `HEADER_READ_TIMEOUT_MS = 10_000` ثم 160ث بعد اكتمال الطلب، وحظر 60ث بعد 10 فشلات لكل IP، ورفض `Transfer-Encoding` بـ 501 | ✅ صحيح |
| `GET /v1/ofm/trace` | منفّذ: آخر 200 طلب (طريقة/مسار/زمن/LAN) بعد المصادقة فقط، بلا أجسام ولا مفاتيح | ✅ صحيح |
| «النطاق `local` في network_security_config» | السطر المضاف هو `<domain includeSubdomains="true">local</domain>` — يسمح بـ HTTP للنطاق الحرفي `*.local` فقط، و**لا يغطي `192.168.x.x`** (NSC لا يدعم CIDR) | ⚠️ صحيح تقنياً، بلا أثر وظيفي |
| «فرض `networkOrigins`» | منفّذ فعلياً في 3 مواضع: `SecurityGuards.isExtensionEndpointAllowed` + استدعاؤه في `OfmTransportEngine` قبل إرسال أي مفتاح + تصفية `baseUrl` الافتراضي + تثبيت الحقول الحسّاسة للملحقات المدمجة عند وجود سجل بعيد (`loadExtensions(remoteJson)`، ويُستدعى فعلاً من `OfmViewModel:506`) | ✅ صحيح — وهذا أقوى بند في الحزمة |
| «targetSdk 35» | `build.gradle.kts` في الحزمة: `targetSdk = 35` | ✅ صحيح |
| «أزلت كلمة المرور الاحتياطية» | ✅ صحيح: `build.gradle.kts` يعتمد `System.getenv` فقط | ✅ صحيح (و`SECRETS_FOUND.md` يخالف ذلك خطأً) |
| «لم تُبنَ ولم تُختبر» | ✅ اعتراف صحيح ومهم | ✅ صحيح |

---

## 3. ما يستحق الدمج فعلاً (4 أجزاء)

1. **خدمة الإبقاء في الخلفية** — `OfmKeepAliveService` + `KeepAlivePolicy` + اختبارها + إعداد `keepAliveMode` + `observeKeepAlive()` في `OfmViewModel` (بدء/إيقاف تلقائي مع تأجيل إيقاف 3 ثوانٍ) + الواجهة في تبويب البوابة (3 أوضاع + طلب إذن الإشعارات) + أذونات/`service` في Manifest.
2. **تحصين البوابة** — مهلة قراءة رأس قصيرة (ضد slow-loris)، رفض chunked بـ501، حظر 60ث بعد 10 فشلات مصادقة لكل IP، ونقطة `trace` محمية بالمصادقة ومحدودة بـ200 عنصر.
3. **فرض أصول الإضافات** — `isUrlCoveredByOrigins` + `isExtensionEndpointAllowed` + رفض معرّفات غير آمنة من السجل البعيد + تثبيت (origins/baseUrl/secretKeys/wire) للملحقات المدمجة كي لا يغيّرها سجل بعيد.
4. **اختبارات الوحدة** — `SecurityGuardsExtraTest` (7 اختبارات) قابلة للدمج كما هي.

## 4. ما لا يُدمج لأنه يُرجع GoBack (مقارنة بـ v2.9.9)

| الملف في الحزمة | ما سيحدث لو أخذناه |
|---|---|
| `OfmTransportEngine.kt` | يعيد `followRedirects(true)` بلا حارس ⇒ **يعيد ثغرة تسريب `x-api-key`** التي أصلحناها، ويحذف `@Volatile` |
| `OfmLocalStore.kt` | يحذف الحجر الصحي للملفات التالفة و`fsync` و`.bak` وتتبّع فشل فك التشفير |
| `ExtensionEngine.kt` | يحذف تثبيت `BUNDLED_NATIVE_SHA256` |
| `build.gradle.kts` | `versionCode 20908`، `isMinifyEnabled = false`، `isShrinkResources = false`، و`defaultKeystore` يشير إلى ملف حذفناه |
| `proguard-rules.pro` | 4 أسطر فقط ⇒ تعطيل قواعد keep الحالية (تعطّل R8 أو كسر وقت التشغيل) |
| `OfmWireAndCatalogTest.kt` | نسخة أقدم تنقص 42 سطراً (اختبارا البصمة وحدود tar) |
| `strings.xml` | يغيّر اسم التطبيق الظاهر إلى `OFM — نماذجنا المجانية` (يوافق ذوقك أو لا — قرارك) |
| `ci-emulator-test.sh` | يشير إلى `v2.9.8.apk` |
| `LocalGatewayServer` (سطر الإصدار) | يعيد `"version": "2.9.8-mobile"` الثابت بدل `BuildConfig.VERSION_NAME` |

## 5. ملاحظات تقنية دقيقة على الحزمة (حتى في الأجزاء الجيدة)

- **`recordAuthFailure`** يعدّل مصفوفة `LongArray` مشتركة داخل `compute` بينما `isThrottled` يقرأها بلا تزامن (سباق غير مؤثر عملياً)، و`if (authFailures.size > 1024) authFailures.clear()` يمسح **كل** الحظر إذا تجاوز عدد العناوين 1024 — يمكن استغلاله لتحييد الحظر (نظرياً).
- **التحقق من الحظر يسبق التحقق من المفتاح** ⇒ من يشترك في IP واحد (NAT/LAN) مع مهاجم يُحجب معه خطأً.
- **WakeLock لمدة 3 ساعات** لا يُعاد تجديده؛ بعدها يبقى الحماية بالخدمة فقط بلا إبقاء CPU. واستخدام `dataSync` مع 3 ساعات يقظة قد يُسأل عنه في Google Play.
- **بدء الخدمة من الخلفية** قد يفشل على Android 12+ (`ForegroundServiceStartNotAllowedException`) و`start()` يبتلع الاستثناء بصمت ⇒ قد لا تعمل الحماية بدون أي إشعار (مقبول لأن البدء يحدث والتطبيق ظاهر عملياً).
- `Notification.Action.Builder(null, …)` و`onTimeout(startId, fgsType)` (API 35) يبدوان صحيحين مع `compileSdk 35`، لكن الحزمة **لم تُبنَ** فعلياً؛ لا أملك JDK محلياً ولن أدّعي أنها تُصرّف حتى يثبت CI ذلك.

## 6. ملاحظة أمنية على الحزمة نفسها

- لا يوجد ملف مفتاح ولا كلمة مرور فعّالة: `build.gradle.kts` معدّل ليعتمد متغيّرات البيئة.
- لكن `changes.diff` يحتوي السطر المحذوف بالكامل بكلمة المرور القديمة (`ofmandroid123`) كنص تاريخي، و`SECRETS_FOUND.md` يذكر المواضع. **الكلمة القديمة لم تعد ذات قيمة** لأننا دوّرنا المفتاح، لكن المفتاح القديم نفسه ما زال في تاريخ Git العام ⇒ التثبيت النظيف إلزامي لأي نسخة جديدة.

## 7. الحكم

| التصنيف | النسبة التقديرية |
|---|---|
| يُدمج كما هو أو بتعديل طفيف | ~35% (الخدمة، تحصين البوابة، فرض الأصول، الاختبارات) |
| مكرّر لعمل أفضل موجود عندنا | ~40% (تدوير المفتاح، تنقية، حظر التحويلات، حدود tar، الإصدار) |
| يجب إسقاطه | ~25% (ملفات البناء، proguard، strings، سكربت CI، نسخة الاختبار الأقدم) |

**الخلاصة:** الحزمة ليست بديلاً عن v2.9.9 بل **إضافة** عليها؛ دمج الأجزاء الأربعة الجيدة يرفع أمان الإضافات وأمان البوابة ويُغلق فجوة «موت الرد عند إطفاء الشاشة» — وهي أعلى بند استقرار متبقٍ عملياً. وأي دمج يجب أن يُثبت بالبناء والاختبارات في CI قبل اعتماده.

---

## 8. حالة الدمج (تحديث v2.9.10)

اعتُمد الدمج الفعلي في `v2.9.10` (الوسم `ofm-mobile-v2.9.10`)، بثلاث دفعات كل واحدة مبنية ومُختبرة في CI على حدة:

| الدفعة | الالتزام | ما دخل | نتيجة CI |
|---|---|---|---|
| 1 | `b32d519` | خدمة الإبقاء + `keepAliveMode` + الواجهة + Manifest + `KeepAlivePolicyTest` | ✅ |
| 2 | `c20d187` | مهلة الرأس 10ث، رفض chunked، `GatewayAuthThrottle` + 429، `GET /v1/ofm/trace`، `GatewayAuthThrottleTest` | ✅ |
| 3 | `23534ff` → إصلاح `1d47d47` | فرض أصول الإضافات + تثبيت الملحقات المدمجة + رفض المعرّفات غير الآمنة، `SecurityGuardsOriginsTest` | ✅ (أول تشغيل كشف أن مطابقة الأصول تتجاهل المنفذ، فأُصلحت) |

**لم يُدمج** (كما هو مبيَّن في القسم 4): ملفات البناء و`proguard`، نسخ `ExtensionEngine`/`OfmLocalStore`/`OfmTransportEngine` الكاملة، `strings.xml`، سكربت CI، ونسخة اختبارات الوحدات الأقدم. الإصدار `2.9.10` (20910) بدل `2.9.8` (20908).
