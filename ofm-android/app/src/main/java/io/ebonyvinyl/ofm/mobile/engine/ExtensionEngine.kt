package io.ebonyvinyl.ofm.mobile.engine

import io.ebonyvinyl.ofm.mobile.model.AggregateModelSeed
import io.ebonyvinyl.ofm.mobile.model.ChannelLane
import io.ebonyvinyl.ofm.mobile.model.ChatConversation
import io.ebonyvinyl.ofm.mobile.model.ChatMessage
import io.ebonyvinyl.ofm.mobile.model.ModelEntry
import io.ebonyvinyl.ofm.mobile.model.OfmExtensionConfigField
import io.ebonyvinyl.ofm.mobile.model.OfmExtensionEntry
import io.ebonyvinyl.ofm.mobile.model.ProbeStatus
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder

/**
 * Native Android port of the OFM Extension Platform (`src/extensions.js`, `src/plugins.js`,
 * and the 17 official extensions from `Ebony-Vinyl/ofm-extensions`).
 *
 * Includes:
 * 1. The 5 built-in OFM Core Descriptors (`builtinDescriptors()`).
 * 2. All 17 official marketplace packages from `extensions_registry.json` (plus live GitHub sync).
 * 3. Native Android execution of Enhancement hooks (`web-search`, `system-prompt`, `model-filter`,
 *    `output-cleaner`, `param-override`, `context-compression`, `context-folding`, `history-recall`)
 *    and Channel extensions (`openai-compatible`, `anthropic-compatible`, `amd-cloud`, `deepai-code`,
 *    `kilo-free`, plus Community Bridge channels).
 */
object ExtensionEngine {

    val REGISTRY_URLS = listOf(
        "https://raw.githubusercontent.com/Ebony-Vinyl/ofm-extensions/main/registry.json",
        "https://cdn.jsdelivr.net/gh/Ebony-Vinyl/ofm-extensions@main/registry.json"
    )

    private val DEFAULT_PREINSTALLED_IDS = setOf(
        "kilo-free",
        "web-search",
        "output-cleaner",
        "context-compression",
        "history-recall"
    )

    private data class LocalizedMeta(val arTitle: String, val arDesc: String)

    private val ARABIC_META: Map<String, LocalizedMeta> = mapOf(
        "web-search" to LocalizedMeta(
            "البحث المباشر في الويب (Web Search)",
            "يبحث فورياً في مصادر الويب (ويكيبيديا العربية والإنجليزية و DuckDuckGo) عند تفعيل زر 🌐 بحث ويب أو كتابة [search] أو [بحث] في بداية الرسالة."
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
            "يزيل رموز ANSI وأشرطة التقدم المتكررة من المخرجات البرمجية والسجلات لتقليل استهلاك الرموز وتحسين الفهم."
        ),
        "param-override" to LocalizedMeta(
            "تقييد معاملات التوليد (Param Override)",
            "يفرض سقفاً أقصى لـ max_tokens ويمكنه حذف معامل temperature من الطلبات الصادرة لضمان توافق النماذج الاستدلالية."
        ),
        "context-compression" to LocalizedMeta(
            "ضغط السياق الذكي RTK (Context Compression)",
            "يضغط الفروقات البرمجية الطويلة (git diff) والأسطر المتكررة تلقائياً مع حماية آخر الرسائل وتعليمات النظام."
        ),
        "context-folding" to LocalizedMeta(
            "طيّ السياق الطويل (Context Folding)",
            "يختصر الأدوار القديمة في المحادثات الطويلة جداً مع الحفاظ الكامل على بداية المحادثة وآخر الأدوار الحديثة."
        ),
        "history-recall" to LocalizedMeta(
            "استدعاء ذاكرة المحادثات (History Recall)",
            "يسترجع المقتطفات ذات الصلة من محادثاتك السابقة المحفوظة محلياً على الهاتف عند الحاجة ويلحقها كمرجع."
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
            "يتصل بجسر OFM المجتمعي المحلي/الشبكي لاستخدام حساب Google AI Studio الخاص بك."
        ),
        "deepseek-web" to LocalizedMeta(
            "جسر DeepSeek Web المجتمعي",
            "يتصل بجسر OFM المجتمعي لاستخدام جلسة DeepSeek Web الخاصة بك عبر الشبكة المحلية."
        ),
        "gemini-web" to LocalizedMeta(
            "جسر Gemini Web المجتمعي",
            "يتصل بجسر OFM المجتمعي لاستخدام جلسة Gemini Web الخاصة بك عبر الشبكة المحلية."
        ),
        "muse-web" to LocalizedMeta(
            "جسر Muse Web المجتمعي",
            "يتصل بجسر OFM المجتمعي لاستخدام نماذج Muse Web عبر الشبكة المحلية."
        )
    )

    private val ANSI_CSI_RE = Regex("\\u001B\\[[0-?]*[ -/]*[@-~]")
    private val ANSI_OSC_RE = Regex("\\u001B\\][\\s\\S]*?(?:\\u0007|\\u001B\\\\)")
    private val PROGRESS_LINE_RE = Regex("^\\s*(?:(?:\\d+%|[=.#-]{3,})(?:\\s|$)|(?:Downloading|Progress)\\b)", RegexOption.IGNORE_CASE)
    private val SEARCH_PREFIX_RE = Regex("^\\s*\\[(?:search|بحث)]\\s*", RegexOption.IGNORE_CASE)

    fun builtInCoreExtensions(): List<OfmExtensionEntry> = listOf(
        OfmExtensionEntry(
            id = "core-free-lanes",
            name = "Keyless Free Lanes & OpenCode v2 Wire",
            arabicTitle = "المسارات المجانية وبصمة OpenCode v2.2.3",
            arabicDescription = "ملحق أساسي مدمج يضم مسارَي Kilo و OpenCode المجانيين مع الـ 13 أداة رسمية وبروتوكولات Chat و Responses و Messages.",
            version = "2.9.6",
            kind = "builtin",
            description = "Built-in Kilo Free & OpenCode v2.2.3 keyless lanes with official 13-tool fingerprint and auto-failover.",
            author = "OFM Core",
            builtIn = true,
            installed = true,
            enabled = true
        ),
        OfmExtensionEntry(
            id = "core-multimodal-attachments",
            name = "Multimodal Vision & File Attachments",
            arabicTitle = "ملحق إرفاق الصور والملفات (Vision & Files)",
            arabicDescription = "يمكّن إرفاق الصور لنماذج الرؤية (VL) وإرفاق الملفات النصية والبرمجية مباشرة داخل المحادثة مع توجيه ذكي لنماذج الرؤية.",
            version = "2.9.6",
            kind = "builtin",
            description = "Attach camera/gallery photos for VL models and code/text documents directly inside chat.",
            author = "OFM Core",
            builtIn = true,
            installed = true,
            enabled = true
        ),
        OfmExtensionEntry(
            id = "core-aggregate-providers",
            name = "Aggregate 77-Provider Catalog",
            arabicTitle = "سجل المزودين المجمّع (77 مزوداً)",
            arabicDescription = "دليل مدمج يضم 77 مزود ذكاء اصطناعي (OpenRouter، Groq، Gemini، DeepSeek، Ollama...) مع اكتشاف النماذج التلقائي.",
            version = "2.9.6",
            kind = "builtin",
            description = "Built-in registry of 77 OpenAI & Anthropic providers with live /models discovery.",
            author = "OFM Core",
            builtIn = true,
            installed = true,
            enabled = true
        ),
        OfmExtensionEntry(
            id = "core-stream-recovery",
            name = "Stream Checkpoint Recovery & Smart Combos",
            arabicTitle = "استرداد البث وسلاسل التبديل الذكية",
            arabicDescription = "يستكمل الإجابة تلقائياً إذا انقطع البث بعد التفكير ويحوّل الطلبات تلقائياً عند أخطاء 429.",
            version = "2.9.6",
            kind = "builtin",
            description = "Automatic thinking-checkpoint recovery and cross-lane combo failover.",
            author = "OFM Core",
            builtIn = true,
            installed = true,
            enabled = true
        ),
        OfmExtensionEntry(
            id = "core-local-gateway",
            name = "Local OpenAI & Anthropic Gateway + LAN Relay",
            arabicTitle = "خادم البوابة المحلية وموجّه Wi-Fi LAN",
            arabicDescription = "يشغّل بوابة API محلية على الهاتف متوافقة مع تطبيقات Termux و Claude Code و Cursor و VS Code.",
            version = "2.9.6",
            kind = "builtin",
            description = "On-device 127.0.0.1 & LAN HTTP/SSE server speaking OpenAI Chat and Anthropic Messages.",
            author = "OFM Core",
            builtIn = true,
            installed = true,
            enabled = true
        )
    )

    fun parseRegistryJson(jsonText: String): List<OfmExtensionEntry> {
        val root = runCatching { JSONObject(jsonText) }.getOrNull() ?: return emptyList()
        val plugins = root.optJSONArray("plugins") ?: return emptyList()
        val out = ArrayList<OfmExtensionEntry>(plugins.length())

        for (i in 0 until plugins.length()) {
            val p = plugins.optJSONObject(i) ?: continue
            val id = p.optString("id", "").trim()
            if (id.isEmpty()) continue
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

            // Allow configuring custom bridgeUrl for Community Bridge extensions on Android/LAN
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
                else -> configFields.firstOrNull { it.key == "baseUrl" }?.defaultValue.orEmpty()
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
                    networkOrigins = origins
                )
            )
        }
        return out
    }

    /**
     * Builds catalog ModelEntry rows contributed by enabled Channel extensions
     * (excluding `kilo-free` which is already served natively by `KILO_FREE`).
     */
    fun buildExtensionChannelModels(extensions: List<OfmExtensionEntry>): List<ModelEntry> {
        val out = ArrayList<ModelEntry>()
        for (ext in extensions) {
            if (!ext.installed || !ext.enabled || ext.kind != "channel" || ext.id == "kilo-free") continue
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

    /**
     * Executes `model-filter` (`onModels` hook): hides models matching comma-separated substrings.
     */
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

    /**
     * Executes `output-cleaner`, `context-compression`, and `context-folding` on chat messages.
     */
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
            // Protect the latest user turn; compact bulky diffs/logs in older turns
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

    /**
     * Executes `system-prompt` and `param-override` (`onRequest` JSON hooks).
     */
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
     * Executes `web-search` and `history-recall` before dispatching a chat turn.
     * Supports both `[search]` / `[بحث]` prefix AND the one-tap 🌐 Web Search toggle in Chat UI!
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

        // 1. Multi-source Web Search (`web-search` extension or explicit 🌐 button)
        val shouldSearch = (forceWebSearch || (hasPrefix && "web-search" in activeById)) && cleanQuery.isNotEmpty()
        if (shouldSearch) {
            val snippets = performLiveWebSearch(cleanQuery, httpClient)
            if (snippets.isNotBlank()) {
                extraBlocks.add(
                    "<web_search_results query=\"${cleanQuery.take(120)}\">\n$snippets\n</web_search_results>\n" +
                        "Use the live web search results above when relevant and cite key facts accurately."
                )
            }
        }

        // 2. Local History Recall (`history-recall` extension)
        if ("history-recall" in activeById && cleanQuery.length >= 12) {
            val recalled = recallLocalHistory(cleanQuery, currentConvId, allConversations)
            if (recalled.isNotBlank()) {
                extraBlocks.add("<local_history_reference>\n$recalled\n</local_history_reference>")
            }
        }

        if (extraBlocks.isEmpty()) return cleanQuery.ifEmpty { rawUserText }
        return "${cleanQuery.ifEmpty { rawUserText }}\n\n${extraBlocks.joinToString("\n\n")}"
    }

    private fun performLiveWebSearch(query: String, client: OkHttpClient): String {
        val results = ArrayList<String>()
        val encoded = URLEncoder.encode(query.take(160), "UTF-8")
        val hasArabic = query.any { it in '\u0600'..'\u06FF' }
        val wikiLang = if (hasArabic) "ar" else "en"

        // Source 1: Wikipedia Search API (fast, reliable, zero key, supports Arabic & English)
        runCatching {
            val url = "https://$wikiLang.wikipedia.org/w/api.php?action=query&list=search&srsearch=$encoded&utf8=1&format=json&srlimit=4"
            val req = Request.Builder()
                .url(url)
                .header("user-agent", "OurFreeModel-Android/2.9.6")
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
                .header("user-agent", "OurFreeModel-Android/2.9.6")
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

        return results.take(6).joinToString("\n")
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
            .take(2)
            .joinToString("\n") { it.second }
    }
}
