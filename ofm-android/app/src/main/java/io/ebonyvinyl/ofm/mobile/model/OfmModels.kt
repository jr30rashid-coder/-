package io.ebonyvinyl.ofm.mobile.model

import java.util.UUID

enum class ChannelLane(val wireKey: String) {
    KILO_FREE("kilo"),
    OPENCODE_FREE("anonymous"),
    AGGREGATE("aggregate"),
    EXTENSION("extension"),
    COMBO("combo")
}

enum class ProbeStatus {
    UNKNOWN,
    AVAILABLE,
    THROTTLED,
    REGION_BLOCKED,
    UNAVAILABLE
}

data class ModelEntry(
    val id: String,
    val name: String,
    val lane: ChannelLane,
    val providerId: String = "",
    val wire: String = "chat",
    val contextWindow: Int = 131072,
    val maxOutput: Int = 32768,
    val vision: Boolean = false,
    val reasoning: Boolean = true,
    val efforts: List<String> = emptyList(),
    val effortDefault: String = "high",
    val canDisableThinking: Boolean = true,
    val probeStatus: ProbeStatus = ProbeStatus.UNKNOWN,
    val latencyMs: Long? = null,
    val ttftMs: Long? = null,
    val probeDetail: String? = null,
    val tags: List<String> = emptyList()
)

data class ChatAttachment(
    val id: String = UUID.randomUUID().toString(),
    val kind: String, // "image" or "file"
    val name: String,
    val mimeType: String,
    val sizeBytes: Int = 0,
    val base64Data: String = "",
    val textContent: String = ""
)

data class ChatMessage(
    val id: String = UUID.randomUUID().toString(),
    val role: String, // "user", "assistant", "system"
    val content: String,
    val attachments: List<ChatAttachment> = emptyList(),
    val reasoning: String = "",
    val modelId: String = "",
    val lane: String = "",
    val switchedFromModelId: String? = null,
    val timestamp: Long = System.currentTimeMillis(),
    val inputTokens: Int = 0,
    val outputTokens: Int = 0,
    val reasoningTokens: Int = 0,
    val ttftMs: Long? = null,
    val tokensPerSec: Double? = null,
    val recovered: Boolean = false,
    val isStreaming: Boolean = false,
    val error: String? = null
)

data class ChatConversation(
    val id: String = UUID.randomUUID().toString(),
    val title: String,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
    val systemPrompt: String = "",
    val selectedModelId: String = "",
    val effort: String = "auto",
    val messages: List<ChatMessage> = emptyList()
)

data class FallbackCombo(
    val id: String = UUID.randomUUID().toString(),
    val name: String,
    val modelIds: List<String>,
    val enabled: Boolean = true
) {
    val comboModelId: String get() = "combo:${name.trim()}"
}

data class AggregateModelSeed(
    val id: String,
    val name: String,
    val contextWindow: Int?,
    val vision: Boolean?,
    val reasoning: Boolean?
)

data class ProviderConfig(
    val id: String,
    val name: String,
    val baseUrl: String,
    val customBaseUrl: String = "",
    val apiKey: String = "",
    val enabled: Boolean = false,
    val format: String = "openai-chat", // "openai-chat" or "anthropic-messages"
    val website: String = "",
    val authUrl: String = "",
    val notes: String = "",
    val seedModels: List<AggregateModelSeed> = emptyList(),
    val discoveredModelIds: List<String> = emptyList()
) {
    val effectiveBaseUrl: String
        get() = (customBaseUrl.ifBlank { baseUrl }).trim().trimEnd('/')
}

data class OfmExtensionConfigField(
    val key: String,
    val type: String, // "text", "number", "boolean"
    val label: String,
    val description: String = "",
    val defaultValue: String = ""
)

data class OfmExtensionEntry(
    val id: String,
    val name: String,
    val arabicTitle: String,
    val arabicDescription: String,
    val version: String,
    val kind: String, // "builtin", "enhancement", "channel"
    val description: String,
    val author: String = "OFM Extensions",
    val sha256: String = "",
    val builtIn: Boolean = false,
    val installed: Boolean = false,
    val enabled: Boolean = false,
    val configFields: List<OfmExtensionConfigField> = emptyList(),
    val secretKeys: List<String> = emptyList(),
    val configValues: Map<String, String> = emptyMap(),
    val secretValues: Map<String, String> = emptyMap(),
    val seedModels: List<AggregateModelSeed> = emptyList(),
    val defaultWire: String = "chat",
    val defaultBaseUrl: String = "",
    val networkOrigins: List<String> = emptyList(),
    val sourceOrigin: String = "marketplace", // "builtin", "v293-native", "marketplace", "imported-tgz"
    val schemaVersion: Int = 1,
    val supportsDeviceAuth: Boolean = false
) {
    fun effectiveConfig(key: String): String {
        val saved = configValues[key]
        if (!saved.isNullOrEmpty()) return saved
        return configFields.firstOrNull { it.key == key }?.defaultValue.orEmpty()
    }
}

data class ImportedTgzReceipt(
    val packageName: String = "@ebony-vinyl/dsh-our-free-model",
    val packageVersion: String = "2.9.3",
    val bundleDigest: String = "",
    val packageCount: Int = 0,
    val sourceFileName: String = "ebony-vinyl-dsh-our-free-model-2.9.3.tgz",
    val importedAtMs: Long = 0L,
    val builtInPreloaded: Boolean = true
)

data class UsageRecord(
    val id: String = UUID.randomUUID().toString(),
    val timestamp: Long = System.currentTimeMillis(),
    val modelId: String,
    val lane: String,
    val success: Boolean,
    val recovered: Boolean = false,
    val durationMs: Long = 0L,
    val ttftMs: Long? = null,
    val inputTokens: Int = 0,
    val outputTokens: Int = 0,
    val reasoningTokens: Int = 0,
    val errorSummary: String? = null
)

data class AppSettings(
    val language: String = "ar", // "ar" or "en"
    val themeMode: String = "dark", // "system", "dark", "light"
    val autoFailoverEnabled: Boolean = true,
    val streamRecoveryEnabled: Boolean = true,
    val tokenSaverEnabled: Boolean = true,
    val tokenSaverConcisePrompt: Boolean = false,
    val maxOutputTokens: Int = 16384,
    val kiloBaseUrl: String = "https://ai-gateway.kilo.ai/api/v1",
    val opencodeBaseUrl: String = "https://opencode.ai",
    val proxyUrl: String = "",
    val gatewayPort: Int = 18900,
    val gatewayKey: String = "",
    val lanRelayEnabled: Boolean = false,
    val lanPort: Int = 18901,
    val lanKey: String = "",
    /** "off" | "tasks" (only while a reply streams) | "always" (also while the local gateway runs). */
    val keepAliveMode: String = "tasks",
    val favoriteModelIds: Set<String> = emptySet()
)

sealed interface StreamEvent {
    data class ReasoningDelta(val text: String) : StreamEvent
    data class ContentDelta(val text: String) : StreamEvent
    data class ToolCallDelta(
        val index: Int,
        val id: String?,
        val name: String?,
        val argumentsDelta: String?
    ) : StreamEvent
    data class Usage(
        val inputTokens: Int,
        val outputTokens: Int,
        val reasoningTokens: Int
    ) : StreamEvent
    data class Completed(val finishReason: String, val recovered: Boolean = false) : StreamEvent
}

class UpstreamException(
    override val message: String,
    val code: String,
    val status: Int? = null,
    val retryAfterMs: Long? = null
) : Exception(message)
