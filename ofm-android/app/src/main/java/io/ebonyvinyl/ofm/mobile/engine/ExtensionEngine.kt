package io.ebonyvinyl.ofm.mobile.engine

import io.ebonyvinyl.ofm.mobile.model.AggregateModelSeed
import io.ebonyvinyl.ofm.mobile.model.ChannelLane
import io.ebonyvinyl.ofm.mobile.model.ChatConversation
import io.ebonyvinyl.ofm.mobile.model.ChatMessage
import io.ebonyvinyl.ofm.mobile.model.ModelEntry
import io.ebonyvinyl.ofm.mobile.model.OfmExtensionConfigField
import io.ebonyvinyl.ofm.mobile.model.OfmExtensionEntry
import io.ebonyvinyl.ofm.mobile.model.ProbeStatus
import io.ebonyvinyl.ofm.mobile.security.SecurityGuards
import okhttp3.FormBody
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder
import java.security.MessageDigest

/**
 * Native Android port of the OFM Extension Platform (`src/extensions.js`, `src/plugins.js`,
 * `vendor/ofm-native` from `ebony-vinyl-dsh-our-free-model-2.9.3.tgz`, and `Ebony-Vinyl/ofm-extensions`).
 *
 * Includes:
 * 1. The 5 built-in OFM Core Descriptors (`builtinDescriptors()`).
 * 2. All 22 Native API v3 packages bundled inside `ebony-vinyl-dsh-our-free-model-2.9.3.tgz`
 *    (`copilot`, `v0`, `gumloop`, `grok`, `tools-search1api`, `gemini-web v1.1.0`, `zen-free`,
 *    `agnes`, `atomcode`, `autoclaw`, `zcode`, `qoder`, `trae`, `raccoon`, `kiro`, `joycode`,
 *    `kimi-work`, `zed`, `agy-cli`, `middleware-aelios`, `middleware-nowledge-mem`, `middleware-respire-memory`).
 * 3. All 17 official marketplace packages from `extensions_registry.json` (plus live GitHub sync).
 * 4. `.tgz` archive manifest parser (`manifestJsonToExtensionEntry`) for on-device tarball import.
 */
object ExtensionEngine {

    const val COPILOT_CLIENT_ID = "Iv1.b507a08c87ecfe98"

    /**
     * SHA-256 of the bundled `assets/ofm_native_v293_bundle.json` shipped inside this APK.
     * The asset is verified on every load: a mismatch fails closed (no third-party packages are
     * installed from a tampered asset).
     */
    const val BUNDLED_NATIVE_SHA256 =
        "570b7a789ae8dfc2879643c46cff5827a5840739bac6487cb9329d441104f50e"

    /** Set to `true` when the bundled native catalog failed its SHA-256 integrity check. */
    @Volatile
    var bundledNativeIntegrityFailed: Boolean = false
        private set

    val REGISTRY_URLS = listOf(
        "https://raw.githubusercontent.com/Ebony-Vinyl/ofm-extensions/main/registry.json",
        "https://cdn.jsdelivr.net/gh/Ebony-Vinyl/ofm-extensions@main/registry.json"
    )

    private val DEFAULT_PREINSTALLED_IDS = setOf(
        "kilo-free",
        "zen-free",
        "web-search",
        "output-cleaner",
        "context-compression",
        "history-recall",
        "middleware-respire-memory"
    )

    private data class LocalizedMeta(val arTitle: String, val arDesc: String)

    private val ARABIC_META: Map<String, LocalizedMeta> = mapOf(
        // Marketplace 17
        "web-search" to LocalizedMeta(
            "البحث المباشر في الويب (Web Search)",
            "يبحث فورياً في مصادر الويب (ويكيبيديا العربية والإنجليزية و DuckDuckGo) عند تفعيل زر 🌐 بحث ويب أو كتابة [search] أو [بحث]."
        ),
        "system-prompt" to LocalizedMeta(
            "توجيه النظام الشامل (System Prompt)",
            "يضيف تعليمات نظام موحّدة تلقائياً في بداية كل محادثة عبر جميع البروتوكولات (Chat / Responses / Anthropic Messages)."
        ),
        "model-filter" to LocalizedMeta(
            "فلتر إخفاء النماذج (Model Filter)",
            "يخفي النماذج التي يحتوي اسمها أو معرّفها على الكلمات المحددة بفاصلة لتصفية القائمة حسب رغبتك."
        ),
        "output-cleaner" to LocalizedMeta(
            "منظّف المخرجات وسجلات الطرفية (Output Cleaner)",
            "يزيل رموز ANSI وأشرطة التقدم المتكررة من المخرجات البرمجية والسجلات لتقليل استهلاك الرموز."
        ),
        "param-override" to LocalizedMeta(
            "تقييد معاملات التوليد (Param Override)",
            "يفرض سقفاً أقصى لـ max_tokens ويمكنه حذف معامل temperature من الطلبات الصادرة."
        ),
        "context-compression" to LocalizedMeta(
            "ضغط السياق الذكي RTK (Context Compression)",
            "يضغط الفروقات البرمجية الطويلة (git diff) والأسطر المتكررة تلقائياً مع حماية آخر الرسائل."
        ),
        "context-folding" to LocalizedMeta(
            "طيّ السياق الطويل (Context Folding)",
            "يختصر الأدوار القديمة في المحادثات الطويلة جداً مع الحفاظ الكامل على بداية المحادثة وآخر الأدوار الحديثة."
        ),
        "history-recall" to LocalizedMeta(
            "استدعاء ذاكرة المحادثات (History Recall)",
            "يسترجع المقتطفات ذات الصلة من محادثاتك السابقة المحفوظة محلياً على الهاتف عند الحاجة."
        ),
        "kilo-free" to LocalizedMeta(
            "قناة Kilo المجانية بدون مفتاح (Kilo Free)",
            "ملحق القناة المجانية لبوابة Kilo العامة (مفعّل ومدمج افتراضياً بدون الحاجة لأي حساب أو مفتاح)."
        ),
        "openai-compatible" to LocalizedMeta(
            "قناة خادم متوافق مع OpenAI",
            "يربط التطبيق بأي خادم متوافق مع /chat/completions مثل Ollama أو LM Studio أو vLLM أو OpenAI."
        ),
        "anthropic-compatible" to LocalizedMeta(
            "قناة خادم متوافق مع Anthropic Claude",
            "يربط التطبيق بأي خادم يدعم بروتوكول /v1/messages الخاص بـ Claude مع بث SSE الأصلي."
        ),
        "amd-cloud" to LocalizedMeta(
            "قناة AMD Radeon Cloud",
            "يتصل بسحابة AMD Radeon للمطورين باستخدام مفتاح API الخاص بك ويكتشف النماذج المتاحة."
        ),
        "deepai-code" to LocalizedMeta(
            "قناة DeepAI Code",
            "يتصل بخدمة DeepAI Code عبر مفتاح API وبصمة الجهاز الخاصة بك."
        ),
        "ai-studio" to LocalizedMeta(
            "جسر Google AI Studio المجتمعي",
            "يتصل بجسر OFM المجتمعي لاستخدام حساب Google AI Studio الخاص بك."
        ),
        "deepseek-web" to LocalizedMeta(
            "جسر DeepSeek Web المجتمعي",
            "يتصل بجسر OFM المجتمعي لاستخدام جلسة DeepSeek Web عبر الشبكة المحلية."
        ),
        "gemini-web" to LocalizedMeta(
            "قناة Gemini Web المستقلة v1.1 (من حزمة 2.9.3)",
            "بروتوكول Gemini Web المحدّث في v2.9.3: يدعم كوكيز الجلسة (PSID/PSIDTS) أو الجسر المحلي."
        ),
        "muse-web" to LocalizedMeta(
            "جسر Muse Web المجتمعي",
            "يتصل بجسر OFM المجتمعي لاستخدام نماذج Muse Web عبر الشبكة المحلية."
        ),

        // 22 Native v2.9.3 Bundle Packages (`ebony-vinyl-dsh-our-free-model-2.9.3.tgz`)
        "zen-free" to LocalizedMeta(
            "قناة OpenCode Zen المجانية الأصلية (حزمة 2.9.3)",
            "ملحق OpenCode Zen Free الأصيل من حزمة v2.9.3 للاستدلال المجاني بدون حساب مع اكتشاف ديناميكي للنماذج."
        ),
        "copilot" to LocalizedMeta(
            "ملحق GitHub Copilot الرسمي (Device OAuth — حزمة 2.9.3)",
            "تسجيل دخول مباشر لحساب GitHub Copilot عبر رمز الجهاز (Device Code) من الهاتف، مع تبديل الرموز المؤقتة وتشغيل نماذج Copilot."
        ),
        "v0" to LocalizedMeta(
            "قناة Vercel v0 الأصلية (حزمة 2.9.3)",
            "يشغّل نماذج Vercel v0 (v0-mini / v0-pro / v0-max / v0-max-fast) عبر مفتاح منصة v0 وبروتوكول v0-private-chat/1."
        ),
        "gumloop" to LocalizedMeta(
            "قناة Gumloop متعددة النماذج (حزمة 2.9.3)",
            "يتصل ببوابة Gumloop عبر مفتاح API ومعرّف المستخدم لتشغيل نماذج GLM-5.3 و Kimi-K3 و DeepSeek-V4.1 و Gemma-4."
        ),
        "grok" to LocalizedMeta(
            "قناة xAI Grok الأصلية (حزمة 2.9.3)",
            "يتصل بنماذج Grok (grok-3 / grok-3-mini / grok-4) عبر رمز الوصول أو مفتاح واجهة xAI."
        ),
        "tools-search1api" to LocalizedMeta(
            "أداة البحث الفائق Search1API (حزمة 2.9.3)",
            "ملحق بحث متقدم للويب والأخبار والأبحاث (Google / Bing / ArXiv / GitHub) يندمج تلقائياً مع زر البحث المباشر."
        ),
        "agnes" to LocalizedMeta(
            "قناة Agnes AI (حزمة 2.9.3)",
            "يتصل ببوابة apihub.agnes-ai.com لتشغيل نماذج حساب Agnes واكتشاف الكتالوج."
        ),
        "atomcode" to LocalizedMeta(
            "قناة AtomCode / AtomGit CodingPlan (حزمة 2.9.3)",
            "يتصل ببوابة llm-api.atomgit.com لنماذج خطة البرمجة AtomCode."
        ),
        "autoclaw" to LocalizedMeta(
            "قناة AutoClaw الدولية والصينية (حزمة 2.9.3)",
            "يتصل ببوابة autoglm-api.autoglm.ai لنماذج AutoClaw و Z.ai برمز الحساب."
        ),
        "zcode" to LocalizedMeta(
            "قناة ZCode Start & Coding Plan (حزمة 2.9.3)",
            "يتصل ببوابة api.z.ai عبر بروتوكول Anthropic Messages لنماذج ZCode البرمجية."
        ),
        "qoder" to LocalizedMeta(
            "قناة Qoder & QwenWork (حزمة 2.9.3)",
            "ملحق حسابات Qoder و Qoder CN و QwenWork من حزمة OFM 2.9.3 الأصلية."
        ),
        "trae" to LocalizedMeta(
            "قناة Trae CN & Global (حزمة 2.9.3)",
            "ملحق حسابات منصة Trae العالمية والصينية من حزمة OFM 2.9.3 الأصلية."
        ),
        "raccoon" to LocalizedMeta(
            "قناة Raccoon البرمجية (حزمة 2.9.3)",
            "ملحق حساب SenseTime Raccoon من حزمة OFM 2.9.3 الأصلية."
        ),
        "kiro" to LocalizedMeta(
            "قناة Kiro الإقليمية (حزمة 2.9.3)",
            "ملحق اشتراكات ومفاتيح Kiro من حزمة OFM 2.9.3 الأصلية."
        ),
        "joycode" to LocalizedMeta(
            "قناة JD JoyCode (حزمة 2.9.3)",
            "ملحق حسابات بوابة JD JoyCode من حزمة OFM 2.9.3 الأصلية."
        ),
        "kimi-work" to LocalizedMeta(
            "قناة Kimi Work (حزمة 2.9.3)",
            "ملحق عضوية Kimi Work من حزمة OFM 2.9.3 الأصلية."
        ),
        "zed" to LocalizedMeta(
            "قناة Zed Cloud AI (حزمة 2.9.3)",
            "ملحق سحابة محرر Zed للنماذج الأربعة من حزمة OFM 2.9.3 الأصلية."
        ),
        "agy-cli" to LocalizedMeta(
            "قناة Antigravity AGY (حزمة 2.9.3)",
            "ملحق نماذج اشتراك Antigravity من حزمة OFM 2.9.3 الأصلية."
        ),
        "middleware-aelios" to LocalizedMeta(
            "ذاكرة Aelios الذكية طويلة المدى (حزمة 2.9.3)",
            "ملحق تحسين من حزمة 2.9.3 لتسجيل خلاصة الإجابات واستدعاء السياق الشخصي عبر المحادثات."
        ),
        "middleware-nowledge-mem" to LocalizedMeta(
            "ذاكرة Nowledge Mem السحابية/المحلية (حزمة 2.9.3)",
            "ملحق التقاط واستدعاء الذاكرة مع دعم المزامنة الاختيارية مع mem.nowledge.co أو التخزين المحلي."
        ),
        "middleware-respire-memory" to LocalizedMeta(
            "أرشيف ذاكرة Respire التلقائي (حزمة 2.9.3)",
            "ملحق أرشفة واسترجاع الحقائق المهمة محلياً على الهاتف عبر الجلسات (مفعّل افتراضياً من حزمة 2.9.3)."
        )
    )

    val GUMLOOP_MODEL_ROUTES: Map<String, String> = mapOf(
        "glm-5.3" to "accounts/fireworks/models/glm-5p3",
        "glm-5.3-flash" to "z-ai/glm-5.3-flash",
        "kimi-k3" to "accounts/fireworks/routers/kimi-k3-us",
        "deepseek-v4.1-flash" to "accounts/fireworks/models/deepseek-v4p1-flash",
        "gemma-4-26b-a4b-it" to "google/gemma-4-26b-a4b-it",
        "muse-spark-1.3" to "meta/muse-spark-1.3",
        "muse-wonder-1.0" to "meta/muse-wonder-1.0",
        "minimax-m3.1-flash" to "minimax/minimax-m3.1-flash"
    )

    private val ANSI_CSI_RE = Regex("\\u001B\\[[0-?]*[ -/]*[@-~]")
    private val ANSI_OSC_RE = Regex("\\u001B\\][\\s\\S]*?(?:\\u0007|\\u001B\\\\)")
    private val PROGRESS_LINE_RE = Regex("^\\s*(?:(?:\\d+%|[=.#-]{3,})(?:\\s|$)|(?:Downloading|Progress)\\b)", RegexOption.IGNORE_CASE)
    private val SEARCH_PREFIX_RE = Regex("^\\s*\\[(?:search|بحث)]\\s*", RegexOption.IGNORE_CASE)

    data class CopilotDeviceCodeSession(
        val deviceCode: String,
        val userCode: String,
        val verificationUri: String,
        val intervalSeconds: Int,
        val expiresInSeconds: Int
    )

    fun builtInCoreExtensions(): List<OfmExtensionEntry> = listOf(
        OfmExtensionEntry(
            id = "core-free-lanes",
            name = "Keyless Free Lanes & OpenCode v2.9.3 Wire",
            arabicTitle = "المسارات المجانية وبصمة OpenCode (إصدار 2.9.3)",
            arabicDescription = "ملحق أساسي مدمج يضم مسارَي Kilo و OpenCode المجانيين مع الـ 13 أداة رسمية وبروتوكولات Chat و Responses و Messages.",
            version = "2.9.3",
            kind = "builtin",
            description = "Built-in Kilo Free & OpenCode v2.2.3 keyless lanes synced with OFM v2.9.3.",
            author = "OFM Core",
            builtIn = true,
            installed = true,
            enabled = true,
            sourceOrigin = "builtin"
        ),
        OfmExtensionEntry(
            id = "core-multimodal-attachments",
            name = "Multimodal Vision & File Attachments",
            arabicTitle = "ملحق إرفاق الصور والملفات (Vision & Files)",
            arabicDescription = "يمكّن إرفاق الصور لنماذج الرؤية (VL) وإرفاق الملفات النصية والبرمجية مباشرة داخل المحادثة مع توجيه ذكي لنماذج الرؤية.",
            version = "2.9.8",
            kind = "builtin",
            description = "Attach camera/gallery photos for VL models and code/text documents directly inside chat.",
            author = "OFM Core",
            builtIn = true,
            installed = true,
            enabled = true,
            sourceOrigin = "builtin"
        ),
        OfmExtensionEntry(
            id = "core-aggregate-providers",
            name = "Aggregate 77-Provider Catalog",
            arabicTitle = "سجل المزودين المجمّع (77 مزوداً)",
            arabicDescription = "دليل مدمج يضم 77 مزود ذكاء اصطناعي (OpenRouter، Groq، Gemini، DeepSeek، Ollama...) مع اكتشاف النماذج التلقائي.",
            version = "2.9.3",
            kind = "builtin",
            description = "Built-in registry of 77 OpenAI & Anthropic providers with live /models discovery.",
            author = "OFM Core",
            builtIn = true,
            installed = true,
            enabled = true,
            sourceOrigin = "builtin"
        ),
        OfmExtensionEntry(
            id = "core-stream-recovery",
            name = "Stream Checkpoint Recovery & Smart Combos",
            arabicTitle = "استرداد البث وسلاسل التبديل الذكية",
            arabicDescription = "يستكمل الإجابة تلقائياً إذا انقطع البث بعد التفكير ويحوّل الطلبات تلقائياً عند أخطاء 429.",
            version = "2.9.3",
            kind = "builtin",
            description = "Automatic thinking-checkpoint recovery and cross-lane combo failover.",
            author = "OFM Core",
            builtIn = true,
            installed = true,
            enabled = true,
            sourceOrigin = "builtin"
        ),
        OfmExtensionEntry(
            id = "core-local-gateway",
            name = "Local OpenAI & Anthropic Gateway + LAN Relay",
            arabicTitle = "خادم البوابة المحلية وموجّه Wi-Fi LAN",
            arabicDescription = "يشغّل بوابة API محلية على الهاتف متوافقة مع تطبيقات Termux و Claude Code و Cursor و VS Code.",
            version = "2.9.8",
            kind = "builtin",
            description = "On-device 127.0.0.1 & LAN HTTP/SSE server speaking OpenAI Chat and Anthropic Messages.",
            author = "OFM Core",
            builtIn = true,
            installed = true,
            enabled = true,
            sourceOrigin = "builtin"
        )
    )

    /**
     * Parses `ofm_native_v293_bundle.json` extracted directly from
     * `ebony-vinyl-dsh-our-free-model-2.9.3.tgz` (`vendor/ofm-native`).
     */
    fun parseNativeV293BundleJson(jsonText: String): List<OfmExtensionEntry> {
        val root = runCatching { JSONObject(jsonText) }.getOrNull() ?: return emptyList()
        // Integrity gate: only the exact bundle compiled into this release is trusted.
        val actualSha = sha256Hex(jsonText.toByteArray(Charsets.UTF_8))
        if (!actualSha.equals(BUNDLED_NATIVE_SHA256, ignoreCase = true)) {
            bundledNativeIntegrityFailed = true
            android.util.Log.e("OFM", "Bundled native catalog failed SHA-256 verification (got $actualSha)")
            return emptyList()
        }
        bundledNativeIntegrityFailed = false
        val packages = root.optJSONArray("packages") ?: return emptyList()
        val out = ArrayList<OfmExtensionEntry>(packages.length())
        for (i in 0 until packages.length()) {
            val pkg = packages.optJSONObject(i) ?: continue
            val id = pkg.optString("id", "").trim()
            if (id.isEmpty()) continue
            val digest = pkg.optString("digest", "").trim()
            val preinstalled = id in DEFAULT_PREINSTALLED_IDS
            out.add(
                manifestJsonToExtensionEntry(
                    manifest = pkg,
                    digest = digest,
                    sourceOrigin = "v293-native",
                    defaultInstalled = preinstalled,
                    defaultEnabled = preinstalled
                )
            )
        }
        return out
    }

    /**
     * Converts any OFM manifest (`ofm-plugin.json` Schema v1/v3 or `ofm_native_v293_bundle.json` entry)
     * into an `OfmExtensionEntry` with authentic wire defaults and model seeds.
     */
    fun manifestJsonToExtensionEntry(
        manifest: JSONObject,
        digest: String,
        sourceOrigin: String,
        defaultInstalled: Boolean = false,
        defaultEnabled: Boolean = false
    ): OfmExtensionEntry {
        val id = manifest.optString("id", "").trim()
        val name = manifest.optString("name", manifest.optString("displayName", id)).trim()
        val version = manifest.optString("version", "0.1.0").trim()
        val rawKind = manifest.optString("kind", manifest.optString("type", "provider")).trim()
        val kind = when (rawKind) {
            "provider", "channel" -> "channel"
            "tool", "enhancement", "middleware" -> "enhancement"
            else -> "enhancement"
        }
        val desc = manifest.optString("description", "").trim()
        val author = manifest.optString("author", "OFM Extensions maintainers").trim()
        val schemaVersion = manifest.optInt("schemaVersion", 3)

        val configFields = ArrayList<OfmExtensionConfigField>()
        val configArr = manifest.optJSONArray("config") ?: JSONArray()
        for (j in 0 until configArr.length()) {
            val c = configArr.optJSONObject(j) ?: continue
            val key = c.optString("key", "").trim()
            if (key.isEmpty()) continue
            val defVal = if (c.has("default") && !c.isNull("default")) c.opt("default").toString() else ""
            configFields.add(
                OfmExtensionConfigField(
                    key = key,
                    type = c.optString("type", "text"),
                    label = c.optString("label", key),
                    description = c.optString("description", ""),
                    defaultValue = defVal
                )
            )
        }

        val perms = manifest.optJSONObject("permissions")
        val secrets = ArrayList<String>()
        val secretArr = perms?.optJSONArray("secrets") ?: JSONArray()
        for (j in 0 until secretArr.length()) {
            val s = secretArr.optString(j, "").trim()
            if (s.isNotEmpty()) secrets.add(s)
        }

        val origins = ArrayList<String>()
        val netArr = perms?.optJSONArray("network") ?: JSONArray()
        for (j in 0 until netArr.length()) {
            val o = netArr.optString(j, "").trim()
            if (o.isNotEmpty()) origins.add(o)
        }

        // Simplify secrets to the actionable token/key needed on mobile so users aren't blocked by optional internal fields
        val actionableSecrets = when (id) {
            "copilot" -> listOf("githubToken")
            "v0" -> listOf("apiKey")
            "gumloop" -> listOf("apiKey", "userId")
            "tools-search1api" -> listOf("apiKey")
            "grok" -> listOf("accessToken")
            "agnes" -> listOf("apiKey")
            "atomcode" -> listOf("accessToken")
            "autoclaw" -> listOf("accessToken")
            "zcode" -> listOf("zcodeToken")
            "gemini-web" -> listOf("psid")
            "zen-free" -> emptyList()
            "middleware-aelios", "middleware-nowledge-mem", "middleware-respire-memory" -> emptyList()
            else -> secrets.take(2)
        }

        if (id in setOf("qoder", "trae", "raccoon", "kiro", "joycode", "kimi-work", "zed", "agy-cli") &&
            configFields.none { it.key == "baseUrl" }
        ) {
            val defaultOrigin = origins.firstOrNull { it.startsWith("https://") }.orEmpty()
            configFields.add(
                0,
                OfmExtensionConfigField(
                    key = "baseUrl",
                    type = "text",
                    label = "Endpoint / Relay Base URL",
                    description = "نقطة اتصال الخدمة أو الجسر المتوافق مع OpenAI",
                    defaultValue = defaultOrigin
                )
            )
        }

        val seeds = defaultSeedsForPackage(id, manifest)
        val defaultWire = when (id) {
            "zcode", "anthropic-compatible" -> "messages"
            "v0" -> "v0-private-chat/1"
            else -> "chat"
        }
        val defaultBaseUrl = when (id) {
            "copilot" -> "https://api.githubcopilot.com"
            "v0" -> "https://api.v0.dev/v1"
            "gumloop" -> "https://ws.gumloop.com/api/v1"
            "grok" -> "https://api.x.ai/v1"
            "agnes" -> "https://apihub.agnes-ai.com/v1"
            "atomcode" -> "https://llm-api.atomgit.com/v1"
            "autoclaw" -> "https://autoglm-api.autoglm.ai/v1"
            "zcode" -> "https://api.z.ai/api/anthropic/v1"
            "gemini-web" -> "http://127.0.0.1:19281/providers/gemini-web"
            else -> origins.firstOrNull().orEmpty()
        }

        val meta = ARABIC_META[id]
        return OfmExtensionEntry(
            id = id,
            name = name,
            arabicTitle = meta?.arTitle ?: name,
            arabicDescription = meta?.arDesc ?: desc,
            version = version,
            kind = kind,
            description = desc,
            author = author,
            sha256 = digest,
            builtIn = false,
            installed = defaultInstalled,
            enabled = defaultEnabled,
            configFields = configFields,
            secretKeys = actionableSecrets,
            seedModels = seeds,
            defaultWire = defaultWire,
            defaultBaseUrl = defaultBaseUrl,
            networkOrigins = origins,
            sourceOrigin = sourceOrigin,
            schemaVersion = schemaVersion,
            supportsDeviceAuth = id == "copilot"
        )
    }

    private fun defaultSeedsForPackage(id: String, manifest: JSONObject): List<AggregateModelSeed> {
        return when (id) {
            "v0" -> listOf(
                AggregateModelSeed("v0-mini", "v0 Mini", 131072, vision = false, reasoning = false),
                AggregateModelSeed("v0-pro", "v0 Pro", 131072, vision = false, reasoning = true),
                AggregateModelSeed("v0-max", "v0 Max", 131072, vision = false, reasoning = true),
                AggregateModelSeed("v0-max-fast", "v0 Max Fast", 131072, vision = false, reasoning = false)
            )
            "gumloop" -> GUMLOOP_MODEL_ROUTES.keys.map { mId ->
                AggregateModelSeed(
                    id = mId,
                    name = mId.uppercase(),
                    contextWindow = 131072,
                    vision = mId.contains("gemma"),
                    reasoning = mId.contains("glm") || mId.contains("kimi") || mId.contains("deepseek")
                )
            }
            "copilot" -> listOf(
                AggregateModelSeed("gpt-4.1", "Copilot GPT-4.1", 128000, vision = true, reasoning = false),
                AggregateModelSeed("gpt-4o", "Copilot GPT-4o", 128000, vision = true, reasoning = false),
                AggregateModelSeed("claude-sonnet-4", "Copilot Claude Sonnet 4", 200000, vision = true, reasoning = true),
                AggregateModelSeed("o3-mini", "Copilot o3-mini", 200000, vision = false, reasoning = true),
                AggregateModelSeed("gemini-2.5-pro", "Copilot Gemini 2.5 Pro", 1000000, vision = true, reasoning = true)
            )
            "grok" -> listOf(
                AggregateModelSeed("grok-3", "Grok 3", 131072, vision = true, reasoning = true),
                AggregateModelSeed("grok-3-mini", "Grok 3 Mini", 131072, vision = false, reasoning = true)
            )
            "zcode" -> listOf(
                AggregateModelSeed("glm-5", "ZCode GLM-5", 131072, vision = true, reasoning = true),
                AggregateModelSeed("glm-4.7", "ZCode GLM-4.7", 131072, vision = false, reasoning = true)
            )
            "autoclaw" -> listOf(
                AggregateModelSeed("autoglm-chat", "AutoClaw AutoGLM", 131072, vision = true, reasoning = true)
            )
            "agnes" -> listOf(
                AggregateModelSeed("agnes-default", "Agnes Cloud Model", 131072, vision = true, reasoning = true)
            )
            "atomcode" -> listOf(
                AggregateModelSeed("atomcode-coding", "AtomCode CodingPlan", 131072, vision = false, reasoning = true)
            )
            else -> {
                val parsed = ArrayList<AggregateModelSeed>()
                val providers = manifest.optJSONArray("providers")
                    ?: manifest.optJSONObject("contributes")?.optJSONArray("providers")
                    ?: JSONArray()
                for (pIdx in 0 until providers.length()) {
                    val pr = providers.optJSONObject(pIdx) ?: continue
                    val models = pr.optJSONArray("models") ?: JSONArray()
                    for (mIdx in 0 until models.length()) {
                        val m = models.optJSONObject(mIdx) ?: continue
                        val rawId = m.optString("upstreamId", m.optString("id", "")).trim()
                        if (rawId.isNotEmpty()) {
                            parsed.add(
                                AggregateModelSeed(
                                    id = rawId.substringAfter('/'),
                                    name = m.optString("name", rawId),
                                    contextWindow = 131072,
                                    vision = false,
                                    reasoning = false
                                )
                            )
                        }
                    }
                }
                parsed
            }
        }
    }

    fun parseRegistryJson(jsonText: String): List<OfmExtensionEntry> {
        val root = runCatching { JSONObject(jsonText) }.getOrNull() ?: return emptyList()
        val plugins = root.optJSONArray("plugins") ?: return emptyList()
        val out = ArrayList<OfmExtensionEntry>(plugins.length())

        for (i in 0 until plugins.length()) {
            val p = plugins.optJSONObject(i) ?: continue
            val id = p.optString("id", "").trim()
            if (id.isEmpty()) continue
            // The remote registry is untrusted input: reject IDs unsafe for storage/routing.
            if (!SecurityGuards.isValidExtensionId(id)) continue
            val name = p.optString("name", id).trim()
            val version = p.optString("version", "1.0.0").trim()
            val rawType = p.optString("type", "").trim().ifEmpty {
                p.optJSONArray("kinds")?.optString(0, "enhancement") ?: "enhancement"
            }
            val kind = if (rawType == "channel") "channel" else "enhancement"
            val desc = p.optString("description", p.optString("summary", "")).trim()
            val author = p.optString("author", "OFM Extensions").trim()
            val sha256 = p.optJSONObject("main")?.optString("sha256", "")?.trim().orEmpty()

            val configArr = p.optJSONArray("config") ?: JSONArray()
            val configFields = ArrayList<OfmExtensionConfigField>()
            for (j in 0 until configArr.length()) {
                val c = configArr.optJSONObject(j) ?: continue
                val key = c.optString("key", "").trim()
                if (key.isEmpty()) continue
                val defVal = if (c.has("default") && !c.isNull("default")) c.opt("default").toString() else ""
                configFields.add(
                    OfmExtensionConfigField(
                        key = key,
                        type = c.optString("type", "text"),
                        label = c.optString("label", key),
                        description = c.optString("description", ""),
                        defaultValue = defVal
                    )
                )
            }

            val perms = p.optJSONObject("permissions")
            val secretArr = perms?.optJSONArray("secrets") ?: JSONArray()
            val secrets = ArrayList<String>()
            for (j in 0 until secretArr.length()) {
                val s = secretArr.optString(j, "").trim()
                if (s.isNotEmpty()) secrets.add(s)
            }

            if ("bridgeToken" in secrets && configFields.none { it.key == "bridgeUrl" }) {
                configFields.add(
                    0,
                    OfmExtensionConfigField(
                        key = "bridgeUrl",
                        type = "text",
                        label = "Community Bridge URL (اختياري)",
                        description = "عنوان جسر OFM المجتمعي على الهاتف أو الحاسوب (مثال http://127.0.0.1:19281)",
                        defaultValue = "http://127.0.0.1:19281"
                    )
                )
            }

            val netArr = perms?.optJSONArray("network") ?: JSONArray()
            val origins = ArrayList<String>()
            for (j in 0 until netArr.length()) {
                val o = netArr.optString(j, "").trim()
                if (o.isNotEmpty()) origins.add(o)
            }

            val modelsArr = p.optJSONArray("models") ?: JSONArray()
            val seeds = ArrayList<AggregateModelSeed>()
            var detectedWire = "chat"
            for (j in 0 until modelsArr.length()) {
                val m = modelsArr.optJSONObject(j) ?: continue
                val mId = m.optString("id", "").trim()
                if (mId.isEmpty()) continue
                if (j == 0) detectedWire = m.optString("wire", "chat")
                seeds.add(
                    AggregateModelSeed(
                        id = mId,
                        name = m.optString("name", mId),
                        contextWindow = m.optInt("contextWindow", 131072).takeIf { it > 0 },
                        vision = if (m.has("vision")) m.optBoolean("vision") else false,
                        reasoning = if (m.has("reasoning")) m.optBoolean("reasoning") else false
                    )
                )
            }

            val defaultBaseUrl = when (id) {
                "amd-cloud" -> "https://developer.amd.com.cn/radeon/api/v1"
                "deepai-code" -> "https://api.deepai.org/deepai_code"
                "anthropic-compatible" -> "https://api.anthropic.com/v1"
                "openai-compatible" -> "https://api.openai.com/v1"
                "ai-studio", "deepseek-web", "gemini-web", "muse-web" -> "http://127.0.0.1:19281/providers/$id"
                else -> configFields.firstOrNull { it.key == "baseUrl" }?.defaultValue.orEmpty().let { candidate ->
                    // Never keep a default endpoint that sits outside the entry's own declared origins.
                    if (candidate.isNotBlank() && origins.isNotEmpty() &&
                        !SecurityGuards.isUrlCoveredByOrigins(candidate, origins)
                    ) "" else candidate
                }
            }

            val meta = ARABIC_META[id]
            val preinstalled = id in DEFAULT_PREINSTALLED_IDS
            out.add(
                OfmExtensionEntry(
                    id = id,
                    name = name,
                    arabicTitle = meta?.arTitle ?: name,
                    arabicDescription = meta?.arDesc ?: desc,
                    version = version,
                    kind = kind,
                    description = desc,
                    author = author,
                    sha256 = sha256,
                    builtIn = false,
                    installed = preinstalled,
                    enabled = preinstalled,
                    configFields = configFields,
                    secretKeys = secrets,
                    seedModels = seeds,
                    defaultWire = if (id == "anthropic-compatible") "messages" else detectedWire,
                    defaultBaseUrl = defaultBaseUrl,
                    networkOrigins = origins,
                    sourceOrigin = "marketplace",
                    schemaVersion = 1
                )
            )
        }
        return out
    }

    /**
     * Merges Built-in Core (5) + `v2.9.3` Native Bundle (22) + Official Marketplace (17)
     * without duplicating overlapping IDs (`gemini-web` uses the newer `v1.1.0` `v2.9.3` package).
     */
    fun combineCatalogExtensions(
        builtIn: List<OfmExtensionEntry>,
        nativeV293: List<OfmExtensionEntry>,
        marketplace: List<OfmExtensionEntry>
    ): List<OfmExtensionEntry> {
        val byId = LinkedHashMap<String, OfmExtensionEntry>()
        for (b in builtIn) byId[b.id] = b
        for (n in nativeV293) byId[n.id] = n
        for (m in marketplace) {
            if (!byId.containsKey(m.id)) {
                byId[m.id] = m
            }
        }
        return byId.values.toList()
    }

    // =========================================================================
    // GitHub Copilot Device OAuth (`copilot/protocol.mjs` from v2.9.3 bundle)
    // =========================================================================

    fun startCopilotDeviceFlow(httpClient: OkHttpClient, githubDomain: String = "github.com"): CopilotDeviceCodeSession {
        val cleanDomain = SecurityGuards.sanitizeGitHubDomain(githubDomain)
        val form = FormBody.Builder()
            .add("client_id", COPILOT_CLIENT_ID)
            .add("scope", "read:user")
            .build()
        val req = Request.Builder()
            .url("https://$cleanDomain/login/device/code")
            .header("accept", "application/json")
            .header("user-agent", "GitHubCopilotChat/0.68.0")
            .post(form)
            .build()
        httpClient.newCall(req).execute().use { resp ->
            val body = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) {
                throw RuntimeException("GitHub Device Flow HTTP ${resp.code}: ${body.take(180)}")
            }
            val json = JSONObject(body)
            val fallbackUri = "https://$cleanDomain/login/device"
            val rawUri = json.optString("verification_uri", fallbackUri).trim()
            val safeUri = if (SecurityGuards.isSafeHttpsBrowserUrl(rawUri)) rawUri else fallbackUri
            return CopilotDeviceCodeSession(
                deviceCode = json.getString("device_code"),
                userCode = json.getString("user_code"),
                verificationUri = safeUri,
                intervalSeconds = json.optInt("interval", 5).coerceAtLeast(5),
                expiresInSeconds = json.optInt("expires_in", 900)
            )
        }
    }

    /**
     * Polls GitHub once for the OAuth access token. Returns:
     * - non-null token when authorized
     * - null when still `authorization_pending` / `slow_down`
     * - throws on expired/denied
     */
    fun pollCopilotDeviceTokenOnce(
        httpClient: OkHttpClient,
        deviceCode: String,
        githubDomain: String = "github.com"
    ): String? {
        val cleanDomain = SecurityGuards.sanitizeGitHubDomain(githubDomain)
        val form = FormBody.Builder()
            .add("client_id", COPILOT_CLIENT_ID)
            .add("device_code", deviceCode)
            .add("grant_type", "urn:ietf:params:oauth:grant-type:device_code")
            .build()
        val req = Request.Builder()
            .url("https://$cleanDomain/login/oauth/access_token")
            .header("accept", "application/json")
            .header("user-agent", "GitHubCopilotChat/0.68.0")
            .post(form)
            .build()
        httpClient.newCall(req).execute().use { resp ->
            val body = resp.body?.string().orEmpty()
            val json = JSONObject(body)
            val token = json.optString("access_token", "").trim()
            if (token.isNotEmpty()) return token
            return when (val err = json.optString("error", "")) {
                "authorization_pending", "slow_down" -> null
                else -> throw RuntimeException(
                    json.optString("error_description", err.ifEmpty { "OAuth failed" })
                )
            }
        }
    }

    /**
     * Exchanges `githubToken` for a short-lived Copilot inference bearer token via
     * `GET https://api.github.com/copilot_internal/v2/token`.
     */
    fun exchangeCopilotInferenceToken(
        httpClient: OkHttpClient,
        githubToken: String,
        githubDomain: String = "github.com"
    ): String {
        val cleanDomain = SecurityGuards.sanitizeGitHubDomain(githubDomain)
        val req = Request.Builder()
            .url("https://api.$cleanDomain/copilot_internal/v2/token")
            .header("authorization", "Bearer $githubToken")
            .header("accept", "application/json")
            .header("user-agent", "GitHubCopilotChat/0.68.0")
            .header("editor-version", "vscode/1.140.0")
            .header("editor-plugin-version", "copilot-chat/0.68.0")
            .header("copilot-integration-id", "vscode-chat")
            .get()
            .build()
        httpClient.newCall(req).execute().use { resp ->
            val body = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) {
                throw RuntimeException("Copilot token exchange HTTP ${resp.code}: ${body.take(180)}")
            }
            val token = JSONObject(body).optString("token", "").trim()
            if (token.isEmpty()) throw RuntimeException("Empty Copilot inference token")
            return token
        }
    }

    // =========================================================================
    // Catalog & Runtime Hooks
    // =========================================================================

    /**
     * Builds catalog ModelEntry rows contributed by enabled Channel extensions
     * (excluding `kilo-free` and `zen-free` which are already served natively by free lanes).
     */
    fun buildExtensionChannelModels(extensions: List<OfmExtensionEntry>): List<ModelEntry> {
        val out = ArrayList<ModelEntry>()
        for (ext in extensions) {
            if (!ext.installed || !ext.enabled || ext.kind != "channel") continue
            if (ext.id == "kilo-free" || ext.id == "zen-free") continue
            val needsSecret = ext.secretKeys.isNotEmpty()
            val hasSecret = ext.secretKeys.all { k -> !ext.secretValues[k].isNullOrBlank() }
            if (needsSecret && !hasSecret) continue

            val seeds = ext.seedModels.ifEmpty {
                listOf(
                    AggregateModelSeed(
                        id = "default",
                        name = "${ext.name} Default",
                        contextWindow = 131072,
                        vision = true,
                        reasoning = true
                    )
                )
            }
            for (seed in seeds) {
                val entry = ModelEntry(
                    id = "ext:${ext.id}/${seed.id}",
                    name = "${ext.name} · ${seed.name}",
                    lane = ChannelLane.EXTENSION,
                    providerId = ext.id,
                    wire = ext.defaultWire,
                    contextWindow = seed.contextWindow ?: 131072,
                    maxOutput = 32768,
                    vision = seed.vision ?: false,
                    reasoning = seed.reasoning ?: false,
                    probeStatus = ProbeStatus.AVAILABLE
                )
                out.add(entry.copy(tags = CatalogEngine.computeTags(entry)))
            }
        }
        return out
    }

    fun applyModelFilters(models: List<ModelEntry>, extensions: List<OfmExtensionEntry>): List<ModelEntry> {
        val filterExt = extensions.firstOrNull { it.id == "model-filter" && it.installed && it.enabled }
            ?: return models
        val rawHide = filterExt.effectiveConfig("hide")
        val needles = rawHide.split(',')
            .map { it.trim().lowercase() }
            .filter { it.isNotEmpty() }
        if (needles.isEmpty()) return models
        return models.filterNot { m ->
            m.lane != ChannelLane.COMBO && needles.any { needle ->
                m.id.lowercase().contains(needle) || m.name.lowercase().contains(needle)
            }
        }
    }

    fun preprocessConversationHistory(
        messages: List<ChatMessage>,
        extensions: List<OfmExtensionEntry>
    ): List<ChatMessage> {
        val activeIds = extensions.filter { it.installed && it.enabled }.map { it.id }.toSet()
        var working = messages

        if ("output-cleaner" in activeIds) {
            working = working.map { m ->
                m.copy(content = cleanTerminalOutput(m.content))
            }
        }

        if ("context-compression" in activeIds && working.size > 2) {
            val lastIdx = working.lastIndex
            working = working.mapIndexed { idx, m ->
                if (idx == lastIdx || m.content.length < 1800) m
                else m.copy(content = compactLargeCodeOrDiff(m.content))
            }
        }

        if ("context-folding" in activeIds && working.size > 14) {
            val head = working.take(2)
            val middle = working.subList(2, working.size - 8)
            val tail = working.takeLast(8)
            val foldedSummary = buildString {
                append("[Context Folded — ")
                append(middle.size)
                append(" earlier turns summarized]\n")
                for (m in middle.take(6)) {
                    val snippet = m.content.lineSequence().firstOrNull()?.take(110).orEmpty()
                    if (snippet.isNotBlank()) {
                        append("- ")
                        append(m.role)
                        append(": ")
                        append(snippet)
                        append('\n')
                    }
                }
            }.trim()
            working = head + listOf(ChatMessage(role = "user", content = foldedSummary)) + tail
        }

        return working
    }

    fun cleanTerminalOutput(text: String): String {
        if (text.isEmpty()) return text
        val withoutAnsi = text.replace(ANSI_CSI_RE, "").replace(ANSI_OSC_RE, "")
        val lines = withoutAnsi.split('\n')
        if (lines.size <= 1) return withoutAnsi
        val filtered = ArrayList<String>(lines.size)
        for (i in lines.indices) {
            val line = lines[i]
            val prevSame = i > 0 && line == lines[i - 1]
            if (i > 0 && (prevSame || PROGRESS_LINE_RE.containsMatchIn(line))) {
                if (prevSame) continue
            }
            filtered.add(line)
        }
        return filtered.joinToString("\n")
    }

    private fun compactLargeCodeOrDiff(text: String): String {
        val lines = text.split('\n')
        if (lines.size < 45) return text
        val out = ArrayList<String>()
        var repeatCount = 0
        var prevLine = ""
        for (line in lines) {
            if (line.trim() == prevLine && line.trim().isNotEmpty()) {
                repeatCount++
                if (repeatCount <= 1) out.add(line)
                else if (repeatCount == 2) out.add("... [repeated lines compacted] ...")
            } else {
                repeatCount = 0
                prevLine = line.trim()
                out.add(line)
            }
        }
        val joined = out.joinToString("\n")
        return if (joined.length <= text.length) joined else text
    }

    fun applyBodyEnhancements(
        body: JSONObject,
        wire: String,
        extensions: List<OfmExtensionEntry>
    ) {
        for (ext in extensions) {
            if (!ext.installed || !ext.enabled) continue
            when (ext.id) {
                "system-prompt" -> {
                    val prompt = ext.effectiveConfig("prompt").trim()
                    if (prompt.isNotEmpty()) {
                        prependSystemPrompt(body, wire, prompt)
                    }
                }
                "param-override" -> {
                    val cap = ext.effectiveConfig("maxTokens").toIntOrNull()
                    if (cap != null && cap > 0) {
                        if (body.has("max_tokens") && body.optInt("max_tokens", 0) > cap) {
                            body.put("max_tokens", cap)
                        }
                        if (body.has("max_completion_tokens") && body.optInt("max_completion_tokens", 0) > cap) {
                            body.put("max_completion_tokens", cap)
                        }
                    }
                    val dropTemp = ext.effectiveConfig("dropTemperature").equals("true", ignoreCase = true)
                    if (dropTemp) {
                        body.remove("temperature")
                    }
                }
            }
        }
    }

    private fun prependSystemPrompt(body: JSONObject, wire: String, prompt: String) {
        when (wire) {
            "responses" -> {
                val existing = body.optString("instructions", "").trim()
                body.put("instructions", if (existing.isEmpty()) prompt else "$prompt\n\n$existing")
            }
            "messages" -> {
                val existing = body.optString("system", "").trim()
                body.put("system", if (existing.isEmpty()) prompt else "$prompt\n\n$existing")
            }
            else -> {
                val msgs = body.optJSONArray("messages") ?: return
                val first = msgs.optJSONObject(0)
                if (first != null && first.optString("role") == "system" && first.opt("content") is String) {
                    val existing = first.optString("content", "").trim()
                    first.put("content", if (existing.isEmpty()) prompt else "$prompt\n\n$existing")
                } else {
                    val next = JSONArray()
                    next.put(JSONObject().put("role", "system").put("content", prompt))
                    for (i in 0 until msgs.length()) next.put(msgs.get(i))
                    body.put("messages", next)
                }
            }
        }
    }

    /**
     * Executes `web-search`, `tools-search1api` (v2.9.3), `history-recall`, and v2.9.3 memory middlewares
     * (`middleware-aelios`, `middleware-nowledge-mem`, `middleware-respire-memory`).
     */
    fun augmentLatestUserTurn(
        rawUserText: String,
        forceWebSearch: Boolean,
        currentConvId: String,
        allConversations: List<ChatConversation>,
        extensions: List<OfmExtensionEntry>,
        httpClient: OkHttpClient
    ): String {
        val activeById = extensions.filter { it.installed && it.enabled }.associateBy { it.id }
        val hasPrefix = SEARCH_PREFIX_RE.containsMatchIn(rawUserText)
        val cleanQuery = rawUserText.replaceFirst(SEARCH_PREFIX_RE, "").trim()
        val extraBlocks = ArrayList<String>()

        // 1. Live Web Search (`web-search` + `tools-search1api` from v2.9.3)
        val search1ApiKey = activeById["tools-search1api"]?.secretValues?.get("apiKey").orEmpty().trim()
        val shouldSearch = (forceWebSearch || (hasPrefix && ("web-search" in activeById || "tools-search1api" in activeById))) &&
            cleanQuery.isNotEmpty()
        if (shouldSearch) {
            val snippets = performLiveWebSearch(cleanQuery, search1ApiKey, httpClient)
            if (snippets.isNotBlank()) {
                extraBlocks.add(
                    "<web_search_results query=\"${cleanQuery.take(120)}\">\n$snippets\n</web_search_results>\n" +
                        "Use the live web search results above when relevant and cite key facts accurately."
                )
            }
        }

        // 2. Local History & Memory Recall (`history-recall` + v2.9.3 `middleware-respire-memory` / `middleware-aelios` / `middleware-nowledge-mem`)
        val memoryRecallActive = "history-recall" in activeById ||
            "middleware-respire-memory" in activeById ||
            "middleware-aelios" in activeById ||
            "middleware-nowledge-mem" in activeById
        if (memoryRecallActive && cleanQuery.length >= 12) {
            val recalled = recallLocalHistory(cleanQuery, currentConvId, allConversations)
            if (recalled.isNotBlank()) {
                extraBlocks.add("<ofm_memory_recall>\n$recalled\n</ofm_memory_recall>")
            }
        }

        if (extraBlocks.isEmpty()) return cleanQuery.ifEmpty { rawUserText }
        return "${cleanQuery.ifEmpty { rawUserText }}\n\n${extraBlocks.joinToString("\n\n")}"
    }

    private fun performLiveWebSearch(
        query: String,
        search1ApiKey: String,
        client: OkHttpClient
    ): String {
        val results = ArrayList<String>()

        // Source 0 (`v2.9.3` `tools-search1api`): when configured, query Search1API first
        if (search1ApiKey.isNotEmpty()) {
            runCatching {
                val payload = JSONObject()
                    .put("query", query.take(300))
                    .put("search_service", "google")
                    .put("max_results", 4)
                    .toString()
                val req = Request.Builder()
                    .url("https://api.search1api.com/search")
                    .header("authorization", "Bearer $search1ApiKey")
                    .header("content-type", "application/json")
                    .post(payload.toRequestBody("application/json".toMediaType()))
                    .build()
                client.newCall(req).execute().use { resp ->
                    if (resp.isSuccessful) {
                        val arr = JSONObject(resp.body?.string().orEmpty()).optJSONArray("results") ?: JSONArray()
                        for (i in 0 until arr.length()) {
                            val r = arr.optJSONObject(i) ?: continue
                            val title = r.optString("title", "")
                            val snippet = r.optString("content", r.optString("snippet", "")).trim()
                            val link = r.optString("link", "")
                            if (title.isNotEmpty() && snippet.isNotEmpty()) {
                                results.add("- [Search1API $link] $title: ${snippet.take(240)}")
                            }
                        }
                    }
                }
            }
        }

        val encoded = URLEncoder.encode(query.take(160), "UTF-8")
        val hasArabic = query.any { it in '\u0600'..'\u06FF' }
        val wikiLang = if (hasArabic) "ar" else "en"

        // Source 1: Wikipedia Search API
        runCatching {
            val url = "https://$wikiLang.wikipedia.org/w/api.php?action=query&list=search&srsearch=$encoded&utf8=1&format=json&srlimit=4"
            val req = Request.Builder()
                .url(url)
                .header("user-agent", "OurFreeModel-Android/2.9.8")
                .build()
            client.newCall(req).execute().use { resp ->
                if (resp.isSuccessful) {
                    val root = JSONObject(resp.body?.string().orEmpty())
                    val arr = root.optJSONObject("query")?.optJSONArray("search") ?: JSONArray()
                    for (i in 0 until arr.length()) {
                        val item = arr.optJSONObject(i) ?: continue
                        val title = item.optString("title", "")
                        val snippet = item.optString("snippet", "")
                            .replace(Regex("<[^>]+>"), "")
                            .replace("&quot;", "\"")
                            .trim()
                        if (title.isNotEmpty() && snippet.isNotEmpty()) {
                            results.add("- [$wikiLang.wikipedia.org] $title: $snippet")
                        }
                    }
                }
            }
        }

        // Source 2: DuckDuckGo Instant Answer JSON API
        runCatching {
            val url = "https://api.duckduckgo.com/?q=$encoded&format=json&no_html=1&skip_disambig=1"
            val req = Request.Builder()
                .url(url)
                .header("user-agent", "OurFreeModel-Android/2.9.8")
                .build()
            client.newCall(req).execute().use { resp ->
                if (resp.isSuccessful) {
                    val root = JSONObject(resp.body?.string().orEmpty())
                    val abstractText = root.optString("AbstractText", "").trim()
                    val abstractUrl = root.optString("AbstractURL", "").trim()
                    if (abstractText.isNotEmpty()) {
                        results.add("- [DuckDuckGo ${abstractUrl.ifEmpty { "Instant" }}] $abstractText")
                    }
                    val related = root.optJSONArray("RelatedTopics") ?: JSONArray()
                    for (i in 0 until minOf(3, related.length())) {
                        val r = related.optJSONObject(i) ?: continue
                        val txt = r.optString("Text", "").trim()
                        if (txt.isNotEmpty()) results.add("- [Related] $txt")
                    }
                }
            }
        }

        return results.take(7).joinToString("\n")
    }

    private fun recallLocalHistory(
        query: String,
        currentConvId: String,
        conversations: List<ChatConversation>
    ): String {
        val keywords = query.lowercase()
            .split(Regex("[\\s،,.؟?!]+"))
            .filter { it.length >= 4 }
            .distinct()
            .take(6)
        if (keywords.isEmpty()) return ""

        val hits = ArrayList<Pair<Int, String>>()
        for (conv in conversations) {
            if (conv.id == currentConvId) continue
            for (m in conv.messages) {
                if (m.error != null || m.content.length < 20) continue
                val lower = m.content.lowercase()
                val score = keywords.count { lower.contains(it) }
                if (score >= 2) {
                    hits.add(score to "[${conv.title}] ${m.role}: ${m.content.take(220).replace('\n', ' ')}")
                }
            }
        }
        return hits.sortedByDescending { it.first }
            .take(3)
            .joinToString("\n") { it.second }
    }

    private fun sha256Hex(bytes: ByteArray): String {
        return MessageDigest.getInstance("SHA-256").digest(bytes)
            .joinToString("") { "%02x".format(it) }
    }
}
