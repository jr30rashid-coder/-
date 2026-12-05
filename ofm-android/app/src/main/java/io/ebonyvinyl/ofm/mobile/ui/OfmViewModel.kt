package io.ebonyvinyl.ofm.mobile.ui

import android.app.Application
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Base64
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import io.ebonyvinyl.ofm.mobile.data.OfmLocalStore
import io.ebonyvinyl.ofm.mobile.engine.CatalogEngine
import io.ebonyvinyl.ofm.mobile.engine.ExtensionEngine
import io.ebonyvinyl.ofm.mobile.engine.OfmTransportEngine
import io.ebonyvinyl.ofm.mobile.engine.OpenCodeWire
import io.ebonyvinyl.ofm.mobile.engine.TgzPackageImporter
import io.ebonyvinyl.ofm.mobile.gateway.LocalGatewayServer
import io.ebonyvinyl.ofm.mobile.model.AppSettings
import io.ebonyvinyl.ofm.mobile.model.ChannelLane
import io.ebonyvinyl.ofm.mobile.model.ChatAttachment
import io.ebonyvinyl.ofm.mobile.model.ChatConversation
import io.ebonyvinyl.ofm.mobile.model.ChatMessage
import io.ebonyvinyl.ofm.mobile.model.FallbackCombo
import io.ebonyvinyl.ofm.mobile.model.ImportedTgzReceipt
import io.ebonyvinyl.ofm.mobile.model.ModelEntry
import io.ebonyvinyl.ofm.mobile.model.OfmExtensionEntry
import io.ebonyvinyl.ofm.mobile.model.ProbeStatus
import io.ebonyvinyl.ofm.mobile.model.ProviderConfig
import io.ebonyvinyl.ofm.mobile.model.StreamEvent
import io.ebonyvinyl.ofm.mobile.model.UpstreamException
import io.ebonyvinyl.ofm.mobile.model.UsageRecord
import io.ebonyvinyl.ofm.mobile.security.SecurityGuards
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.net.NetworkInterface
import java.util.Collections
import io.ebonyvinyl.ofm.mobile.service.KeepAlivePolicy
import io.ebonyvinyl.ofm.mobile.service.OfmKeepAliveService

data class OfmUiState(
    val settings: AppSettings = AppSettings(),
    val freeModels: List<ModelEntry> = emptyList(),
    val providers: List<ProviderConfig> = emptyList(),
    val extensions: List<OfmExtensionEntry> = emptyList(),
    val combos: List<FallbackCombo> = emptyList(),
    val allModels: List<ModelEntry> = emptyList(),
    val conversations: List<ChatConversation> = emptyList(),
    val activeConversationId: String = "",
    val pendingAttachments: List<ChatAttachment> = emptyList(),
    val webSearchNextTurn: Boolean = false,
    val isStreamingChat: Boolean = false,
    val isRefreshingCatalog: Boolean = false,
    val isSyncingExtensions: Boolean = false,
    val isImportingTgz: Boolean = false,
    val tgzReceipt: ImportedTgzReceipt = ImportedTgzReceipt(),
    val copilotDeviceCode: ExtensionEngine.CopilotDeviceCodeSession? = null,
    val isPollingCopilotAuth: Boolean = false,
    val probingModelIds: Set<String> = emptySet(),
    val gatewayRunning: Boolean = false,
    val gatewayLocalPort: Int = 18900,
    val gatewayLanPort: Int? = null,
    val deviceLanIp: String = "127.0.0.1",
    val openCodeCooldownUntilMs: Long = 0L,
    val usageRecords: List<UsageRecord> = emptyList(),
    val statusBanner: String? = null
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
    private var copilotAuthJob: Job? = null
    private val probeOverlays = java.util.concurrent.ConcurrentHashMap<String, ModelEntry>()

    init {
        OpenCodeWire.hydratePersistedSessions(
            persisted = store.loadSessionMap(),
            onPersist = { snapshot -> store.saveSessionMap(snapshot) }
        )

        val promptAsset = runCatching { store.loadAssetText("ofm_official_prompt_v2.txt") }.getOrDefault("")
        val toolsAsset = runCatching { store.loadAssetText("ofm_official_tools_v2.json") }.getOrDefault("{}")
        transport = OfmTransportEngine(promptAsset, toolsAsset)

        val loadedSettings = store.loadSettings()
        val loadedProviders = store.loadProviders()
        val loadedExtensions = store.loadExtensions()
        val loadedTgzReceipt = store.loadTgzReceipt()
        builtInProviderIds = CatalogEngine.parseProvidersRegistry(
            runCatching { store.loadAssetText("providers_registry.json") }.getOrDefault("[]")
        ).map { it.id }.toSet()

        val loadedCombos = store.loadCombos()
        val cachedFree = store.loadCachedFreeModels()
        val loadedUsage = store.loadUsageRecords()
        var loadedConvs = store.loadConversations()

        val initialAll = assembleAllModels(cachedFree, loadedProviders, loadedCombos, loadedExtensions)
        if (loadedConvs.isEmpty()) {
            val defaultModel = pickDefaultModelId(initialAll)
            val first = ChatConversation(
                title = if (loadedSettings.language == "ar") "محادثة جديدة" else "New Chat",
                selectedModelId = defaultModel
            )
            loadedConvs = listOf(first)
            store.saveConversations(loadedConvs)
        } else {
            val validIds = initialAll.map { it.id }.toSet()
            var changed = false
            loadedConvs = loadedConvs.map { conv ->
                if (conv.selectedModelId.isNotBlank() && conv.selectedModelId !in validIds) {
                    changed = true
                    conv.copy(selectedModelId = pickDefaultModelId(initialAll), effort = "auto")
                } else {
                    conv
                }
            }
            if (changed) store.saveConversations(loadedConvs)
        }

        _uiState.value = OfmUiState(
            settings = loadedSettings,
            freeModels = cachedFree,
            providers = loadedProviders,
            extensions = loadedExtensions,
            tgzReceipt = loadedTgzReceipt,
            combos = loadedCombos,
            allModels = initialAll,
            conversations = loadedConvs,
            activeConversationId = loadedConvs.first().id,
            gatewayLocalPort = loadedSettings.gatewayPort,
            deviceLanIp = detectDeviceLanIp(),
            usageRecords = loadedUsage
        )

        val isArabic = loadedSettings.language == "ar"
        val warnings = buildList {
            val secretFailures = store.lastSecretDecryptFailures
            if (secretFailures > 0) {
                add(
                    if (isArabic) {
                        "تعذّر فك تشفير $secretFailures مفتاحاً محفوظاً (تغيّر مفتاح التشفير على الجهاز) — أعد إدخال مفاتيح المزوّدين."
                    } else {
                        "Could not decrypt $secretFailures saved secret(s) — the device encryption key changed. Re-enter your provider keys."
                    }
                )
            }
            if (store.secretStorageDegraded) {
                add(
                    if (isArabic) "تشفير المفاتيح غير متاح على هذا الجهاز — حُفظت المفاتيح دون تشفير، تحقّق من قفل الشاشة/الـ Keystore."
                    else "Key encryption is unavailable on this device — secrets were stored unencrypted. Check the lock screen / Keystore."
                )
            }
            val quarantined = store.lastQuarantinedFiles
            if (quarantined.isNotEmpty()) {
                add(
                    if (isArabic) {
                        "ملفات حالة تالفة أُبقيت جانباً: ${quarantined.joinToString(", ")} (تمت الاستعادة الافتراضية بدل الكتابة فوقها)."
                    } else {
                        "Corrupt state files preserved: ${quarantined.joinToString(", ")} (defaults applied instead of overwriting them)."
                    }
                )
            }
        }
        if (warnings.isNotEmpty()) {
            val banner = warnings.joinToString("  ·  ")
            _uiState.update { it.copy(statusBanner = banner) }
        }

        gatewayServer = LocalGatewayServer(
            transport = transport,
            stateProvider = {
                val s = _uiState.value
                LocalGatewayServer.GatewaySnapshot(
                    settings = s.settings,
                    models = s.allModels,
                    combos = s.combos,
                    providersById = s.providers.associateBy { it.id },
                    extensions = s.extensions
                )
            },
            onUsageRecorded = { record -> appendUsageRecord(record) }
        )

        startGatewayInternal(loadedSettings)
        refreshCatalog(silent = true)
        observeKeepAlive()
    }

    /**
     * Runs the keep-alive foreground service only while work must survive the screen turning off:
     * a streaming reply ("tasks") or a streaming reply plus the running gateway ("always").
     * The stop is debounced by 3 s so a start is never immediately followed by a stop.
     */
    private fun observeKeepAlive() {
        viewModelScope.launch {
            var running = false
            var stopJob: Job? = null
            fun wanted(): Boolean {
                val s = _uiState.value
                return KeepAlivePolicy.shouldRun(s.settings.keepAliveMode, s.isStreamingChat, s.gatewayRunning)
            }
            _uiState.collect { st ->
                if (wanted()) {
                    stopJob?.cancel()
                    stopJob = null
                    if (!running) {
                        running = true
                        val isAr = st.settings.language == "ar"
                        val text = when {
                            st.isStreamingChat -> if (isAr) "جارٍ توليد الرد…" else "Generating a reply…"
                            else -> if (isAr) "البوابة المحلية تعمل" else "Local gateway is running"
                        }
                        runCatching { OfmKeepAliveService.start(getApplication(), text) }
                    }
                } else if (running && stopJob == null) {
                    stopJob = launch {
                        delay(3_000)
                        if (!wanted()) {
                            runCatching { OfmKeepAliveService.stop(getApplication()) }
                            running = false
                        }
                    }
                }
            }
        }
    }

    private fun pickDefaultModelId(allModels: List<ModelEntry>): String {
        return allModels.firstOrNull { it.id == "combo:smart-free" }?.id
            ?: allModels.firstOrNull { it.id == "kilo-auto/free" }?.id
            ?: allModels.firstOrNull()?.id.orEmpty()
    }

    override fun onCleared() {
        activeChatJob?.cancel()
        copilotAuthJob?.cancel()
        gatewayServer.stop()
        super.onCleared()
    }

    private fun assembleAllModels(
        freeModels: List<ModelEntry>,
        providers: List<ProviderConfig>,
        combos: List<FallbackCombo>,
        extensions: List<OfmExtensionEntry> = _uiState.value.extensions
    ): List<ModelEntry> {
        val retired = transport.retiredModelsSnapshot()
        val liveFree = freeModels.filter { it.id !in retired }
        val aggregate = CatalogEngine.buildAggregateModels(providers)
        val extChannels = ExtensionEngine.buildExtensionChannelModels(extensions)
        val nonCombo = ExtensionEngine.applyModelFilters(liveFree + aggregate + extChannels, extensions)
        val byId = nonCombo.associateBy { it.id }
        val comboEntries = CatalogEngine.buildComboModels(combos, byId)
        val merged = comboEntries + nonCombo
        if (probeOverlays.isEmpty()) return merged
        // Re-apply the latest probe results (aggregate, extension, and free lanes) so a rebuilt
        // catalog never drops the status just measured on this device.
        return merged.map { m ->
            val overlay = probeOverlays[m.id] ?: return@map m
            m.copy(
                probeStatus = overlay.probeStatus,
                latencyMs = overlay.latencyMs,
                ttftMs = overlay.ttftMs,
                probeDetail = overlay.probeDetail
            )
        }
    }

    private fun syncCooldownState() {
        val until = if (transport.isOpenCodeCoolingDown()) transport.openCodeCooldownUntilMs else 0L
        _uiState.update { it.copy(openCodeCooldownUntilMs = until) }
    }

    fun clearOpenCodeCooldown() {
        transport.clearLaneCooldowns()
        _uiState.update { state ->
            val resetFree = state.freeModels.map { m ->
                if (m.lane == ChannelLane.OPENCODE_FREE && m.probeStatus == ProbeStatus.THROTTLED) {
                    m.copy(probeStatus = ProbeStatus.UNKNOWN, probeDetail = null)
                } else m
            }
            val all = assembleAllModels(resetFree, state.providers, state.combos, state.extensions)
            val isAr = state.settings.language == "ar"
            state.copy(
                freeModels = resetFree,
                allModels = all,
                openCodeCooldownUntilMs = 0L,
                statusBanner = if (isAr) "تمت إعادة تفعيل مسار OpenCode المجاني." else "OpenCode free lane cooldown reset."
            )
        }
    }

    fun dismissBanner() {
        _uiState.update { it.copy(statusBanner = null) }
    }

    // --- Multimodal Image & File Attachments ---

    fun toggleWebSearchNextTurn() {
        _uiState.update { it.copy(webSearchNextTurn = !it.webSearchNextTurn) }
    }

    fun removePendingAttachment(attachmentId: String) {
        _uiState.update { state ->
            state.copy(pendingAttachments = state.pendingAttachments.filterNot { it.id == attachmentId })
        }
    }

    fun attachFromUris(uris: List<Uri>, preferImage: Boolean) {
        if (uris.isEmpty()) return
        viewModelScope.launch {
            val app = getApplication<Application>()
            val isAr = _uiState.value.settings.language == "ar"
            val loaded = withContext(Dispatchers.IO) {
                uris.take(4).mapNotNull { uri -> readAttachmentFromUri(app, uri, preferImage) }
            }
            if (loaded.isEmpty()) {
                _uiState.update {
                    it.copy(
                        statusBanner = if (isAr) "تعذّر قراءة الملف المحدد — تأكد أنه صورة أو ملف نصي/برمجي"
                        else "Could not read selected attachment"
                    )
                }
            } else {
                _uiState.update { state ->
                    val merged = (state.pendingAttachments + loaded).take(6)
                    state.copy(pendingAttachments = merged)
                }
            }
        }
    }

    private fun readAttachmentFromUri(app: Application, uri: Uri, preferImage: Boolean): ChatAttachment? {
        val resolver = app.contentResolver
        val rawMime = resolver.getType(uri).orEmpty()
        var fileName = "attachment"
        var fileSize = 0
        runCatching {
            resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)
                ?.use { cursor ->
                    if (cursor.moveToFirst()) {
                        val nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                        val sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE)
                        if (nameIdx >= 0 && !cursor.isNull(nameIdx)) fileName = cursor.getString(nameIdx)
                        if (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) fileSize = cursor.getInt(sizeIdx)
                    }
                }
        }

        val looksLikeImage = preferImage ||
            rawMime.startsWith("image/", ignoreCase = true) ||
            fileName.lowercase().endsWith(".png") ||
            fileName.lowercase().endsWith(".jpg") ||
            fileName.lowercase().endsWith(".jpeg") ||
            fileName.lowercase().endsWith(".webp")

        if (looksLikeImage) {
            val rawBytes = runCatching {
                resolver.openInputStream(uri)?.use { stream ->
                    SecurityGuards.readBoundedBytes(stream, 20 * 1024 * 1024, "Image attachment")
                }
            }.getOrNull() ?: return null
            if (rawBytes.isEmpty()) return null

            val boundsOpts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.size, boundsOpts)
            val srcW = boundsOpts.outWidth
            val srcH = boundsOpts.outHeight
            if (srcW <= 0 || srcH <= 0) return null

            val maxDim = 1280
            var sampleSize = 1
            while ((srcW / sampleSize) > maxDim * 2 || (srcH / sampleSize) > maxDim * 2) {
                sampleSize *= 2
            }

            val decodeOpts = BitmapFactory.Options().apply { inSampleSize = sampleSize }
            val decoded = BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.size, decodeOpts) ?: return null
            val w = decoded.width.coerceAtLeast(1)
            val h = decoded.height.coerceAtLeast(1)
            val scaled = if (w > maxDim || h > maxDim) {
                val ratio = minOf(maxDim.toFloat() / w, maxDim.toFloat() / h)
                Bitmap.createScaledBitmap(
                    decoded,
                    (w * ratio).toInt().coerceAtLeast(1),
                    (h * ratio).toInt().coerceAtLeast(1),
                    true
                )
            } else {
                decoded
            }
            val out = ByteArrayOutputStream()
            scaled.compress(Bitmap.CompressFormat.JPEG, 82, out)
            if (scaled !== decoded) decoded.recycle()
            scaled.recycle()
            val jpegBytes = out.toByteArray()
            val b64 = Base64.encodeToString(jpegBytes, Base64.NO_WRAP)
            return ChatAttachment(
                kind = "image",
                name = fileName,
                mimeType = "image/jpeg",
                sizeBytes = jpegBytes.size,
                base64Data = b64
            )
        } else {
            val rawBytes = runCatching {
                resolver.openInputStream(uri)?.use { stream ->
                    SecurityGuards.readUpToBytes(stream, 96 * 1024)
                }
            }.getOrNull() ?: return null
            if (rawBytes.isEmpty()) return null
            val text = String(rawBytes, Charsets.UTF_8)
                .replace("\u0000", "")
                .take(64_000)
            if (text.isBlank()) return null
            return ChatAttachment(
                kind = "file",
                name = fileName,
                mimeType = rawMime.ifBlank { "text/plain" },
                sizeBytes = if (fileSize > 0) fileSize else rawBytes.size,
                textContent = text
            )
        }
    }

    // --- OFM Extensions Marketplace & Management ---

    fun toggleExtensionEnabled(extId: String, enabled: Boolean) {
        _uiState.update { state ->
            val updated = state.extensions.map { ext ->
                if (ext.id == extId && !ext.builtIn) {
                    ext.copy(installed = if (enabled) true else ext.installed, enabled = enabled)
                } else ext
            }
            store.saveExtensions(updated)
            val all = assembleAllModels(state.freeModels, state.providers, state.combos, updated)
            state.copy(extensions = updated, allModels = all)
        }
    }

    fun installOrRemoveExtension(extId: String, install: Boolean) {
        _uiState.update { state ->
            val updated = state.extensions.map { ext ->
                if (ext.id == extId && !ext.builtIn) {
                    ext.copy(installed = install, enabled = install)
                } else ext
            }
            store.saveExtensions(updated)
            val all = assembleAllModels(state.freeModels, state.providers, state.combos, updated)
            val isAr = state.settings.language == "ar"
            val targetName = updated.firstOrNull { it.id == extId }?.arabicTitle ?: extId
            val msg = if (install) {
                if (isAr) "تم تثبيت وتفعيل الملحق: $targetName" else "Installed & enabled $extId"
            } else {
                if (isAr) "تم إلغاء تثبيت الملحق: $targetName" else "Removed $extId"
            }
            state.copy(extensions = updated, allModels = all, statusBanner = msg)
        }
    }

    fun saveExtensionSettings(
        extId: String,
        configValues: Map<String, String>,
        secretValues: Map<String, String>,
        enabled: Boolean
    ) {
        val urlKeys = listOf("baseUrl", "bridgeUrl", "endpoint", "endpointUrl", "apiBase")
        for (k in urlKeys) {
            val candidate = configValues[k]?.trim().orEmpty()
            if (candidate.isNotEmpty()) {
                val err = runCatching { SecurityGuards.validateSafeHttpEndpoint(candidate, allowLocalCleartext = true) }
                    .exceptionOrNull()
                if (err != null) {
                    val isAr = _uiState.value.settings.language == "ar"
                    _uiState.update {
                        it.copy(
                            statusBanner = if (isAr) {
                                "عنوان الاتصال غير آمن أو غير صالح ($k): استخدم https:// أو عنوان شبكة محلية"
                            } else {
                                "Unsafe or invalid $k: ${err.message}"
                            }
                        )
                    }
                    return
                }
            }
        }
        _uiState.update { state ->
            val updated = state.extensions.map { ext ->
                if (ext.id == extId && !ext.builtIn) {
                    ext.copy(
                        installed = true,
                        enabled = enabled,
                        configValues = configValues,
                        secretValues = secretValues
                    )
                } else ext
            }
            store.saveExtensions(updated)
            val all = assembleAllModels(state.freeModels, state.providers, state.combos, updated)
            val isAr = state.settings.language == "ar"
            state.copy(
                extensions = updated,
                allModels = all,
                statusBanner = if (isAr) "تم حفظ إعدادات الملحق بنجاح" else "Extension settings saved"
            )
        }
    }

    fun syncExtensionsMarketplace() {
        if (_uiState.value.isSyncingExtensions) return
        _uiState.update { it.copy(isSyncingExtensions = true) }
        viewModelScope.launch {
            val s = _uiState.value
            val isAr = s.settings.language == "ar"
            runCatching {
                transport.fetchExtensionsRegistry(s.settings)
            }.onSuccess { remoteJson ->
                val synced = store.loadExtensions(remoteJson)
                _uiState.update { state ->
                    val all = assembleAllModels(state.freeModels, state.providers, state.combos, synced)
                    state.copy(
                        extensions = synced,
                        allModels = all,
                        isSyncingExtensions = false,
                        statusBanner = if (isAr) {
                            "تمت مزامنة متجر الملحقات الرسمي (${synced.size} ملحق متاح)"
                        } else {
                            "Synced ${synced.size} OFM extensions from marketplace"
                        }
                    )
                }
            }.onFailure {
                _uiState.update { state ->
                    state.copy(
                        isSyncingExtensions = false,
                        statusBanner = if (isAr) {
                            "النسخة المدمجة من الملحقات (${state.extensions.size} ملحق) محدّثة وجاهزة"
                        } else {
                            "Bundled OFM extensions (${state.extensions.size}) are active"
                        }
                    )
                }
            }
        }
    }

    fun importTgzFromUri(uri: Uri) {
        if (_uiState.value.isImportingTgz) return
        _uiState.update { it.copy(isImportingTgz = true) }
        viewModelScope.launch {
            val ctx = getApplication<Application>()
            val resolver = ctx.contentResolver
            val isAr = _uiState.value.settings.language == "ar"

            var fileName = "ofm-package.tgz"
            runCatching {
                resolver.query(uri, null, null, null, null)?.use { cursor ->
                    if (cursor.moveToFirst()) {
                        val nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                        if (nameIdx >= 0) fileName = cursor.getString(nameIdx) ?: fileName
                    }
                }
            }

            runCatching {
                withContext(Dispatchers.IO) {
                    val stream = resolver.openInputStream(uri)
                        ?: throw IllegalArgumentException("تعذر فتح الملف المختار")
                    stream.use { TgzPackageImporter.importFromStream(it, fileName) }
                }
            }.onSuccess { result ->
                _uiState.update { state ->
                    val existingById = state.extensions.associateBy { it.id }.toMutableMap()
                    for (imp in result.extensions) {
                        val prev = existingById[imp.id]
                        existingById[imp.id] = if (prev != null && !prev.builtIn) {
                            prev.copy(
                                version = imp.version,
                                sha256 = imp.sha256.ifBlank { prev.sha256 },
                                sourceOrigin = "imported-tgz",
                                installed = prev.installed || imp.installed || result.extensions.size == 1,
                                enabled = prev.enabled || imp.enabled || result.extensions.size == 1
                            )
                        } else if (prev == null) {
                            imp
                        } else {
                            prev
                        }
                    }
                    val nextList = existingById.values.toList()
                    store.saveExtensions(nextList)
                    store.saveTgzReceipt(result.receipt)
                    val all = assembleAllModels(state.freeModels, state.providers, state.combos, nextList)
                    val msg = if (isAr) {
                        "تم استيراد ${result.receipt.sourceFileName} بنجاح (${result.receipt.packageCount} حزمة مدمجة · v${result.receipt.packageVersion})"
                    } else {
                        "Imported ${result.receipt.sourceFileName} (${result.receipt.packageCount} packages · v${result.receipt.packageVersion})"
                    }
                    state.copy(
                        extensions = nextList,
                        allModels = all,
                        tgzReceipt = result.receipt,
                        isImportingTgz = false,
                        statusBanner = msg
                    )
                }
            }.onFailure { err ->
                _uiState.update { state ->
                    state.copy(
                        isImportingTgz = false,
                        statusBanner = if (isAr) {
                            "فشل استيراد ملف .tgz: ${err.message}"
                        } else {
                            "Failed to import .tgz: ${err.message}"
                        }
                    )
                }
            }
        }
    }

    fun startCopilotDeviceSignIn() {
        copilotAuthJob?.cancel()
        _uiState.update { it.copy(isPollingCopilotAuth = true, copilotDeviceCode = null) }
        copilotAuthJob = viewModelScope.launch {
            val s = _uiState.value
            val isAr = s.settings.language == "ar"
            val client = transport.httpClientFor(s.settings)
            val session = runCatching {
                withContext(Dispatchers.IO) { ExtensionEngine.startCopilotDeviceFlow(client) }
            }.getOrElse { err ->
                _uiState.update {
                    it.copy(
                        isPollingCopilotAuth = false,
                        statusBanner = if (isAr) "تعذر بدء تفويض GitHub: ${err.message}" else "GitHub Auth error: ${err.message}"
                    )
                }
                return@launch
            }

            _uiState.update { it.copy(copilotDeviceCode = session) }
            val deadline = System.currentTimeMillis() + (session.expiresInSeconds * 1000L)
            while (System.currentTimeMillis() < deadline) {
                delay(session.intervalSeconds * 1000L)
                val tokResult = runCatching {
                    withContext(Dispatchers.IO) {
                        ExtensionEngine.pollCopilotDeviceTokenOnce(client, session.deviceCode)
                    }
                }
                val token = tokResult.getOrNull()
                if (!token.isNullOrBlank()) {
                    _uiState.update { state ->
                        val updated = state.extensions.map { ext ->
                            if (ext.id == "copilot") {
                                ext.copy(
                                    installed = true,
                                    enabled = true,
                                    secretValues = ext.secretValues + ("githubToken" to token)
                                )
                            } else ext
                        }
                        store.saveExtensions(updated)
                        val all = assembleAllModels(state.freeModels, state.providers, state.combos, updated)
                        state.copy(
                            extensions = updated,
                            allModels = all,
                            copilotDeviceCode = null,
                            isPollingCopilotAuth = false,
                            statusBanner = if (isAr) {
                                "تم ربط حساب GitHub Copilot وتفعيل نماذجه بنجاح!"
                            } else {
                                "GitHub Copilot connected & models enabled!"
                            }
                        )
                    }
                    return@launch
                }
                if (tokResult.isFailure) {
                    _uiState.update {
                        it.copy(
                            copilotDeviceCode = null,
                            isPollingCopilotAuth = false,
                            statusBanner = tokResult.exceptionOrNull()?.message
                        )
                    }
                    return@launch
                }
            }
            _uiState.update { it.copy(copilotDeviceCode = null, isPollingCopilotAuth = false) }
        }
    }

    fun cancelCopilotDeviceSignIn() {
        copilotAuthJob?.cancel()
        _uiState.update { it.copy(copilotDeviceCode = null, isPollingCopilotAuth = false) }
    }

    // --- Catalog & Probing ---

    fun refreshCatalog(silent: Boolean = false) {
        if (_uiState.value.isRefreshingCatalog) return
        _uiState.update { it.copy(isRefreshingCatalog = true) }

        viewModelScope.launch {
            val currentSettings = _uiState.value.settings
            val prevStatusById = _uiState.value.freeModels.associateBy { it.id }

            val kiloList = runCatching { transport.fetchKiloModels(currentSettings) }.getOrNull()
            val ocList = runCatching { transport.fetchOpenCodeModels(currentSettings) }.getOrNull()

            _uiState.update { state ->
                val existingKilo = state.freeModels.filter { it.lane == ChannelLane.KILO_FREE }
                val existingOc = state.freeModels.filter { it.lane == ChannelLane.OPENCODE_FREE }

                val mergedKilo = (kiloList ?: existingKilo).map { m ->
                    val old = prevStatusById[m.id]
                    if (old != null && old.probeStatus != ProbeStatus.UNKNOWN) {
                        m.copy(probeStatus = old.probeStatus, latencyMs = old.latencyMs, ttftMs = old.ttftMs)
                    } else m
                }
                val mergedOc = (ocList ?: existingOc).map { m ->
                    val old = prevStatusById[m.id]
                    if (old != null) {
                        m.copy(probeStatus = old.probeStatus, latencyMs = old.latencyMs, ttftMs = old.ttftMs)
                    } else m
                }

                val combinedFree = (mergedKilo + mergedOc).ifEmpty { CatalogEngine.starterFreeModels() }
                store.saveCachedFreeModels(combinedFree)
                val all = assembleAllModels(combinedFree, state.providers, state.combos, state.extensions)
                val validIds = all.map { it.id }.toSet()

                val updatedConvs = state.conversations.map { conv ->
                    if (conv.selectedModelId.isBlank() || conv.selectedModelId !in validIds) {
                        conv.copy(selectedModelId = pickDefaultModelId(all), effort = "auto")
                    } else conv
                }

                val isAr = state.settings.language == "ar"
                val banner = when {
                    silent -> state.statusBanner
                    kiloList == null && ocList == null ->
                        if (isAr) "تعذّر تحديث قائمة النماذج — تأكد من الاتصال بالإنترنت" else "Could not refresh catalog — check network"
                    else ->
                        if (isAr) {
                            "تم التحديث بنجاح · \u2066${mergedKilo.size} Kilo\u2069 · \u2066${mergedOc.size} OpenCode\u2069"
                        } else {
                            "Refreshed: ${mergedKilo.size} Kilo free · ${mergedOc.size} OpenCode free"
                        }
                }

                state.copy(
                    freeModels = combinedFree,
                    allModels = all,
                    conversations = updatedConvs,
                    isRefreshingCatalog = false,
                    statusBanner = banner
                )
            }
        }
    }

    fun probeSingleModel(modelId: String) {
        val model = _uiState.value.allModels.firstOrNull { it.id == modelId } ?: return
        if (model.lane == ChannelLane.COMBO) return
        if (modelId in _uiState.value.probingModelIds) return

        _uiState.update { it.copy(probingModelIds = it.probingModelIds + modelId) }
        viewModelScope.launch {
            val s = _uiState.value
            val providersById = s.providers.associateBy { it.id }
            val res = transport.probeModel(model, providersById, s.settings, s.extensions)
            syncCooldownState()
            probeOverlays[modelId] = model.copy(
                probeStatus = res.status,
                latencyMs = res.latencyMs,
                ttftMs = res.ttftMs,
                probeDetail = res.detail
            )

            _uiState.update { state ->
                val updatedFree = state.freeModels.map { m ->
                    if (m.id == modelId) {
                        m.copy(
                            probeStatus = res.status,
                            latencyMs = res.latencyMs,
                            ttftMs = res.ttftMs,
                            probeDetail = res.detail
                        )
                    } else m
                }
                store.saveCachedFreeModels(updatedFree)
                val all = assembleAllModels(updatedFree, state.providers, state.combos, state.extensions)
                val isAr = state.settings.language == "ar"
                val notice = when (res.status) {
                    ProbeStatus.AVAILABLE ->
                        if (isAr) "متاح الآن: \u2066${model.name} (${res.ttftMs ?: res.latencyMs}ms)\u2069"
                        else "${model.name}: Available (${res.ttftMs ?: res.latencyMs}ms)"
                    else ->
                        "\u2066${model.name}\u2069: ${res.detail ?: res.status.name}"
                }
                state.copy(
                    freeModels = updatedFree,
                    allModels = all,
                    probingModelIds = state.probingModelIds - modelId,
                    statusBanner = notice
                )
            }
        }
    }

    fun probeAllVisibleModels(models: List<ModelEntry>) {
        val nonCombo = models.filter { it.lane != ChannelLane.COMBO }
        val kiloBatch = nonCombo.filter { it.lane == ChannelLane.KILO_FREE }.take(5)
        val ocCanary = nonCombo.filter { it.lane == ChannelLane.OPENCODE_FREE }.take(1)
        val aggBatch = nonCombo.filter { it.lane == ChannelLane.AGGREGATE }.take(2)
        val extBatch = nonCombo.filter { it.lane == ChannelLane.EXTENSION }.take(2)
        for (m in (kiloBatch + ocCanary + aggBatch + extBatch)) {
            probeSingleModel(m.id)
        }
    }

    // --- Chat Conversation Management ---

    fun createNewConversation(initialModelId: String? = null) {
        _uiState.update { state ->
            val chosen = initialModelId
                ?: state.activeConversation?.selectedModelId
                ?: pickDefaultModelId(state.allModels)
            val conv = ChatConversation(
                title = if (state.settings.language == "ar") "محادثة جديدة" else "New Chat",
                selectedModelId = chosen
            )
            val updated = listOf(conv) + state.conversations
            store.saveConversations(updated)
            state.copy(
                conversations = updated,
                activeConversationId = conv.id,
                pendingAttachments = emptyList()
            )
        }
    }

    fun selectConversation(convId: String) {
        _uiState.update { it.copy(activeConversationId = convId, pendingAttachments = emptyList()) }
    }

    fun deleteConversation(convId: String) {
        _uiState.update { state ->
            var remaining = state.conversations.filterNot { it.id == convId }
            if (remaining.isEmpty()) {
                remaining = listOf(
                    ChatConversation(
                        title = if (state.settings.language == "ar") "محادثة جديدة" else "New Chat",
                        selectedModelId = pickDefaultModelId(state.allModels)
                    )
                )
            }
            store.saveConversations(remaining)
            val nextActive = if (state.activeConversationId == convId) remaining.first().id else state.activeConversationId
            state.copy(conversations = remaining, activeConversationId = nextActive)
        }
    }

    fun updateActiveConversationModel(modelId: String) {
        updateActiveConversation { conv ->
            val target = _uiState.value.allModels.firstOrNull { it.id == modelId }
            val cleanEffort = if (
                conv.effort == "auto" ||
                (target != null && target.efforts.contains(conv.effort))
            ) {
                conv.effort
            } else {
                "auto"
            }
            conv.copy(selectedModelId = modelId, effort = cleanEffort)
        }
    }

    fun updateActiveConversationEffort(effort: String) {
        updateActiveConversation { it.copy(effort = effort) }
    }

    fun updateActiveConversationSystemPrompt(prompt: String) {
        updateActiveConversation { it.copy(systemPrompt = prompt) }
    }

    private fun updateActiveConversation(transform: (ChatConversation) -> ChatConversation) {
        _uiState.update { state ->
            val activeId = state.activeConversation?.id ?: return@update state
            val updated = state.conversations.map { if (it.id == activeId) transform(it) else it }
            store.saveConversations(updated)
            state.copy(conversations = updated)
        }
    }

    fun stopStreaming() {
        activeChatJob?.cancel()
        activeChatJob = null
        _uiState.update { state ->
            val updated = state.conversations.map { conv ->
                conv.copy(messages = conv.messages.map { m -> if (m.isStreaming) m.copy(isStreaming = false) else m })
            }
            store.saveConversations(updated)
            state.copy(conversations = updated, isStreamingChat = false)
        }
    }

    fun retryLastMessage() {
        val state = _uiState.value
        if (state.isStreamingChat) return
        val activeConv = state.activeConversation ?: return
        val messages = activeConv.messages
        if (messages.isEmpty()) return

        val trimmed = messages.dropLastWhile { it.role == "assistant" && (it.error != null || it.content.isBlank()) }
        val lastUser = trimmed.lastOrNull { it.role == "user" } ?: return
        val historyWithoutLastUser = trimmed.dropLast(1)

        _uiState.update { cur ->
            val updatedConvs = cur.conversations.map { c ->
                if (c.id == activeConv.id) {
                    c.copy(messages = historyWithoutLastUser, updatedAt = System.currentTimeMillis())
                } else c
            }
            store.saveConversations(updatedConvs)
            cur.copy(
                conversations = updatedConvs,
                pendingAttachments = lastUser.attachments
            )
        }
        sendUserMessage(lastUser.content)
    }

    fun sendUserMessage(rawText: String) {
        val snapshot = _uiState.value
        val attachmentsToSend = snapshot.pendingAttachments
        val forceSearch = snapshot.webSearchNextTurn
        val text = rawText.trim()
        if ((text.isEmpty() && attachmentsToSend.isEmpty()) || snapshot.isStreamingChat) return

        val activeConv = snapshot.activeConversation ?: return
        val byId = snapshot.allModels.associateBy { it.id }
        val targetModel = byId[activeConv.selectedModelId]
            ?: byId["combo:smart-free"]
            ?: byId["kilo-auto/free"]
            ?: snapshot.allModels.firstOrNull()
            ?: return

        val isAr = snapshot.settings.language == "ar"
        val effectiveText = text.ifEmpty {
            if (attachmentsToSend.any { it.kind == "image" }) {
                if (isAr) "حلّل هذه الصورة بالتفصيل." else "Analyze this image in detail."
            } else {
                if (isAr) "افحص الملف المرفق ولخّص أهم ما فيه." else "Inspect the attached file."
            }
        }

        val requestedInitialId = targetModel.id
        val userMsg = ChatMessage(
            role = "user",
            content = effectiveText,
            attachments = attachmentsToSend
        )
        val assistantMsgId = java.util.UUID.randomUUID().toString()
        val placeholderAssistant = ChatMessage(
            id = assistantMsgId,
            role = "assistant",
            content = "",
            modelId = targetModel.id,
            lane = targetModel.lane.wireKey,
            isStreaming = true
        )

        val priorCleanHistory = transport.sanitizeChatHistory(activeConv.messages)
        val autoTitle = if (priorCleanHistory.isEmpty()) {
            effectiveText.lineSequence().firstOrNull()?.take(42)?.trim().takeUnless { it.isNullOrBlank() }
                ?: activeConv.title
        } else activeConv.title

        val historyForRequest = priorCleanHistory + userMsg

        _uiState.update { state ->
            val updatedConvs = state.conversations.map { c ->
                if (c.id == activeConv.id) {
                    c.copy(
                        title = autoTitle,
                        updatedAt = System.currentTimeMillis(),
                        messages = priorCleanHistory + userMsg + placeholderAssistant
                    )
                } else c
            }
            store.saveConversations(updatedConvs)
            state.copy(
                conversations = updatedConvs,
                pendingAttachments = emptyList(),
                webSearchNextTurn = false,
                isStreamingChat = true
            )
        }

        val startedMs = System.currentTimeMillis()
        activeChatJob = viewModelScope.launch(Dispatchers.Main) {
            val contentAcc = StringBuilder()
            val reasoningAcc = StringBuilder()
            var chosenModel: ModelEntry = targetModel
            var ttftMs: Long? = null
            var inTok = 0
            var outTok = 0
            var rTok = 0
            var recoveredFlag = false
            var lastUiFlush = 0L

            fun flushStreamingMessage(force: Boolean = false, done: Boolean = false, err: String? = null) {
                val now = System.currentTimeMillis()
                if (!force && !done && now - lastUiFlush < 55L) return
                lastUiFlush = now
                val elapsedSec = ((now - startedMs).coerceAtLeast(1L)) / 1000.0
                val approxOut = if (outTok > 0) outTok else (contentAcc.length / 4).coerceAtLeast(1)
                val tokPerSec = if (done && contentAcc.isNotEmpty()) approxOut / elapsedSec else null
                val switchedFrom = if (
                    requestedInitialId != chosenModel.id &&
                    !requestedInitialId.startsWith("combo:")
                ) {
                    requestedInitialId
                } else null

                _uiState.update { state ->
                    val updatedConvs = state.conversations.map { c ->
                        if (c.id != activeConv.id) c
                        else {
                            val msgs = c.messages.map { m ->
                                if (m.id != assistantMsgId) m
                                else m.copy(
                                    content = contentAcc.toString(),
                                    reasoning = reasoningAcc.toString(),
                                    modelId = chosenModel.id,
                                    lane = chosenModel.lane.wireKey,
                                    switchedFromModelId = switchedFrom,
                                    inputTokens = inTok,
                                    outputTokens = outTok,
                                    reasoningTokens = rTok,
                                    ttftMs = ttftMs,
                                    tokensPerSec = tokPerSec,
                                    recovered = recoveredFlag,
                                    isStreaming = !done,
                                    error = err
                                )
                            }
                            c.copy(updatedAt = now, messages = msgs)
                        }
                    }
                    if (done) store.saveConversations(updatedConvs)
                    state.copy(
                        conversations = updatedConvs,
                        isStreamingChat = if (done) false else state.isStreamingChat
                    )
                }
            }

            try {
                val freshState = _uiState.value
                transport.streamConversation(
                    targetModel = targetModel,
                    conversationId = activeConv.id,
                    systemPrompt = activeConv.systemPrompt,
                    messages = historyForRequest,
                    effort = activeConv.effort,
                    allModelsById = freshState.allModels.associateBy { it.id },
                    combos = freshState.combos,
                    providersById = freshState.providers.associateBy { it.id },
                    extensions = freshState.extensions,
                    allConversations = freshState.conversations,
                    forceWebSearch = forceSearch,
                    settings = freshState.settings,
                    onChosenModel = { m ->
                        chosenModel = m
                        if (contentAcc.isEmpty()) {
                            reasoningAcc.setLength(0)
                            ttftMs = null
                        }
                        flushStreamingMessage(force = true)
                    },
                    onEvent = { ev ->
                        when (ev) {
                            is StreamEvent.ReasoningDelta -> {
                                if (ttftMs == null) ttftMs = System.currentTimeMillis() - startedMs
                                reasoningAcc.append(ev.text)
                                flushStreamingMessage()
                            }
                            is StreamEvent.ContentDelta -> {
                                if (ttftMs == null) ttftMs = System.currentTimeMillis() - startedMs
                                contentAcc.append(ev.text)
                                flushStreamingMessage()
                            }
                            is StreamEvent.Usage -> {
                                inTok = ev.inputTokens
                                outTok = ev.outputTokens
                                rTok = ev.reasoningTokens
                            }
                            is StreamEvent.Completed -> {
                                recoveredFlag = ev.recovered
                            }
                            else -> Unit
                        }
                    }
                )
                syncCooldownState()
                markLiveModelStatus(chosenModel.id, ProbeStatus.AVAILABLE, ttftMs)
                flushStreamingMessage(force = true, done = true)
                appendUsageRecord(
                    UsageRecord(
                        modelId = chosenModel.id,
                        lane = chosenModel.lane.wireKey,
                        success = true,
                        recovered = recoveredFlag,
                        durationMs = System.currentTimeMillis() - startedMs,
                        ttftMs = ttftMs,
                        inputTokens = inTok,
                        outputTokens = outTok,
                        reasoningTokens = rTok
                    )
                )
            } catch (_: CancellationException) {
                flushStreamingMessage(force = true, done = true)
            } catch (e: Exception) {
                syncCooldownState()
                if (e is UpstreamException) {
                    val badStatus = when (e.code) {
                        "retired", "unavailable" -> ProbeStatus.UNAVAILABLE
                        "region" -> ProbeStatus.REGION_BLOCKED
                        "quota", "lane_locked" -> ProbeStatus.THROTTLED
                        else -> null
                    }
                    if (badStatus != null) {
                        markLiveModelStatus(chosenModel.id, badStatus, null)
                    }
                }
                val errMsg = SecurityGuards.redactSecrets(e.message ?: "Request failed")
                flushStreamingMessage(force = true, done = true, err = errMsg)
                appendUsageRecord(
                    UsageRecord(
                        modelId = chosenModel.id,
                        lane = chosenModel.lane.wireKey,
                        success = false,
                        durationMs = System.currentTimeMillis() - startedMs,
                        ttftMs = ttftMs,
                        errorSummary = errMsg.take(160)
                    )
                )
            }
        }
    }

    private fun markLiveModelStatus(modelId: String, status: ProbeStatus, ttft: Long?) {
        _uiState.update { state ->
            val updatedFree = state.freeModels.map { m ->
                if (m.id == modelId) {
                    m.copy(probeStatus = status, ttftMs = ttft ?: m.ttftMs)
                } else m
            }
            val all = assembleAllModels(updatedFree, state.providers, state.combos, state.extensions)
            state.copy(freeModels = updatedFree, allModels = all)
        }
    }

    // --- Providers & Fallback Combos ---

    fun toggleFavoriteModel(modelId: String) {
        _uiState.update { state ->
            val nextFavs = state.settings.favoriteModelIds.toMutableSet()
            if (!nextFavs.add(modelId)) nextFavs.remove(modelId)
            val nextSettings = state.settings.copy(favoriteModelIds = nextFavs)
            store.saveSettings(nextSettings)
            state.copy(settings = nextSettings)
        }
    }

    fun saveProviderConfig(
        providerId: String,
        apiKey: String,
        customBaseUrl: String,
        enabled: Boolean
    ) {
        val cleanCustomUrl = customBaseUrl.trim()
        if (cleanCustomUrl.isNotEmpty()) {
            val err = runCatching { SecurityGuards.validateSafeHttpEndpoint(cleanCustomUrl, allowLocalCleartext = true) }
                .exceptionOrNull()
            if (err != null) {
                val isAr = _uiState.value.settings.language == "ar"
                _uiState.update {
                    it.copy(
                        statusBanner = if (isAr) {
                            "عنوان المزود المخصص غير آمن أو غير صالح: استخدم https:// أو عنوان شبكة محلية"
                        } else {
                            "Unsafe or invalid provider URL: ${err.message}"
                        }
                    )
                }
                return
            }
        }
        _uiState.update { state ->
            val updated = state.providers.map { p ->
                if (p.id == providerId) {
                    p.copy(apiKey = apiKey.trim(), customBaseUrl = cleanCustomUrl, enabled = enabled)
                } else p
            }
            store.saveProviders(updated, builtInProviderIds)
            val all = assembleAllModels(state.freeModels, updated, state.combos, state.extensions)
            state.copy(providers = updated, allModels = all)
        }
    }

    fun addCustomProvider(name: String, baseUrl: String, apiKey: String, format: String) {
        val cleanUrl = baseUrl.trim()
        val urlErr = runCatching { SecurityGuards.validateSafeHttpEndpoint(cleanUrl, allowLocalCleartext = true) }
            .exceptionOrNull()
        if (urlErr != null) {
            val isAr = _uiState.value.settings.language == "ar"
            _uiState.update {
                it.copy(
                    statusBanner = if (isAr) {
                        "عنوان المزود غير صالح أو غير آمن: استخدم https:// أو عنوان شبكة محلية"
                    } else {
                        "Unsafe or invalid Base URL: ${urlErr.message}"
                    }
                )
            }
            return
        }
        val slug = name.lowercase().replace(Regex("[^a-z0-9]+"), "-").trim('-').ifEmpty { "custom" }
        val uniqueId = "custom-$slug-${System.currentTimeMillis() % 10000}"
        _uiState.update { state ->
            val newProvider = ProviderConfig(
                id = uniqueId,
                name = name.trim(),
                baseUrl = cleanUrl,
                apiKey = apiKey.trim(),
                enabled = true,
                format = format
            )
            val updated = listOf(newProvider) + state.providers
            store.saveProviders(updated, builtInProviderIds)
            val all = assembleAllModels(state.freeModels, updated, state.combos, state.extensions)
            state.copy(providers = updated, allModels = all)
        }
        discoverModelsForProvider(uniqueId)
    }

    fun discoverModelsForProvider(providerId: String, onDone: ((String) -> Unit)? = null) {
        val provider = _uiState.value.providers.firstOrNull { it.id == providerId } ?: return
        viewModelScope.launch {
            val s = _uiState.value
            val isAr = s.settings.language == "ar"
            runCatching {
                transport.discoverAggregateModels(provider, s.settings)
            }.onSuccess { ids ->
                val msg = if (isAr) "تم اكتشاف ${ids.size} نموذج من ${provider.name}"
                else "Discovered ${ids.size} models from ${provider.name}"
                _uiState.update { state ->
                    val updated = state.providers.map { p ->
                        if (p.id == providerId) p.copy(discoveredModelIds = ids, enabled = true) else p
                    }
                    store.saveProviders(updated, builtInProviderIds)
                    val all = assembleAllModels(state.freeModels, updated, state.combos, state.extensions)
                    state.copy(providers = updated, allModels = all, statusBanner = msg)
                }
                onDone?.invoke(msg)
            }.onFailure { err ->
                val msg = if (isAr) "تعذّر جلب نماذج ${provider.name}: ${err.message}"
                else "Discovery failed for ${provider.name}: ${err.message}"
                _uiState.update { state ->
                    state.copy(statusBanner = msg)
                }
                onDone?.invoke(msg)
            }
        }
    }

    fun saveCombo(combo: FallbackCombo) {
        _uiState.update { state ->
            val existingIdx = state.combos.indexOfFirst { it.id == combo.id }
            val updated = state.combos.toMutableList().apply {
                if (existingIdx >= 0) set(existingIdx, combo) else add(0, combo)
            }
            store.saveCombos(updated)
            val all = assembleAllModels(state.freeModels, state.providers, updated, state.extensions)
            state.copy(combos = updated, allModels = all)
        }
    }

    fun deleteCombo(comboId: String) {
        _uiState.update { state ->
            val updated = state.combos.filterNot { it.id == comboId }
            store.saveCombos(updated)
            val all = assembleAllModels(state.freeModels, state.providers, updated, state.extensions)
            state.copy(combos = updated, allModels = all)
        }
    }

    // --- Settings & Local HTTP Gateway ---

    fun updateSettings(transform: (AppSettings) -> AppSettings) {
        val prev = _uiState.value.settings
        var next = transform(prev)
        val isAr = prev.language == "ar"
        var securityBanner: String? = null

        if (next.kiloBaseUrl.trim() != prev.kiloBaseUrl.trim()) {
            val err = runCatching {
                SecurityGuards.validateSafeHttpEndpoint(next.kiloBaseUrl, allowLocalCleartext = true)
            }.exceptionOrNull()
            if (err != null) {
                next = next.copy(kiloBaseUrl = prev.kiloBaseUrl)
                securityBanner = if (isAr) {
                    "عنوان Kilo Base URL غير آمن أو غير صالح: استخدم https:// أو عنوان شبكة محلية"
                } else {
                    "Unsafe or invalid Kilo Base URL: ${err.message}"
                }
            }
        }
        if (next.opencodeBaseUrl.trim() != prev.opencodeBaseUrl.trim()) {
            val err = runCatching {
                SecurityGuards.validateSafeHttpEndpoint(next.opencodeBaseUrl, allowLocalCleartext = true)
            }.exceptionOrNull()
            if (err != null) {
                next = next.copy(opencodeBaseUrl = prev.opencodeBaseUrl)
                securityBanner = if (isAr) {
                    "عنوان OpenCode Base URL غير آمن أو غير صالح: استخدم https:// أو عنوان شبكة محلية"
                } else {
                    "Unsafe or invalid OpenCode Base URL: ${err.message}"
                }
            }
        }
        if (next.proxyUrl.trim() != prev.proxyUrl.trim()) {
            val err = runCatching {
                OfmTransportEngine.parseProxySpec(next.proxyUrl)
            }.exceptionOrNull()
            if (err != null) {
                next = next.copy(proxyUrl = prev.proxyUrl)
                securityBanner = if (isAr) {
                    "عنوان الوسيط (Proxy) غير صالح: ${err.message}"
                } else {
                    "Invalid proxy URL: ${err.message}"
                }
            }
        }

        store.saveSettings(next)
        _uiState.update {
            it.copy(
                settings = next,
                deviceLanIp = detectDeviceLanIp(),
                statusBanner = securityBanner ?: it.statusBanner
            )
        }

        val gatewayConfigChanged = prev.gatewayPort != next.gatewayPort ||
            prev.lanRelayEnabled != next.lanRelayEnabled ||
            prev.lanPort != next.lanPort
        if (gatewayConfigChanged && _uiState.value.gatewayRunning) {
            startGatewayInternal(next)
        }
    }

    fun regenerateGatewayKey(forLan: Boolean) {
        val fresh = store.mintKey(if (forLan) "ofm-lan" else "ofm")
        updateSettings { if (forLan) it.copy(lanKey = fresh) else it.copy(gatewayKey = fresh) }
    }

    fun setGatewayRunning(enabled: Boolean) {
        if (enabled) {
            startGatewayInternal(_uiState.value.settings)
        } else {
            gatewayServer.stop()
            _uiState.update { it.copy(gatewayRunning = false, gatewayLanPort = null) }
        }
    }

    private fun startGatewayInternal(settings: AppSettings) {
        viewModelScope.launch(Dispatchers.IO) {
            val ok = gatewayServer.start(settings)
            _uiState.update {
                it.copy(
                    gatewayRunning = ok,
                    gatewayLocalPort = gatewayServer.activeLocalPort,
                    gatewayLanPort = gatewayServer.activeLanPort,
                    deviceLanIp = detectDeviceLanIp()
                )
            }
        }
    }

    fun clearUsageHistory() {
        store.saveUsageRecords(emptyList())
        _uiState.update { it.copy(usageRecords = emptyList()) }
    }

    private fun appendUsageRecord(record: UsageRecord) {
        _uiState.update { state ->
            val updated = (listOf(record) + state.usageRecords).take(350)
            store.saveUsageRecords(updated)
            state.copy(usageRecords = updated)
        }
    }

    private fun detectDeviceLanIp(): String {
        return runCatching {
            val interfaces = Collections.list(NetworkInterface.getNetworkInterfaces())
            for (intf in interfaces) {
                if (!intf.isUp || intf.isLoopback) continue
                for (addr in Collections.list(intf.inetAddresses)) {
                    if (addr.isLoopbackAddress) continue
                    val host = addr.hostAddress ?: continue
                    if (host.indexOf(':') < 0 && !host.startsWith("169.254.")) {
                        return@runCatching host
                    }
                }
            }
            "127.0.0.1"
        }.getOrDefault("127.0.0.1")
    }
}
