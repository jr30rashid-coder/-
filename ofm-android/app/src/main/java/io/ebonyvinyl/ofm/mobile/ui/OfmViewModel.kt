package io.ebonyvinyl.ofm.mobile.ui

import android.app.Application
import android.content.Intent
import android.os.Build
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import io.ebonyvinyl.ofm.mobile.data.OfmLocalStore
import io.ebonyvinyl.ofm.mobile.engine.CatalogEngine
import io.ebonyvinyl.ofm.mobile.engine.OfmTransportEngine
import io.ebonyvinyl.ofm.mobile.gateway.GatewayForegroundService
import io.ebonyvinyl.ofm.mobile.gateway.GatewayServiceBridge
import io.ebonyvinyl.ofm.mobile.gateway.LocalGatewayServer
import io.ebonyvinyl.ofm.mobile.model.AppSettings
import io.ebonyvinyl.ofm.mobile.model.ChannelLane
import io.ebonyvinyl.ofm.mobile.model.ChatConversation
import io.ebonyvinyl.ofm.mobile.model.ChatMessage
import io.ebonyvinyl.ofm.mobile.model.FallbackCombo
import io.ebonyvinyl.ofm.mobile.model.ModelEntry
import io.ebonyvinyl.ofm.mobile.model.ProviderConfig
import io.ebonyvinyl.ofm.mobile.model.StreamEvent
import io.ebonyvinyl.ofm.mobile.model.UsageRecord
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class OfmUiState(
    val settings: AppSettings = AppSettings(),
    val freeModels: List<ModelEntry> = emptyList(),
    val allModels: List<ModelEntry> = emptyList(),
    val providers: List<ProviderConfig> = emptyList(),
    val combos: List<FallbackCombo> = emptyList(),
    val conversations: List<ChatConversation> = emptyList(),
    val activeConversationId: String = "",
    val usageRecords: List<UsageRecord> = emptyList(),
    val isRefreshingCatalog: Boolean = false,
    val catalogStatusBanner: String? = null,
    val probingModelIds: Set<String> = emptySet(),
    val isStreamingChat: Boolean = false,
    val gatewayRunning: Boolean = false,
    val gatewayBoundPort: Int? = null,
    val gatewayLanPort: Int? = null,
    val gatewayError: String? = null,
    val lanAddresses: List<String> = emptyList()
) {
    val activeConversation: ChatConversation?
        get() = conversations.firstOrNull { it.id == activeConversationId } ?: conversations.firstOrNull()
}

class OfmViewModel(application: Application) : AndroidViewModel(application) {

    private val store = OfmLocalStore(application)
    private val builtInProviderIds: Set<String>
    private val transport: OfmTransportEngine
    private val gatewayServer: LocalGatewayServer

    private val _uiState = MutableStateFlow(OfmUiState())
    val uiState: StateFlow<OfmUiState> = _uiState.asStateFlow()

    private var activeChatJob: Job? = null

    init {
        val officialPrompt = runCatching { store.loadAssetText("ofm_official_prompt_v2.txt") }.getOrDefault("")
        val officialTools = runCatching { store.loadAssetText("ofm_official_tools_v2.json") }.getOrDefault("{}")
        transport = OfmTransportEngine(officialPrompt, officialTools)

        val initialSettings = store.loadSettings()
        val initialProviders = store.loadProviders()
        builtInProviderIds = CatalogEngine.parseProvidersRegistry(
            runCatching { store.loadAssetText("providers_registry.json") }.getOrDefault("[]")
        ).map { it.id }.toSet()

        val initialCombos = store.loadCombos()
        val cachedFree = store.loadCachedFreeModels()
        val initialUsage = store.loadUsageRecords()
        var initialConversations = store.loadConversations()

        val mergedModels = mergeAllModels(cachedFree, initialProviders, initialCombos)
        val defaultModelId = mergedModels.firstOrNull { it.lane == ChannelLane.COMBO }?.id
            ?: mergedModels.firstOrNull()?.id.orEmpty()

        if (initialConversations.isEmpty()) {
            val welcome = ChatConversation(
                title = if (initialSettings.language == "ar") "محادثة جديدة" else "New Chat",
                selectedModelId = defaultModelId
            )
            initialConversations = listOf(welcome)
            store.saveConversations(initialConversations)
        }

        _uiState.value = OfmUiState(
            settings = initialSettings,
            freeModels = cachedFree,
            allModels = mergedModels,
            providers = initialProviders,
            combos = initialCombos,
            conversations = initialConversations,
            activeConversationId = initialConversations.first().id,
            usageRecords = initialUsage,
            lanAddresses = LocalGatewayServer.detectLocalIpv4Addresses()
        )

        gatewayServer = LocalGatewayServer(
            transport = transport,
            snapshotProvider = {
                val s = _uiState.value
                LocalGatewayServer.GatewayRuntimeSnapshot(
                    settings = s.settings,
                    models = s.allModels,
                    combos = s.combos,
                    providersById = s.providers.associateBy { it.id }
                )
            },
            onUsageRecorded = { record -> appendUsageRecord(record) }
        )

        GatewayServiceBridge.onStopRequestedFromNotification = {
            stopGateway()
        }

        // Refresh upstream free rosters automatically on startup
        refreshCatalog()
    }

    private fun mergeAllModels(
        freeModels: List<ModelEntry>,
        providers: List<ProviderConfig>,
        combos: List<FallbackCombo>
    ): List<ModelEntry> {
        val aggregate = CatalogEngine.buildAggregateModels(providers)
        val concrete = freeModels + aggregate
        val byId = concrete.associateBy { it.id }
        val comboEntries = CatalogEngine.buildComboModels(combos, byId)
        return comboEntries + concrete
    }

    fun refreshCatalog() {
        if (_uiState.value.isRefreshingCatalog) return
        viewModelScope.launch {
            _uiState.update { it.copy(isRefreshingCatalog = true, catalogStatusBanner = null) }
            val currentSettings = _uiState.value.settings
            val previousById = _uiState.value.freeModels.associateBy { it.id }

            val kiloResult = runCatching { transport.fetchKiloModels(currentSettings) }
            val openCodeResult = runCatching { transport.fetchOpenCodeModels(currentSettings) }

            val freshKilo = kiloResult.getOrElse {
                _uiState.value.freeModels.filter { m -> m.lane == ChannelLane.KILO_FREE }
            }
            val freshOpenCode = openCodeResult.getOrElse {
                _uiState.value.freeModels.filter { m -> m.lane == ChannelLane.OPENCODE_FREE }
            }

            val combined = (freshKilo + freshOpenCode).map { fresh ->
                val prev = previousById[fresh.id]
                if (prev != null && prev.latencyMs != null) {
                    fresh.copy(
                        probeStatus = prev.probeStatus,
                        latencyMs = prev.latencyMs,
                        ttftMs = prev.ttftMs
                    )
                } else {
                    fresh
                }
            }.ifEmpty { CatalogEngine.starterFreeModels() }

            store.saveCachedFreeModels(combined)

            val statusMsg = buildString {
                val isAr = currentSettings.language == "ar"
                if (kiloResult.isSuccess || openCodeResult.isSuccess) {
                    val kCount = freshKilo.size
                    val oCount = freshOpenCode.size
                    append(
                        if (isAr) "تم تحديث القائمة: $kCount نموذج Kilo + $oCount نموذج OpenCode"
                        else "Updated roster: $kCount Kilo + $oCount OpenCode free models"
                    )
                } else {
                    val err = kiloResult.exceptionOrNull()?.message ?: openCodeResult.exceptionOrNull()?.message ?: ""
                    append(
                        if (isAr) "تعذر الاتصال بالمصدر، تُعرض القائمة المحفوظة ($err)"
                        else "Offline/unreachable, using cached roster ($err)"
                    )
                }
            }

            _uiState.update { state ->
                val all = mergeAllModels(combined, state.providers, state.combos)
                state.copy(
                    freeModels = combined,
                    allModels = all,
                    isRefreshingCatalog = false,
                    catalogStatusBanner = statusMsg,
                    lanAddresses = LocalGatewayServer.detectLocalIpv4Addresses()
                )
            }
        }
    }

    fun probeSingleModel(modelId: String) {
        val state = _uiState.value
        val model = state.allModels.firstOrNull { it.id == modelId } ?: return
        if (model.id in state.probingModelIds) return

        viewModelScope.launch {
            _uiState.update { it.copy(probingModelIds = it.probingModelIds + model.id) }
            val result = transport.probeModel(
                model = model,
                providersById = _uiState.value.providers.associateBy { it.id },
                settings = _uiState.value.settings
            )
            _uiState.update { cur ->
                val updatedFree = cur.freeModels.map { m ->
                    if (m.id == model.id) {
                        m.copy(
                            probeStatus = result.status,
                            latencyMs = result.latencyMs,
                            ttftMs = result.ttftMs,
                            probeDetail = result.detail
                        )
                    } else m
                }
                store.saveCachedFreeModels(updatedFree)
                cur.copy(
                    freeModels = updatedFree,
                    allModels = mergeAllModels(updatedFree, cur.providers, cur.combos),
                    probingModelIds = cur.probingModelIds - model.id
                )
            }
        }
    }

    fun createNewConversation(initialModelId: String? = null) {
        val state = _uiState.value
        val fallbackModel = initialModelId
            ?: state.activeConversation?.selectedModelId?.takeIf { it.isNotBlank() }
            ?: state.allModels.firstOrNull()?.id.orEmpty()
        val conv = ChatConversation(
            title = if (state.settings.language == "ar") "محادثة جديدة" else "New Chat",
            selectedModelId = fallbackModel
        )
        val updated = listOf(conv) + state.conversations
        store.saveConversations(updated)
        _uiState.update { it.copy(conversations = updated, activeConversationId = conv.id) }
    }

    fun selectConversation(conversationId: String) {
        _uiState.update { it.copy(activeConversationId = conversationId) }
    }

    fun deleteConversation(conversationId: String) {
        val remaining = _uiState.value.conversations.filterNot { it.id == conversationId }
        if (remaining.isEmpty()) {
            createNewConversation()
            val fresh = _uiState.value.conversations.filterNot { it.id == conversationId }
            store.saveConversations(fresh)
            _uiState.update { it.copy(conversations = fresh, activeConversationId = fresh.first().id) }
        } else {
            store.saveConversations(remaining)
            val nextActive = if (_uiState.value.activeConversationId == conversationId) {
                remaining.first().id
            } else {
                _uiState.value.activeConversationId
            }
            _uiState.update { it.copy(conversations = remaining, activeConversationId = nextActive) }
        }
    }

    fun updateActiveConversationModel(modelId: String) {
        updateConversation(_uiState.value.activeConversationId) {
            it.copy(selectedModelId = modelId, effort = "auto")
        }
    }

    fun updateActiveConversationEffort(effort: String) {
        updateConversation(_uiState.value.activeConversationId) {
            it.copy(effort = effort)
        }
    }

    fun updateActiveSystemPrompt(prompt: String) {
        updateConversation(_uiState.value.activeConversationId) {
            it.copy(systemPrompt = prompt)
        }
    }

    fun stopActiveGeneration() {
        activeChatJob?.cancel()
        activeChatJob = null
        _uiState.update { it.copy(isStreamingChat = false) }
    }

    fun sendUserMessage(promptText: String) {
        val cleanText = promptText.trim()
        if (cleanText.isEmpty() || _uiState.value.isStreamingChat) return

        val state = _uiState.value
        val activeConv = state.activeConversation ?: return
        val byId = state.allModels.associateBy { it.id }
        val targetModel = byId[activeConv.selectedModelId]
            ?: state.allModels.firstOrNull()
            ?: return

        val userMsg = ChatMessage(role = "user", content = cleanText)
        val placeholderAssistant = ChatMessage(
            role = "assistant",
            content = "",
            modelId = targetModel.id,
            lane = targetModel.lane.wireKey,
            isStreaming = true
        )

        val autoTitle = if (activeConv.messages.isEmpty()) {
            cleanText.lineSequence().firstOrNull()?.take(38)?.trim().orEmpty().ifEmpty { activeConv.title }
        } else {
            activeConv.title
        }

        val historyBeforeAssistant = activeConv.messages + userMsg
        updateConversation(activeConv.id) {
            it.copy(
                title = autoTitle,
                updatedAt = System.currentTimeMillis(),
                selectedModelId = targetModel.id,
                messages = historyBeforeAssistant + placeholderAssistant
            )
        }

        activeChatJob = viewModelScope.launch {
            _uiState.update { it.copy(isStreamingChat = true) }
            val turnStartMs = System.currentTimeMillis()
            var firstTokenAtMs: Long? = null
            var firstContentAtMs: Long? = null
            val reasoningBuilder = StringBuilder()
            val contentBuilder = StringBuilder()
            var actualServedModel = targetModel
            var inTok = 0
            var outTok = 0
            var reasonTok = 0
            var wasRecovered = false

            try {
                transport.streamConversation(
                    targetModel = targetModel,
                    conversationId = activeConv.id,
                    systemPrompt = activeConv.systemPrompt,
                    messages = historyBeforeAssistant,
                    effort = activeConv.effort,
                    allModelsById = _uiState.value.allModels.associateBy { it.id },
                    combos = _uiState.value.combos,
                    providersById = _uiState.value.providers.associateBy { it.id },
                    settings = _uiState.value.settings,
                    onChosenModel = { chosen -> actualServedModel = chosen }
                ) { ev ->
                    when (ev) {
                        is StreamEvent.ReasoningDelta -> {
                            if (firstTokenAtMs == null) firstTokenAtMs = System.currentTimeMillis()
                            reasoningBuilder.append(ev.text)
                            patchStreamingMessage(
                                convId = activeConv.id,
                                msgId = placeholderAssistant.id,
                                content = contentBuilder.toString(),
                                reasoning = reasoningBuilder.toString(),
                                modelId = actualServedModel.id,
                                lane = actualServedModel.lane.wireKey,
                                ttftMs = firstTokenAtMs?.minus(turnStartMs),
                                isStreaming = true
                            )
                        }
                        is StreamEvent.ContentDelta -> {
                            val now = System.currentTimeMillis()
                            if (firstTokenAtMs == null) firstTokenAtMs = now
                            if (firstContentAtMs == null) firstContentAtMs = now
                            contentBuilder.append(ev.text)
                            patchStreamingMessage(
                                convId = activeConv.id,
                                msgId = placeholderAssistant.id,
                                content = contentBuilder.toString(),
                                reasoning = reasoningBuilder.toString(),
                                modelId = actualServedModel.id,
                                lane = actualServedModel.lane.wireKey,
                                ttftMs = firstTokenAtMs?.minus(turnStartMs),
                                isStreaming = true
                            )
                        }
                        is StreamEvent.Usage -> {
                            inTok = ev.inputTokens
                            outTok = ev.outputTokens
                            reasonTok = ev.reasoningTokens
                        }
                        is StreamEvent.Completed -> {
                            wasRecovered = ev.recovered
                        }
                        else -> Unit
                    }
                }

                val finishedAt = System.currentTimeMillis()
                val decodeWindowSec = firstContentAtMs?.let { (finishedAt - it) / 1000.0 } ?: 0.0
                val visibleOutTokens = (outTok - reasonTok).takeIf { it > 0 }
                    ?: (contentBuilder.length / 4).coerceAtLeast(1)
                val tokPerSec = if (decodeWindowSec >= 0.25 && visibleOutTokens > 2) {
                    (visibleOutTokens / decodeWindowSec).takeIf { it in 0.5..800.0 }
                } else null

                finalizeAssistantMessage(
                    convId = activeConv.id,
                    msgId = placeholderAssistant.id,
                    content = contentBuilder.toString(),
                    reasoning = reasoningBuilder.toString(),
                    modelId = actualServedModel.id,
                    lane = actualServedModel.lane.wireKey,
                    inTok = inTok,
                    outTok = if (outTok > 0) outTok else visibleOutTokens,
                    reasonTok = reasonTok,
                    ttftMs = firstTokenAtMs?.minus(turnStartMs),
                    tokPerSec = tokPerSec,
                    recovered = wasRecovered,
                    error = null
                )

                appendUsageRecord(
                    UsageRecord(
                        modelId = actualServedModel.id,
                        lane = actualServedModel.lane.wireKey,
                        success = true,
                        recovered = wasRecovered,
                        durationMs = finishedAt - turnStartMs,
                        ttftMs = firstTokenAtMs?.minus(turnStartMs),
                        inputTokens = inTok,
                        outputTokens = if (outTok > 0) outTok else visibleOutTokens,
                        reasoningTokens = reasonTok
                    )
                )
            } catch (_: CancellationException) {
                finalizeAssistantMessage(
                    convId = activeConv.id,
                    msgId = placeholderAssistant.id,
                    content = contentBuilder.toString(),
                    reasoning = reasoningBuilder.toString(),
                    modelId = actualServedModel.id,
                    lane = actualServedModel.lane.wireKey,
                    inTok = inTok,
                    outTok = outTok,
                    reasonTok = reasonTok,
                    ttftMs = firstTokenAtMs?.minus(turnStartMs),
                    tokPerSec = null,
                    recovered = false,
                    error = if (_uiState.value.settings.language == "ar") "تم إيقاف التوليد" else "Generation stopped"
                )
            } catch (e: Exception) {
                val errMsg = e.message ?: "Request failed"
                finalizeAssistantMessage(
                    convId = activeConv.id,
                    msgId = placeholderAssistant.id,
                    content = contentBuilder.toString(),
                    reasoning = reasoningBuilder.toString(),
                    modelId = actualServedModel.id,
                    lane = actualServedModel.lane.wireKey,
                    inTok = inTok,
                    outTok = outTok,
                    reasonTok = reasonTok,
                    ttftMs = firstTokenAtMs?.minus(turnStartMs),
                    tokPerSec = null,
                    recovered = false,
                    error = errMsg
                )
                appendUsageRecord(
                    UsageRecord(
                        modelId = actualServedModel.id,
                        lane = actualServedModel.lane.wireKey,
                        success = false,
                        durationMs = System.currentTimeMillis() - turnStartMs,
                        ttftMs = firstTokenAtMs?.minus(turnStartMs),
                        errorSummary = errMsg.take(180)
                    )
                )
            } finally {
                _uiState.update { it.copy(isStreamingChat = false) }
            }
        }
    }

    private fun patchStreamingMessage(
        convId: String,
        msgId: String,
        content: String,
        reasoning: String,
        modelId: String,
        lane: String,
        ttftMs: Long?,
        isStreaming: Boolean
    ) {
        _uiState.update { cur ->
            val updatedConvs = cur.conversations.map { conv ->
                if (conv.id != convId) conv else {
                    conv.copy(
                        messages = conv.messages.map { m ->
                            if (m.id != msgId) m else m.copy(
                                content = content,
                                reasoning = reasoning,
                                modelId = modelId,
                                lane = lane,
                                ttftMs = ttftMs,
                                isStreaming = isStreaming
                            )
                        }
                    )
                }
            }
            cur.copy(conversations = updatedConvs)
        }
    }

    private fun finalizeAssistantMessage(
        convId: String,
        msgId: String,
        content: String,
        reasoning: String,
        modelId: String,
        lane: String,
        inTok: Int,
        outTok: Int,
        reasonTok: Int,
        ttftMs: Long?,
        tokPerSec: Double?,
        recovered: Boolean,
        error: String?
    ) {
        updateConversation(convId) { conv ->
            conv.copy(
                updatedAt = System.currentTimeMillis(),
                messages = conv.messages.map { m ->
                    if (m.id != msgId) m else m.copy(
                        content = content,
                        reasoning = reasoning,
                        modelId = modelId,
                        lane = lane,
                        inputTokens = inTok,
                        outputTokens = outTok,
                        reasoningTokens = reasonTok,
                        ttftMs = ttftMs,
                        tokensPerSec = tokPerSec,
                        recovered = recovered,
                        isStreaming = false,
                        error = error
                    )
                }
            )
        }
    }

    private fun updateConversation(convId: String, transform: (ChatConversation) -> ChatConversation) {
        _uiState.update { cur ->
            val next = cur.conversations.map { if (it.id == convId) transform(it) else it }
            store.saveConversations(next)
            cur.copy(conversations = next)
        }
    }

    fun toggleFavoriteModel(modelId: String) {
        val cur = _uiState.value.settings
        val nextFavs = if (modelId in cur.favoriteModelIds) {
            cur.favoriteModelIds - modelId
        } else {
            cur.favoriteModelIds + modelId
        }
        updateSettings(cur.copy(favoriteModelIds = nextFavs))
    }

    fun saveProviderConfig(
        providerId: String,
        apiKey: String,
        customBaseUrl: String,
        enabled: Boolean
    ) {
        _uiState.update { cur ->
            val updatedProviders = cur.providers.map { p ->
                if (p.id != providerId) p else p.copy(
                    apiKey = apiKey.trim(),
                    customBaseUrl = customBaseUrl.trim(),
                    enabled = enabled && apiKey.isNotBlank()
                )
            }
            store.saveProviders(updatedProviders, builtInProviderIds)
            cur.copy(
                providers = updatedProviders,
                allModels = mergeAllModels(cur.freeModels, updatedProviders, cur.combos)
            )
        }
    }

    fun addCustomProvider(name: String, baseUrl: String, apiKey: String, format: String) {
        val cleanId = name.lowercase().replace(Regex("[^a-z0-9]+"), "_").trim('_').ifEmpty { "custom" }
        val uniqueId = "${cleanId}_${System.currentTimeMillis() % 10000}"
        val newProv = ProviderConfig(
            id = uniqueId,
            name = name.trim(),
            baseUrl = baseUrl.trim(),
            apiKey = apiKey.trim(),
            enabled = true,
            format = format
        )
        _uiState.update { cur ->
            val updated = listOf(newProv) + cur.providers
            store.saveProviders(updated, builtInProviderIds)
            cur.copy(
                providers = updated,
                allModels = mergeAllModels(cur.freeModels, updated, cur.combos)
            )
        }
        discoverModelsForProvider(uniqueId)
    }

    fun discoverModelsForProvider(providerId: String, onResult: (String) -> Unit = {}) {
        val provider = _uiState.value.providers.firstOrNull { it.id == providerId } ?: return
        viewModelScope.launch {
            val isAr = _uiState.value.settings.language == "ar"
            runCatching {
                transport.discoverAggregateModels(provider, _uiState.value.settings)
            }.onSuccess { ids ->
                _uiState.update { cur ->
                    val updated = cur.providers.map { p ->
                        if (p.id != providerId) p else p.copy(discoveredModelIds = ids, enabled = true)
                    }
                    store.saveProviders(updated, builtInProviderIds)
                    cur.copy(
                        providers = updated,
                        allModels = mergeAllModels(cur.freeModels, updated, cur.combos)
                    )
                }
                onResult(
                    if (isAr) "تم اكتشاف ${ids.size} نموذج بنجاح"
                    else "Discovered ${ids.size} models"
                )
            }.onFailure { err ->
                onResult(err.message ?: "Failed")
            }
        }
    }

    fun saveCombo(name: String, modelIds: List<String>, existingId: String? = null) {
        val cleanName = name.trim().replace(Regex("\\s+"), "-")
        if (cleanName.isEmpty() || modelIds.isEmpty()) return
        _uiState.update { cur ->
            val updated = if (existingId != null) {
                cur.combos.map { c ->
                    if (c.id == existingId) c.copy(name = cleanName, modelIds = modelIds) else c
                }
            } else {
                cur.combos + FallbackCombo(name = cleanName, modelIds = modelIds, enabled = true)
            }
            store.saveCombos(updated)
            cur.copy(
                combos = updated,
                allModels = mergeAllModels(cur.freeModels, cur.providers, updated)
            )
        }
    }

    fun deleteCombo(comboId: String) {
        _uiState.update { cur ->
            val updated = cur.combos.filterNot { it.id == comboId }
            store.saveCombos(updated)
            cur.copy(
                combos = updated,
                allModels = mergeAllModels(cur.freeModels, cur.providers, updated)
            )
        }
    }

    fun startGateway() {
        val settings = _uiState.value.settings
        val ok = gatewayServer.start(settings)
        val app = getApplication<Application>()
        if (ok) {
            val svcIntent = Intent(app, GatewayForegroundService::class.java).apply {
                putExtra(GatewayForegroundService.EXTRA_PORT, gatewayServer.boundLoopbackPort ?: settings.gatewayPort)
                putExtra(GatewayForegroundService.EXTRA_IS_AR, settings.language == "ar")
            }
            runCatching {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    app.startForegroundService(svcIntent)
                } else {
                    app.startService(svcIntent)
                }
            }
        }
        _uiState.update {
            it.copy(
                gatewayRunning = ok,
                gatewayBoundPort = gatewayServer.boundLoopbackPort,
                gatewayLanPort = gatewayServer.boundLanPort,
                gatewayError = gatewayServer.lastError,
                lanAddresses = LocalGatewayServer.detectLocalIpv4Addresses()
            )
        }
    }

    fun stopGateway() {
        gatewayServer.stop()
        val app = getApplication<Application>()
        runCatching {
            app.stopService(Intent(app, GatewayForegroundService::class.java))
        }
        _uiState.update {
            it.copy(
                gatewayRunning = false,
                gatewayBoundPort = null,
                gatewayLanPort = null,
                gatewayError = null
            )
        }
    }

    fun rotateGatewayKey(isLan: Boolean) {
        val cur = _uiState.value.settings
        val updated = if (isLan) {
            cur.copy(lanKey = store.mintKey("ofm-lan"))
        } else {
            cur.copy(gatewayKey = store.mintKey("ofm"))
        }
        updateSettings(updated)
    }

    fun updateSettings(next: AppSettings) {
        store.saveSettings(next)
        _uiState.update { it.copy(settings = next) }
        if (gatewayServer.isRunning) {
            startGateway()
        }
    }

    fun clearUsageHistory() {
        store.saveUsageRecords(emptyList())
        _uiState.update { it.copy(usageRecords = emptyList()) }
    }

    private fun appendUsageRecord(record: UsageRecord) {
        _uiState.update { cur ->
            val updated = listOf(record) + cur.usageRecords.take(399)
            store.saveUsageRecords(updated)
            cur.copy(usageRecords = updated)
        }
    }

    override fun onCleared() {
        super.onCleared()
        activeChatJob?.cancel()
        gatewayServer.stop()
    }
}
