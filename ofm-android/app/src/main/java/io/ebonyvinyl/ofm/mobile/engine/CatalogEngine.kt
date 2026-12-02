package io.ebonyvinyl.ofm.mobile.engine

import io.ebonyvinyl.ofm.mobile.model.AggregateModelSeed
import io.ebonyvinyl.ofm.mobile.model.ChannelLane
import io.ebonyvinyl.ofm.mobile.model.FallbackCombo
import io.ebonyvinyl.ofm.mobile.model.ModelEntry
import io.ebonyvinyl.ofm.mobile.model.ProbeStatus
import io.ebonyvinyl.ofm.mobile.model.ProviderConfig
import org.json.JSONArray
import org.json.JSONObject

object CatalogEngine {

    private val KILO_REASONING_MANDATORY = listOf(
        Regex("^stepfun/"),
        Regex("^liquid/"),
        Regex("^thinkingmachines/")
    )
    private val KILO_NO_DISABLE_IDS = setOf("kilo-auto/free", "openrouter/free")

    data class LocalCapRule(
        val regex: Regex,
        val displayName: String? = null,
        val vision: Boolean = false,
        val reasoning: Boolean = true,
        val contextWindow: Int = 131072,
        val maxOutput: Int = 32768,
        val efforts: List<String> = emptyList(),
        val effortDefault: String = "high",
        val canDisableThinking: Boolean? = null
    )

    /**
     * Exact per-ID overrides synced with `FREE_ID_OVERRIDES` in `dsh-our-free-model/src/catalog.js` (v2.9.2).
     * Never offer undeclared effort levels (e.g. `minimal`/`medium`/`xhigh` on `deepseek-v4.1-flash-free`),
     * because the OpenCode gateway validates `reasoning_effort` and rejects undeclared values with HTTP 400.
     */
    private val EXACT_FREE_OVERRIDES: Map<String, LocalCapRule> = mapOf(
        "deepseek-v4.1-flash-free" to LocalCapRule(
            regex = Regex("^deepseek-v4\\.1-flash-free$"),
            displayName = "DeepSeek V4.1 Flash",
            vision = true,
            reasoning = true,
            contextWindow = 200000,
            maxOutput = 32000,
            efforts = listOf("disabled", "low", "high", "max"),
            effortDefault = "high",
            canDisableThinking = true
        ),
        "glm-5.3-flash-free" to LocalCapRule(
            regex = Regex("^glm-5\\.3-flash-free$"),
            displayName = "GLM 5.3 Flash",
            vision = true,
            reasoning = true,
            contextWindow = 200000,
            maxOutput = 32000,
            efforts = listOf("low", "high", "max"),
            effortDefault = "high",
            canDisableThinking = false
        ),
        "nemotron-3.5-super-vl-free" to LocalCapRule(
            regex = Regex("^nemotron-3\\.5-super-vl-free$"),
            displayName = "Nemotron 3.5 Super VL",
            vision = true,
            reasoning = true,
            contextWindow = 1048576,
            maxOutput = 131072,
            efforts = listOf("disabled", "minimal", "low", "medium", "high", "xhigh"),
            effortDefault = "high",
            canDisableThinking = true
        ),
        "beam-free" to LocalCapRule(
            regex = Regex("^beam-free$"),
            displayName = "Beam Free",
            vision = false,
            reasoning = true,
            contextWindow = 1048576,
            maxOutput = 131072,
            efforts = listOf("low", "medium", "high", "xhigh", "max"),
            effortDefault = "high",
            canDisableThinking = false
        ),
        "flint-40b-free" to LocalCapRule(
            regex = Regex("^flint-40b-free$"),
            displayName = "Flint 40B Free",
            vision = false,
            reasoning = true,
            contextWindow = 262144,
            maxOutput = 65536,
            efforts = listOf("low", "medium", "high", "xhigh", "max"),
            effortDefault = "high",
            canDisableThinking = false
        ),
        "pulse-alpha-free" to LocalCapRule(
            regex = Regex("^pulse-alpha-free$"),
            displayName = "Pulse Alpha Free",
            vision = true,
            reasoning = true,
            contextWindow = 1048576,
            maxOutput = 131072,
            efforts = listOf("low", "high", "max"),
            effortDefault = "high",
            canDisableThinking = false
        ),
        "crouton-alpha-free" to LocalCapRule(
            regex = Regex("^crouton-alpha-free$"),
            displayName = "Crouton Alpha Free",
            vision = true,
            reasoning = true,
            contextWindow = 1048576,
            maxOutput = 262144,
            efforts = listOf("minimal", "low", "medium", "high", "xhigh", "max"),
            effortDefault = "high",
            canDisableThinking = false
        ),
        "nemotron-3.5-lightning-free" to LocalCapRule(
            regex = Regex("^nemotron-3\\.5-lightning-free$"),
            displayName = "Nemotron 3.5 Lightning",
            vision = false,
            reasoning = true,
            contextWindow = 262144,
            maxOutput = 262144
        ),
        "longcat-2.5-free" to LocalCapRule(
            regex = Regex("^longcat-2\\.5-free$"),
            displayName = "LongCat 2.5",
            vision = false,
            reasoning = true,
            contextWindow = 1048576,
            maxOutput = 262144
        ),
        "big-pickle" to LocalCapRule(
            regex = Regex("^big-pickle$"),
            displayName = "Big Pickle",
            vision = true,
            reasoning = true,
            contextWindow = 262144,
            maxOutput = 131072
        ),
        "hy4-flash-free" to LocalCapRule(
            regex = Regex("^hy4-flash-free$"),
            displayName = "Hy4 Flash",
            vision = true,
            reasoning = true,
            contextWindow = 1048576,
            maxOutput = 65536
        ),
        "iceman-free" to LocalCapRule(
            regex = Regex("^iceman-free$"),
            displayName = "Iceman",
            vision = false,
            reasoning = true,
            contextWindow = 262144,
            maxOutput = 131072
        ),
        "tidepool-alpha-free" to LocalCapRule(
            regex = Regex("^tidepool-alpha-free$"),
            displayName = "Tidepool Alpha",
            vision = false,
            reasoning = true,
            contextWindow = 1048576,
            maxOutput = 131072
        )
    )

    private val LOCAL_CAP_RULES = listOf(
        LocalCapRule(
            Regex("^mimo.*v2\\.[56]", RegexOption.IGNORE_CASE),
            displayName = "MiMo V2.6 Flash",
            vision = true,
            reasoning = true,
            contextWindow = 1048576,
            maxOutput = 131072,
            canDisableThinking = false
        ),
        LocalCapRule(
            Regex("^mimo", RegexOption.IGNORE_CASE),
            vision = true,
            reasoning = true,
            contextWindow = 262144,
            maxOutput = 131072
        ),
        LocalCapRule(
            Regex("^muse.?spark", RegexOption.IGNORE_CASE),
            vision = true,
            reasoning = true,
            contextWindow = 1048576,
            maxOutput = 131072
        ),
        LocalCapRule(
            Regex("kimi-k3", RegexOption.IGNORE_CASE),
            displayName = "Kimi K3",
            vision = true,
            reasoning = true,
            contextWindow = 1048576,
            maxOutput = 131072,
            efforts = listOf("low", "high", "max"),
            effortDefault = "high"
        ),
        LocalCapRule(
            Regex("nemotron", RegexOption.IGNORE_CASE),
            vision = false,
            reasoning = true,
            contextWindow = 128000,
            maxOutput = 32768
        ),
        LocalCapRule(
            Regex("^deepseek", RegexOption.IGNORE_CASE),
            vision = false,
            reasoning = true,
            contextWindow = 128000,
            maxOutput = 64000
        )
    )

    fun starterFreeModels(): List<ModelEntry> {
        val seeds = listOf(
            ModelEntry(
                id = "kilo-auto/free",
                name = "Kilo · Auto Free Router",
                lane = ChannelLane.KILO_FREE,
                providerId = "kilo",
                contextWindow = 200000,
                maxOutput = 32768,
                vision = true,
                reasoning = true,
                efforts = listOf("low", "medium", "high"),
                effortDefault = "high",
                canDisableThinking = false,
                probeStatus = ProbeStatus.AVAILABLE
            ),
            ModelEntry(
                id = "openrouter/free",
                name = "Kilo · OpenRouter Free Router",
                lane = ChannelLane.KILO_FREE,
                providerId = "kilo",
                contextWindow = 200000,
                maxOutput = 32768,
                vision = true,
                reasoning = true,
                efforts = listOf("low", "medium", "high"),
                effortDefault = "high",
                canDisableThinking = false,
                probeStatus = ProbeStatus.AVAILABLE
            ),
            ModelEntry(
                id = "nvidia/nemotron-3.5-lightning:free",
                name = "Kilo · Nemotron 3.5 Lightning",
                lane = ChannelLane.KILO_FREE,
                providerId = "kilo",
                contextWindow = 262144,
                maxOutput = 32768,
                vision = false,
                reasoning = true,
                efforts = listOf("disabled", "low", "medium", "high"),
                effortDefault = "high",
                canDisableThinking = true,
                probeStatus = ProbeStatus.AVAILABLE
            ),
            ModelEntry(
                id = "deepseek-v4.1-flash-free",
                name = "DeepSeek V4.1 Flash",
                lane = ChannelLane.OPENCODE_FREE,
                providerId = "opencode",
                contextWindow = 200000,
                maxOutput = 32000,
                vision = true,
                reasoning = true,
                efforts = listOf("disabled", "low", "high", "max"),
                effortDefault = "high",
                canDisableThinking = true
            ),
            ModelEntry(
                id = "glm-5.3-flash-free",
                name = "GLM 5.3 Flash",
                lane = ChannelLane.OPENCODE_FREE,
                providerId = "opencode",
                contextWindow = 200000,
                maxOutput = 32000,
                vision = true,
                reasoning = true,
                efforts = listOf("low", "high", "max"),
                effortDefault = "high",
                canDisableThinking = false
            ),
            ModelEntry(
                id = "big-pickle",
                name = "Big Pickle",
                lane = ChannelLane.OPENCODE_FREE,
                providerId = "opencode",
                contextWindow = 262144,
                maxOutput = 131072,
                vision = true,
                reasoning = true,
                canDisableThinking = true
            )
        )
        return seeds.map { it.copy(tags = computeTags(it)) }
    }

    /**
     * Strictly matches `isKiloFreeRow` in `dsh-our-free-model/src/catalog.js` (line 933):
     * ONLY rows with `isFree == true` are on Kilo's keyless free pool!
     * Rows that merely end with `:free` or show 0 pricing while `isFree == false` have had
     * their promotional free window ended and answer HTTP 401 (`Free period ended` /
     * `PAID_MODEL_AUTH_REQUIRED`).
     */
    fun parseKiloListing(jsonText: String): List<ModelEntry> {
        val root = JSONObject(jsonText)
        val data = root.optJSONArray("data") ?: return emptyList()
        val seen = HashSet<String>()
        val result = ArrayList<ModelEntry>()

        for (i in 0 until data.length()) {
            val row = data.optJSONObject(i) ?: continue
            val id = row.optString("id", "").trim()
            if (id.isEmpty()) continue
            val isFree = row.optBoolean("isFree", false)
            if (!isFree || !seen.add(id)) continue

            // Skip models explicitly marked deprecated by upstream metadata
            val status = row.optString("status", "").trim()
            if (status.equals("deprecated", ignoreCase = true)) continue

            val topProvider = row.optJSONObject("top_provider")
            val contextWindow = positiveInt(row, "context_length")
                ?: positiveInt(topProvider, "context_length")
                ?: 131072
            val maxOutput = positiveInt(topProvider, "max_completion_tokens")
                ?: positiveInt(row, "max_output")
                ?: 32768

            val arch = row.optJSONObject("architecture")
            val modalities = stringList(arch?.optJSONArray("input_modalities"))
            val vision = modalities.contains("image") || id.contains("-vl", ignoreCase = true)

            val supportedParams = stringList(row.optJSONArray("supported_parameters"))
            val hasReasoningMenu = supportedParams.contains("reasoning")
            val canDisable = !KILO_REASONING_MANDATORY.any { it.containsMatchIn(id) } &&
                id !in KILO_NO_DISABLE_IDS

            val efforts = if (hasReasoningMenu) {
                if (canDisable) listOf("disabled", "low", "medium", "high")
                else listOf("low", "medium", "high")
            } else {
                emptyList()
            }

            val rawName = row.optString("name", "").trim()
            val displayName = formatKiloDisplayName(id, rawName)

            val entry = ModelEntry(
                id = id,
                name = displayName,
                lane = ChannelLane.KILO_FREE,
                providerId = "kilo",
                wire = "chat",
                contextWindow = contextWindow,
                maxOutput = maxOutput,
                vision = vision,
                reasoning = true,
                efforts = efforts,
                effortDefault = "high",
                canDisableThinking = canDisable,
                probeStatus = ProbeStatus.AVAILABLE
            )
            result.add(entry.copy(tags = computeTags(entry)))
        }
        return result
    }

    fun parseOpenCodeListing(jsonText: String): List<ModelEntry> {
        val root = JSONObject(jsonText)
        val data = root.optJSONArray("data") ?: return emptyList()
        val seen = HashSet<String>()
        val result = ArrayList<ModelEntry>()

        for (i in 0 until data.length()) {
            val item = data.opt(i)
            val row = item as? JSONObject
            val rawId = when (item) {
                is String -> item
                is JSONObject -> item.optString("id", "")
                else -> ""
            }.trim()
            if (rawId.isEmpty() || !OpenCodeWire.isFreeLaneModelId(rawId)) continue
            if (row?.optString("status", "")?.trim()?.equals("deprecated", ignoreCase = true) == true) continue

            val base = OpenCodeWire.baseModelId(rawId)
            if (!seen.add(base)) continue

            val rule = EXACT_FREE_OVERRIDES[base]
                ?: LOCAL_CAP_RULES.firstOrNull { it.regex.containsMatchIn(base) }
            val wireContext = positiveInt(row, "context_length") ?: positiveInt(row, "context_window")
            val wireOutput = positiveInt(row, "max_output")
            val wireEfforts = stringList(row?.optJSONArray("reasoning_efforts"))
            val modalities = stringList(
                row?.optJSONObject("modalities")?.optJSONArray("input")
                    ?: row?.optJSONObject("metadata")?.optJSONArray("input_modalities")
            )

            val contextWindow = when {
                base == "deepseek-v4.1-flash-free" || base == "glm-5.3-flash-free" ->
                    minOf(rule?.contextWindow ?: 200000, wireContext ?: (rule?.contextWindow ?: 200000))
                wireContext != null && rule != null -> maxOf(wireContext, rule.contextWindow)
                wireContext != null -> wireContext
                rule != null -> rule.contextWindow
                else -> 131072
            }
            val maxOutput = when {
                base == "deepseek-v4.1-flash-free" || base == "glm-5.3-flash-free" ->
                    minOf(rule?.maxOutput ?: 32000, wireOutput ?: (rule?.maxOutput ?: 32000))
                wireOutput != null && rule != null -> maxOf(wireOutput, rule.maxOutput)
                wireOutput != null -> wireOutput
                rule != null -> rule.maxOutput
                else -> 32768
            }

            val efforts = when {
                rule != null && rule.efforts.isNotEmpty() -> rule.efforts
                wireEfforts.isNotEmpty() -> wireEfforts.map { if (it == "none") "disabled" else it }
                else -> emptyList()
            }
            val vision = modalities.contains("image") ||
                (rule?.vision == true) ||
                Regex("(?:^|[-_])vl(?:$|[-_.])", RegexOption.IGNORE_CASE).containsMatchIn(base)

            val canDisable = when {
                efforts.isNotEmpty() -> efforts.contains("disabled")
                rule?.canDisableThinking != null -> rule.canDisableThinking
                else -> true
            }

            val name = rule?.displayName ?: prettifyModelId(base)
            val entry = ModelEntry(
                id = base,
                name = name,
                lane = ChannelLane.OPENCODE_FREE,
                providerId = "opencode",
                wire = OpenCodeWire.wireFor(base),
                contextWindow = contextWindow,
                maxOutput = maxOutput,
                vision = vision,
                reasoning = row?.optBoolean("reasoning", rule?.reasoning ?: true) ?: true,
                efforts = efforts,
                effortDefault = rule?.effortDefault ?: "high",
                canDisableThinking = canDisable
            )
            result.add(entry.copy(tags = computeTags(entry)))
        }
        return result
    }

    fun parseProvidersRegistry(jsonText: String): List<ProviderConfig> {
        val arr = JSONArray(jsonText)
        val providers = ArrayList<ProviderConfig>(arr.length())
        for (i in 0 until arr.length()) {
            val obj = arr.optJSONObject(i) ?: continue
            val id = obj.optString("id", "").trim()
            val name = obj.optString("name", id).trim()
            if (id.isEmpty()) continue
            val baseUrl = if (obj.isNull("baseUrl")) "" else obj.optString("baseUrl", "").trim()
            val format = obj.optString("format", "openai-chat").trim().ifEmpty { "openai-chat" }
            val website = obj.optString("website", "").trim()
            val authUrl = obj.optJSONObject("auth")?.optString("url", "")?.trim().orEmpty()
            val notes = obj.optString("notes", "").trim()

            val seeds = ArrayList<AggregateModelSeed>()
            val modelsArr = obj.optJSONArray("models") ?: JSONArray()
            for (j in 0 until modelsArr.length()) {
                val m = modelsArr.optJSONObject(j) ?: continue
                val mId = m.optString("id", "").trim()
                if (mId.isEmpty()) continue
                seeds.add(
                    AggregateModelSeed(
                        id = mId,
                        name = m.optString("name", mId).trim().ifEmpty { mId },
                        contextWindow = positiveInt(m, "contextWindow"),
                        vision = if (m.isNull("vision")) null else m.optBoolean("vision"),
                        reasoning = if (m.isNull("reasoning")) null else m.optBoolean("reasoning")
                    )
                )
            }
            providers.add(
                ProviderConfig(
                    id = id,
                    name = name,
                    baseUrl = baseUrl,
                    format = format,
                    website = website,
                    authUrl = authUrl,
                    notes = notes,
                    seedModels = seeds
                )
            )
        }
        return providers
    }

    fun buildAggregateModels(providers: List<ProviderConfig>): List<ModelEntry> {
        val rows = ArrayList<ModelEntry>()
        for (provider in providers) {
            if (!provider.enabled || provider.apiKey.isBlank() || provider.effectiveBaseUrl.isBlank()) continue
            val wire = if (provider.format == "anthropic-messages") "messages" else "chat"
            val seedById = provider.seedModels.associateBy { it.id }
            val allIds = LinkedHashSet<String>().apply {
                provider.discoveredModelIds.forEach { add(it) }
                provider.seedModels.forEach { add(it.id) }
            }
            for (rawModelId in allIds) {
                val seed = seedById[rawModelId]
                val compositeId = "${provider.id}/$rawModelId"
                val entry = ModelEntry(
                    id = compositeId,
                    name = "${provider.name} · ${seed?.name ?: rawModelId}",
                    lane = ChannelLane.AGGREGATE,
                    providerId = provider.id,
                    wire = wire,
                    contextWindow = seed?.contextWindow ?: 131072,
                    maxOutput = 32768,
                    vision = seed?.vision ?: rawModelId.contains("vl", ignoreCase = true),
                    reasoning = seed?.reasoning ?: false,
                    probeStatus = ProbeStatus.AVAILABLE
                )
                rows.add(entry.copy(tags = computeTags(entry)))
            }
        }
        return rows
    }

    fun buildComboModels(combos: List<FallbackCombo>, availableById: Map<String, ModelEntry>): List<ModelEntry> {
        return combos.filter { it.enabled && it.name.isNotBlank() && it.modelIds.isNotEmpty() }.mapNotNull { combo ->
            val resolved = combo.modelIds.mapNotNull { availableById[it] }
            if (resolved.isEmpty()) return@mapNotNull null
            val minContext = resolved.minOfOrNull { it.contextWindow } ?: 131072
            val minOutput = resolved.minOfOrNull { it.maxOutput } ?: 32768
            val anyVision = resolved.any { it.vision }
            ModelEntry(
                id = combo.comboModelId,
                name = "Combo · ${combo.name.trim()} (${resolved.size})",
                lane = ChannelLane.COMBO,
                providerId = "combo",
                wire = "chat",
                contextWindow = minContext,
                maxOutput = minOutput,
                vision = anyVision,
                reasoning = resolved.any { it.reasoning },
                probeStatus = ProbeStatus.AVAILABLE,
                tags = listOf("fallback-chain")
            )
        }
    }

    fun computeTags(entry: ModelEntry): List<String> {
        val tags = ArrayList<String>()
        if (entry.contextWindow >= 200_000) tags.add("long-context")
        if (entry.vision) tags.add("vision")
        if (entry.reasoning) tags.add("reasoning")
        if (entry.efforts.size >= 4) tags.add("thinking-levels")
        if (entry.maxOutput >= 65_536) tags.add("long-output")
        return tags
    }

    private fun formatKiloDisplayName(id: String, rawName: String): String {
        val cleaned = rawName
            .replace(Regex("^[^:]{1,40}:\\s+"), "")
            .replace(Regex("\\s*\\(free\\)\\s*$", RegexOption.IGNORE_CASE), "")
            .trim()
        val label = cleaned.ifEmpty { prettifyModelId(id.removeSuffix(":free")) }
        return "Kilo · $label"
    }

    private fun prettifyModelId(id: String): String {
        val bare = id.substringAfterLast('/').removeSuffix("-free").removeSuffix(":free")
        return bare.split(Regex("[-_.]+"))
            .filter { it.isNotBlank() }
            .joinToString(" ") { word ->
                if (word.first().isDigit() || word.uppercase() == word) word
                else word.replaceFirstChar { it.uppercase() }
            }
    }

    private fun positiveInt(obj: JSONObject?, key: String): Int? {
        if (obj == null || !obj.has(key) || obj.isNull(key)) return null
        val v = obj.optInt(key, -1)
        return if (v > 0) v else null
    }

    private fun stringList(arr: JSONArray?): List<String> {
        if (arr == null) return emptyList()
        val out = ArrayList<String>(arr.length())
        for (i in 0 until arr.length()) {
            val v = arr.optString(i, "").trim()
            if (v.isNotEmpty()) out.add(v)
        }
        return out
    }
}
