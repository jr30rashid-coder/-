package io.ebonyvinyl.ofm.mobile.data

import android.content.Context
import android.util.Base64
import io.ebonyvinyl.ofm.mobile.engine.CatalogEngine
import io.ebonyvinyl.ofm.mobile.engine.ExtensionEngine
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
import io.ebonyvinyl.ofm.mobile.model.UsageRecord
import io.ebonyvinyl.ofm.mobile.security.OfmSecretVault
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.SecureRandom

class OfmLocalStore(private val context: Context) {

    companion object {
        private const val CATALOG_CACHE_SCHEMA_VERSION = 2
        private const val COMBOS_SCHEMA_VERSION = 2
    }

    private val rootDir = File(context.filesDir, "ofm-mobile-store").apply { mkdirs() }
    private val settingsFile = File(rootDir, "settings.json")
    private val conversationsFile = File(rootDir, "conversations.json")
    private val providersStateFile = File(rootDir, "providers_state.json")
    private val combosFile = File(rootDir, "combos.json")
    private val catalogCacheFile = File(rootDir, "catalog_cache.json")
    private val usageFile = File(rootDir, "usage_log.json")
    private val sessionMapFile = File(rootDir, "session_map.json")
    private val extensionsStateFile = File(rootDir, "extensions_state.json")
    private val tgzReceiptFile = File(rootDir, "tgz_receipt.json")
    private val rng = SecureRandom()
    private val ioLock = Any()

    /**
     * Number of stored secrets that carried an `enc:v1:` envelope but could not be decrypted
     * (e.g. the AndroidKeyStore master key was invalidated after a lock-screen change or a
     * cross-device restore). The ViewModel surfaces this so the user can re-enter keys instead
     * of silently losing them.
     */
    @Volatile
    var lastSecretDecryptFailures: Int = 0
        private set

    /** Names of state files that were found corrupt and preserved as `<name>.corrupt-<ts>`. */
    @Volatile
    var lastQuarantinedFiles: List<String> = emptyList()
        private set

    /** True when at least one secret had to be stored WITHOUT AndroidKeyStore encryption. */
    @Volatile
    var secretStorageDegraded: Boolean = false
        private set

    private fun decryptSecret(stored: String): String {
        if (stored.isBlank()) return ""
        val plain = OfmSecretVault.decrypt(stored)
        if (plain.isEmpty() && OfmSecretVault.isEncryptedEnvelope(stored)) {
            lastSecretDecryptFailures += 1
        }
        return plain
    }

    fun mintKey(prefix: String = "ofm"): String {
        val bytes = ByteArray(24).also { rng.nextBytes(it) }
        val encoded = Base64.encodeToString(
            bytes,
            Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP
        )
        return "$prefix-$encoded"
    }

    fun loadAssetText(name: String): String {
        return context.assets.open(name).bufferedReader(Charsets.UTF_8).use { it.readText() }
    }

    fun loadSessionMap(): Map<String, String> {
        val root = readJsonObject(sessionMapFile) ?: return emptyMap()
        val sessionsObj = root.optJSONObject("sessions") ?: return emptyMap()
        val out = LinkedHashMap<String, String>()
        val keys = sessionsObj.keys()
        while (keys.hasNext()) {
            val k = keys.next()
            val v = sessionsObj.optString(k, "").trim()
            if (k.isNotBlank() && v.isNotBlank()) {
                out[k] = v
            }
        }
        return out
    }

    fun saveSessionMap(map: Map<String, String>) {
        val sessionsObj = JSONObject()
        for ((k, v) in map) {
            if (k.isNotBlank() && v.isNotBlank()) {
                sessionsObj.put(k, v)
            }
        }
        val root = JSONObject()
            .put("version", 2)
            .put("at", System.currentTimeMillis())
            .put("sessions", sessionsObj)
        atomicWrite(sessionMapFile, root.toString())
    }

    fun loadSettings(): AppSettings {
        val raw = readJsonObject(settingsFile)
        val storedGw = raw?.optString("gatewayKey", "").orEmpty()
        val storedLan = raw?.optString("lanKey", "").orEmpty()
        val gwKey = decryptSecret(storedGw).takeIf { it.isNotBlank() } ?: mintKey("ofm")
        val lanKey = decryptSecret(storedLan).takeIf { it.isNotBlank() } ?: mintKey("ofm-lan")
        val needsSecretMigration = raw != null && (
            !OfmSecretVault.isEncryptedEnvelope(storedGw) ||
                !OfmSecretVault.isEncryptedEnvelope(storedLan)
            )
        val favArr = raw?.optJSONArray("favoriteModelIds")
        val favs = HashSet<String>()
        if (favArr != null) {
            for (i in 0 until favArr.length()) {
                val id = favArr.optString(i, "").trim()
                if (id.isNotEmpty()) favs.add(id)
            }
        }
        val settings = if (raw == null) {
            AppSettings(gatewayKey = gwKey, lanKey = lanKey)
        } else {
            AppSettings(
                language = raw.optString("language", "ar"),
                themeMode = raw.optString("themeMode", "dark"),
                autoFailoverEnabled = raw.optBoolean("autoFailoverEnabled", true),
                streamRecoveryEnabled = raw.optBoolean("streamRecoveryEnabled", true),
                tokenSaverEnabled = raw.optBoolean("tokenSaverEnabled", true),
                tokenSaverConcisePrompt = raw.optBoolean("tokenSaverConcisePrompt", false),
                maxOutputTokens = raw.optInt("maxOutputTokens", 16384).coerceIn(256, 131072),
                kiloBaseUrl = raw.optString("kiloBaseUrl", "https://ai-gateway.kilo.ai/api/v1")
                    .ifBlank { "https://ai-gateway.kilo.ai/api/v1" },
                opencodeBaseUrl = raw.optString("opencodeBaseUrl", "https://opencode.ai")
                    .ifBlank { "https://opencode.ai" },
                proxyUrl = raw.optString("proxyUrl", ""),
                gatewayPort = raw.optInt("gatewayPort", 18900).coerceIn(1024, 65535),
                gatewayKey = gwKey,
                lanRelayEnabled = raw.optBoolean("lanRelayEnabled", false),
                lanPort = raw.optInt("lanPort", 18901).coerceIn(1024, 65535),
                lanKey = lanKey,
                keepAliveMode = raw.optString("keepAliveMode", "tasks").let {
                    if (it == "off" || it == "tasks" || it == "always") it else "tasks"
                },
                favoriteModelIds = favs
            )
        }
        if (raw == null || needsSecretMigration) saveSettings(settings)
        return settings
    }

    fun saveSettings(settings: AppSettings) {
        val safeGwKey = settings.gatewayKey.ifBlank { mintKey("ofm") }
        val safeLanKey = settings.lanKey.ifBlank { mintKey("ofm-lan") }
        val favArr = JSONArray()
        settings.favoriteModelIds.forEach { favArr.put(it) }
        val obj = JSONObject()
            .put("language", settings.language)
            .put("themeMode", settings.themeMode)
            .put("autoFailoverEnabled", settings.autoFailoverEnabled)
            .put("streamRecoveryEnabled", settings.streamRecoveryEnabled)
            .put("tokenSaverEnabled", settings.tokenSaverEnabled)
            .put("tokenSaverConcisePrompt", settings.tokenSaverConcisePrompt)
            .put("maxOutputTokens", settings.maxOutputTokens)
            .put("kiloBaseUrl", settings.kiloBaseUrl)
            .put("opencodeBaseUrl", settings.opencodeBaseUrl)
            .put("proxyUrl", settings.proxyUrl)
            .put("gatewayPort", settings.gatewayPort)
            .put("gatewayKey", OfmSecretVault.encrypt(safeGwKey).also {
                if (safeGwKey.isNotBlank() && it == safeGwKey) secretStorageDegraded = true
            })
            .put("lanRelayEnabled", settings.lanRelayEnabled)
            .put("lanPort", settings.lanPort)
            .put("lanKey", OfmSecretVault.encrypt(safeLanKey))
            .put("keepAliveMode", settings.keepAliveMode)
            .put("favoriteModelIds", favArr)
        atomicWrite(settingsFile, obj.toString(2))
    }

    fun loadProviders(): List<ProviderConfig> {
        val registryJson = runCatching { loadAssetText("providers_registry.json") }.getOrDefault("[]")
        val baseList = CatalogEngine.parseProvidersRegistry(registryJson)
        val builtInIds = baseList.map { it.id }.toSet()
        val savedRoot = readJsonObject(providersStateFile) ?: return baseList
        val savedMap = savedRoot.optJSONObject("providers") ?: return baseList
        var migratedSecrets = false

        val merged = baseList.map { base ->
            val override = savedMap.optJSONObject(base.id) ?: return@map base
            val discArr = override.optJSONArray("discoveredModelIds")
            val disc = ArrayList<String>()
            if (discArr != null) {
                for (i in 0 until discArr.length()) {
                    val v = discArr.optString(i, "").trim()
                    if (v.isNotEmpty()) disc.add(v)
                }
            }
            val rawKey = override.optString("apiKey", "")
            if (rawKey.isNotBlank() && !OfmSecretVault.isEncryptedEnvelope(rawKey)) {
                migratedSecrets = true
            }
            base.copy(
                customBaseUrl = override.optString("customBaseUrl", ""),
                apiKey = decryptSecret(rawKey),
                enabled = override.optBoolean("enabled", false),
                discoveredModelIds = disc
            )
        }.toMutableList()

        // Also restore any user-created custom providers
        val customArr = savedRoot.optJSONArray("customProviders")
        if (customArr != null) {
            for (i in 0 until customArr.length()) {
                val c = customArr.optJSONObject(i) ?: continue
                val id = c.optString("id", "").trim()
                if (id.isEmpty() || merged.any { it.id == id }) continue
                val discArr = c.optJSONArray("discoveredModelIds")
                val disc = ArrayList<String>()
                if (discArr != null) {
                    for (j in 0 until discArr.length()) {
                        val v = discArr.optString(j, "").trim()
                        if (v.isNotEmpty()) disc.add(v)
                    }
                }
                val rawKey = c.optString("apiKey", "")
                if (rawKey.isNotBlank() && !OfmSecretVault.isEncryptedEnvelope(rawKey)) {
                    migratedSecrets = true
                }
                merged.add(
                    0,
                    ProviderConfig(
                        id = id,
                        name = c.optString("name", id),
                        baseUrl = c.optString("baseUrl", ""),
                        customBaseUrl = c.optString("customBaseUrl", ""),
                        apiKey = decryptSecret(rawKey),
                        enabled = c.optBoolean("enabled", true),
                        format = c.optString("format", "openai-chat"),
                        notes = "Custom OpenAI/Anthropic provider",
                        discoveredModelIds = disc
                    )
                )
            }
        }
        if (migratedSecrets) {
            saveProviders(merged, builtInIds)
        }
        return merged
    }

    fun saveProviders(providers: List<ProviderConfig>, builtInIds: Set<String>) {
        val mapObj = JSONObject()
        val customArr = JSONArray()
        for (p in providers) {
            val discArr = JSONArray().apply { p.discoveredModelIds.forEach { put(it) } }
            val encryptedKey = OfmSecretVault.encrypt(p.apiKey)
            if (p.apiKey.isNotBlank() && encryptedKey == p.apiKey) secretStorageDegraded = true
            if (p.id in builtInIds) {
                if (p.apiKey.isNotBlank() || p.customBaseUrl.isNotBlank() || p.enabled || p.discoveredModelIds.isNotEmpty()) {
                    mapObj.put(
                        p.id,
                        JSONObject()
                            .put("customBaseUrl", p.customBaseUrl)
                            .put("apiKey", encryptedKey)
                            .put("enabled", p.enabled)
                            .put("discoveredModelIds", discArr)
                    )
                }
            } else {
                customArr.put(
                    JSONObject()
                        .put("id", p.id)
                        .put("name", p.name)
                        .put("baseUrl", p.baseUrl)
                        .put("customBaseUrl", p.customBaseUrl)
                        .put("apiKey", encryptedKey)
                        .put("enabled", p.enabled)
                        .put("format", p.format)
                        .put("discoveredModelIds", discArr)
                )
            }
        }
        val root = JSONObject()
            .put("providers", mapObj)
            .put("customProviders", customArr)
        atomicWrite(providersStateFile, root.toString(2))
    }

    private fun defaultSmartFreeCombo(): FallbackCombo = FallbackCombo(
        name = "smart-free",
        modelIds = listOf(
            "kilo-auto/free",
            "openrouter/free",
            "nvidia/nemotron-3.5-lightning:free",
            "deepseek-v4.1-flash-free",
            "glm-5.3-flash-free",
            "big-pickle"
        ),
        enabled = true
    )

    fun loadCombos(): List<FallbackCombo> {
        val root = readJsonObject(combosFile)
        val arr = root?.optJSONArray("combos")
        val savedVersion = root?.optInt("version", 1) ?: 1
        if (arr == null) {
            val defaults = listOf(defaultSmartFreeCombo())
            saveCombos(defaults)
            return defaults
        }
        val list = ArrayList<FallbackCombo>()
        for (i in 0 until arr.length()) {
            val c = arr.optJSONObject(i) ?: continue
            val mArr = c.optJSONArray("modelIds") ?: JSONArray()
            val models = ArrayList<String>()
            for (j in 0 until mArr.length()) {
                val id = mArr.optString(j, "").trim()
                if (id.isNotEmpty()) models.add(id)
            }
            val name = c.optString("name", "").trim()
            if (name.isNotEmpty()) {
                val migratedModels = if (savedVersion < COMBOS_SCHEMA_VERSION && name == "smart-free") {
                    defaultSmartFreeCombo().modelIds
                } else {
                    models
                }
                list.add(
                    FallbackCombo(
                        id = c.optString("id", name),
                        name = name,
                        modelIds = migratedModels,
                        enabled = c.optBoolean("enabled", true)
                    )
                )
            }
        }
        val result = list.ifEmpty { listOf(defaultSmartFreeCombo()) }
        if (savedVersion < COMBOS_SCHEMA_VERSION) {
            saveCombos(result)
        }
        return result
    }

    fun saveCombos(combos: List<FallbackCombo>) {
        val arr = JSONArray()
        for (c in combos) {
            val mArr = JSONArray().apply { c.modelIds.forEach { put(it) } }
            arr.put(
                JSONObject()
                    .put("id", c.id)
                    .put("name", c.name)
                    .put("enabled", c.enabled)
                    .put("modelIds", mArr)
            )
        }
        val root = JSONObject()
            .put("version", COMBOS_SCHEMA_VERSION)
            .put("combos", arr)
        atomicWrite(combosFile, root.toString(2))
    }

    fun loadCachedFreeModels(): List<ModelEntry> {
        val root = readJsonObject(catalogCacheFile) ?: return CatalogEngine.starterFreeModels()
        // Drop pre-v2 cache that contained non-free Kilo promotional entries (`isFree == false`)
        if (root.optInt("version", 1) < CATALOG_CACHE_SCHEMA_VERSION) {
            return CatalogEngine.starterFreeModels()
        }
        val arr = root.optJSONArray("models") ?: return CatalogEngine.starterFreeModels()
        val out = ArrayList<ModelEntry>()
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            val lane = runCatching { ChannelLane.valueOf(o.optString("lane", "KILO_FREE")) }
                .getOrDefault(ChannelLane.KILO_FREE)
            val efforts = ArrayList<String>()
            val efArr = o.optJSONArray("efforts")
            if (efArr != null) {
                for (j in 0 until efArr.length()) efforts.add(efArr.optString(j))
            }
            val entry = ModelEntry(
                id = o.optString("id"),
                name = o.optString("name"),
                lane = lane,
                providerId = o.optString("providerId"),
                wire = o.optString("wire", "chat"),
                contextWindow = o.optInt("contextWindow", 131072),
                maxOutput = o.optInt("maxOutput", 32768),
                vision = o.optBoolean("vision", false),
                reasoning = o.optBoolean("reasoning", true),
                efforts = efforts,
                effortDefault = o.optString("effortDefault", "high"),
                canDisableThinking = o.optBoolean("canDisableThinking", true),
                probeStatus = runCatching { ProbeStatus.valueOf(o.optString("probeStatus", "UNKNOWN")) }
                    .getOrDefault(ProbeStatus.UNKNOWN),
                latencyMs = if (o.has("latencyMs")) o.optLong("latencyMs") else null,
                ttftMs = if (o.has("ttftMs")) o.optLong("ttftMs") else null
            )
            if (entry.id.isNotBlank()) out.add(entry.copy(tags = CatalogEngine.computeTags(entry)))
        }
        return out.ifEmpty { CatalogEngine.starterFreeModels() }
    }

    fun saveCachedFreeModels(models: List<ModelEntry>) {
        val arr = JSONArray()
        for (m in models) {
            if (m.lane != ChannelLane.KILO_FREE && m.lane != ChannelLane.OPENCODE_FREE) continue
            val efArr = JSONArray().apply { m.efforts.forEach { put(it) } }
            val obj = JSONObject()
                .put("id", m.id)
                .put("name", m.name)
                .put("lane", m.lane.name)
                .put("providerId", m.providerId)
                .put("wire", m.wire)
                .put("contextWindow", m.contextWindow)
                .put("maxOutput", m.maxOutput)
                .put("vision", m.vision)
                .put("reasoning", m.reasoning)
                .put("efforts", efArr)
                .put("effortDefault", m.effortDefault)
                .put("canDisableThinking", m.canDisableThinking)
                .put("probeStatus", m.probeStatus.name)
            m.latencyMs?.let { obj.put("latencyMs", it) }
            m.ttftMs?.let { obj.put("ttftMs", it) }
            arr.put(obj)
        }
        val root = JSONObject()
            .put("version", CATALOG_CACHE_SCHEMA_VERSION)
            .put("models", arr)
        atomicWrite(catalogCacheFile, root.toString())
    }

    fun loadTgzReceipt(): ImportedTgzReceipt {
        val saved = readJsonObject(tgzReceiptFile)
        if (saved != null) {
            return ImportedTgzReceipt(
                packageName = saved.optString("packageName", "@ebony-vinyl/dsh-our-free-model"),
                packageVersion = saved.optString("packageVersion", "2.9.3"),
                bundleDigest = saved.optString("bundleDigest", ""),
                packageCount = saved.optInt("packageCount", 22),
                sourceFileName = saved.optString("sourceFileName", "ebony-vinyl-dsh-our-free-model-2.9.3.tgz"),
                importedAtMs = saved.optLong("importedAtMs", 0L),
                builtInPreloaded = saved.optBoolean("builtInPreloaded", false)
            )
        }
        val nativeBundle = runCatching { JSONObject(loadAssetText("ofm_native_v293_bundle.json")) }.getOrNull()
        return ImportedTgzReceipt(
            packageName = nativeBundle?.optString("package", "@ebony-vinyl/dsh-our-free-model").orEmpty(),
            packageVersion = nativeBundle?.optString("version", "2.9.3").orEmpty(),
            bundleDigest = nativeBundle?.optString("bundleDigest", "").orEmpty(),
            packageCount = nativeBundle?.optJSONArray("packages")?.length() ?: 22,
            sourceFileName = "ebony-vinyl-dsh-our-free-model-2.9.3.tgz",
            importedAtMs = 0L,
            builtInPreloaded = true
        )
    }

    fun saveTgzReceipt(receipt: ImportedTgzReceipt) {
        val obj = JSONObject()
            .put("packageName", receipt.packageName)
            .put("packageVersion", receipt.packageVersion)
            .put("bundleDigest", receipt.bundleDigest)
            .put("packageCount", receipt.packageCount)
            .put("sourceFileName", receipt.sourceFileName)
            .put("importedAtMs", receipt.importedAtMs)
            .put("builtInPreloaded", receipt.builtInPreloaded)
        atomicWrite(tgzReceiptFile, obj.toString(2))
    }

    fun loadExtensions(remoteRegistryJson: String? = null): List<OfmExtensionEntry> {
        val bundledJson = remoteRegistryJson
            ?: runCatching { loadAssetText("extensions_registry.json") }.getOrDefault("{}")
        val nativeV293Json = runCatching { loadAssetText("ofm_native_v293_bundle.json") }.getOrDefault("{}")
        val marketplaceRaw = ExtensionEngine.parseRegistryJson(bundledJson)
        // A remote registry is untrusted: for extensions that ship inside the app, keep the bundled
        // endpoint/origins/secret keys/wire so a changed registry cannot redirect API keys elsewhere.
        val marketplace = if (remoteRegistryJson != null) {
            val pinned = runCatching {
                ExtensionEngine.parseRegistryJson(loadAssetText("extensions_registry.json"))
            }.getOrDefault(emptyList()).associateBy { it.id }
            marketplaceRaw.map { entry ->
                val base = pinned[entry.id] ?: return@map entry
                entry.copy(
                    networkOrigins = base.networkOrigins,
                    defaultBaseUrl = base.defaultBaseUrl,
                    secretKeys = base.secretKeys,
                    defaultWire = base.defaultWire,
                    sha256 = base.sha256
                )
            }
        } else {
            marketplaceRaw
        }
        val nativeV293 = ExtensionEngine.parseNativeV293BundleJson(nativeV293Json)
        val builtIns = ExtensionEngine.builtInCoreExtensions()
        val combinedDefaults = ExtensionEngine.combineCatalogExtensions(builtIns, nativeV293, marketplace)

        val savedRoot = readJsonObject(extensionsStateFile)
        val savedMap = savedRoot?.optJSONObject("extensions")
        var migratedSecrets = false

        val mergedList = combinedDefaults.map { base ->
            if (base.builtIn) return@map base
            val ov = savedMap?.optJSONObject(base.id) ?: return@map base
            val cfgObj = ov.optJSONObject("config")
            val cfgMap = LinkedHashMap<String, String>()
            if (cfgObj != null) {
                val keys = cfgObj.keys()
                while (keys.hasNext()) {
                    val k = keys.next()
                    cfgMap[k] = cfgObj.optString(k, "")
                }
            }
            val secObj = ov.optJSONObject("secrets")
            val secMap = LinkedHashMap<String, String>()
            if (secObj != null) {
                val keys = secObj.keys()
                while (keys.hasNext()) {
                    val k = keys.next()
                    val rawVal = secObj.optString(k, "")
                    if (rawVal.isNotBlank() && !OfmSecretVault.isEncryptedEnvelope(rawVal)) {
                        migratedSecrets = true
                    }
                    secMap[k] = decryptSecret(rawVal)
                }
            }
            base.copy(
                version = ov.optString("version", base.version).ifBlank { base.version },
                sha256 = ov.optString("sha256", base.sha256).ifBlank { base.sha256 },
                sourceOrigin = ov.optString("sourceOrigin", base.sourceOrigin).ifBlank { base.sourceOrigin },
                installed = ov.optBoolean("installed", base.installed),
                enabled = ov.optBoolean("enabled", base.enabled),
                configValues = cfgMap,
                secretValues = secMap
            )
        }.toMutableList()

        // Restore any extra custom `.tgz` plugins not in bundled catalogs
        val customArr = savedRoot?.optJSONArray("customExtensions")
        if (customArr != null) {
            for (i in 0 until customArr.length()) {
                val c = customArr.optJSONObject(i) ?: continue
                val id = c.optString("id", "").trim()
                if (id.isEmpty() || mergedList.any { it.id == id }) continue
                val cfgObj = c.optJSONObject("config")
                val cfgMap = LinkedHashMap<String, String>()
                if (cfgObj != null) {
                    val keys = cfgObj.keys()
                    while (keys.hasNext()) {
                        val k = keys.next()
                        cfgMap[k] = cfgObj.optString(k, "")
                    }
                }
                val secObj = c.optJSONObject("secrets")
                val secMap = LinkedHashMap<String, String>()
                if (secObj != null) {
                    val keys = secObj.keys()
                    while (keys.hasNext()) {
                        val k = keys.next()
                        val rawVal = secObj.optString(k, "")
                        if (rawVal.isNotBlank() && !OfmSecretVault.isEncryptedEnvelope(rawVal)) {
                            migratedSecrets = true
                        }
                        secMap[k] = decryptSecret(rawVal)
                    }
                }
                val secKeysArr = c.optJSONArray("secretKeys") ?: JSONArray()
                val secKeys = ArrayList<String>()
                for (j in 0 until secKeysArr.length()) {
                    val s = secKeysArr.optString(j, "").trim()
                    if (s.isNotEmpty()) secKeys.add(s)
                }
                mergedList.add(
                    OfmExtensionEntry(
                        id = id,
                        name = c.optString("name", id),
                        arabicTitle = c.optString("arabicTitle", id),
                        arabicDescription = c.optString("arabicDescription", ""),
                        version = c.optString("version", "0.1.0"),
                        kind = c.optString("kind", "enhancement"),
                        description = c.optString("description", ""),
                        author = c.optString("author", "Imported .tgz"),
                        sha256 = c.optString("sha256", ""),
                        installed = c.optBoolean("installed", true),
                        enabled = c.optBoolean("enabled", true),
                        secretKeys = secKeys,
                        configValues = cfgMap,
                        secretValues = secMap,
                        defaultWire = c.optString("defaultWire", "chat"),
                        defaultBaseUrl = c.optString("defaultBaseUrl", ""),
                        sourceOrigin = "imported-tgz",
                        schemaVersion = c.optInt("schemaVersion", 3)
                    )
                )
            }
        }
        if (migratedSecrets && remoteRegistryJson == null) {
            saveExtensions(mergedList)
        }
        return mergedList
    }

    fun saveExtensions(extensions: List<OfmExtensionEntry>) {
        val defaultIds = runCatching {
            val bundledJson = loadAssetText("extensions_registry.json")
            val nativeV293Json = loadAssetText("ofm_native_v293_bundle.json")
            ExtensionEngine.combineCatalogExtensions(
                ExtensionEngine.builtInCoreExtensions(),
                ExtensionEngine.parseNativeV293BundleJson(nativeV293Json),
                ExtensionEngine.parseRegistryJson(bundledJson)
            ).map { it.id }.toSet()
        }.getOrDefault(emptySet())

        val mapObj = JSONObject()
        val customArr = JSONArray()
        for (ext in extensions) {
            if (ext.builtIn) continue
            val cfgObj = JSONObject()
            ext.configValues.forEach { (k, v) -> cfgObj.put(k, v) }
            val secObj = JSONObject()
            ext.secretValues.forEach { (k, v) -> secObj.put(k, OfmSecretVault.encrypt(v)) }
            if (ext.id in defaultIds) {
                mapObj.put(
                    ext.id,
                    JSONObject()
                        .put("version", ext.version)
                        .put("sha256", ext.sha256)
                        .put("sourceOrigin", ext.sourceOrigin)
                        .put("installed", ext.installed)
                        .put("enabled", ext.enabled)
                        .put("config", cfgObj)
                        .put("secrets", secObj)
                )
            } else {
                val secKeysArr = JSONArray().apply { ext.secretKeys.forEach { put(it) } }
                customArr.put(
                    JSONObject()
                        .put("id", ext.id)
                        .put("name", ext.name)
                        .put("arabicTitle", ext.arabicTitle)
                        .put("arabicDescription", ext.arabicDescription)
                        .put("version", ext.version)
                        .put("kind", ext.kind)
                        .put("description", ext.description)
                        .put("author", ext.author)
                        .put("sha256", ext.sha256)
                        .put("installed", ext.installed)
                        .put("enabled", ext.enabled)
                        .put("secretKeys", secKeysArr)
                        .put("config", cfgObj)
                        .put("secrets", secObj)
                        .put("defaultWire", ext.defaultWire)
                        .put("defaultBaseUrl", ext.defaultBaseUrl)
                        .put("schemaVersion", ext.schemaVersion)
                )
            }
        }
        val root = JSONObject()
            .put("extensions", mapObj)
            .put("customExtensions", customArr)
        atomicWrite(extensionsStateFile, root.toString(2))
    }

    fun loadConversations(): List<ChatConversation> {
        val root = readJsonObject(conversationsFile) ?: return emptyList()
        val arr = root.optJSONArray("conversations") ?: return emptyList()
        val list = ArrayList<ChatConversation>()
        for (i in 0 until arr.length()) {
            val c = arr.optJSONObject(i) ?: continue
            val msgsArr = c.optJSONArray("messages") ?: JSONArray()
            val msgs = ArrayList<ChatMessage>()
            for (j in 0 until msgsArr.length()) {
                val m = msgsArr.optJSONObject(j) ?: continue
                val attArr = m.optJSONArray("attachments") ?: JSONArray()
                val atts = ArrayList<ChatAttachment>()
                for (k in 0 until attArr.length()) {
                    val a = attArr.optJSONObject(k) ?: continue
                    atts.add(
                        ChatAttachment(
                            id = a.optString("id"),
                            kind = a.optString("kind", "file"),
                            name = a.optString("name", "attachment"),
                            mimeType = a.optString("mimeType", "application/octet-stream"),
                            sizeBytes = a.optInt("sizeBytes", 0),
                            base64Data = a.optString("base64Data", ""),
                            textContent = a.optString("textContent", "")
                        )
                    )
                }
                msgs.add(
                    ChatMessage(
                        id = m.optString("id"),
                        role = m.optString("role", "user"),
                        content = m.optString("content", ""),
                        attachments = atts,
                        reasoning = m.optString("reasoning", ""),
                        modelId = m.optString("modelId", ""),
                        lane = m.optString("lane", ""),
                        switchedFromModelId = if (m.has("switchedFromModelId") && !m.isNull("switchedFromModelId")) {
                            m.optString("switchedFromModelId").takeIf { it.isNotBlank() }
                        } else null,
                        timestamp = m.optLong("timestamp", System.currentTimeMillis()),
                        inputTokens = m.optInt("inputTokens", 0),
                        outputTokens = m.optInt("outputTokens", 0),
                        reasoningTokens = m.optInt("reasoningTokens", 0),
                        ttftMs = if (m.has("ttftMs")) m.optLong("ttftMs") else null,
                        tokensPerSec = if (m.has("tokensPerSec")) m.optDouble("tokensPerSec") else null,
                        recovered = m.optBoolean("recovered", false),
                        error = if (m.has("error") && !m.isNull("error")) m.optString("error") else null
                    )
                )
            }
            list.add(
                ChatConversation(
                    id = c.optString("id"),
                    title = c.optString("title", "محادثة جديدة"),
                    createdAt = c.optLong("createdAt", System.currentTimeMillis()),
                    updatedAt = c.optLong("updatedAt", System.currentTimeMillis()),
                    systemPrompt = c.optString("systemPrompt", ""),
                    selectedModelId = c.optString("selectedModelId", ""),
                    effort = c.optString("effort", "auto"),
                    messages = msgs
                )
            )
        }
        return list.sortedByDescending { it.updatedAt }
    }

    fun saveConversations(conversations: List<ChatConversation>) {
        val arr = JSONArray()
        for (c in conversations.take(60)) {
            val msgsArr = JSONArray()
            for (m in c.messages) {
                val attArr = JSONArray()
                for (a in m.attachments.take(6)) {
                    attArr.put(
                        JSONObject()
                            .put("id", a.id)
                            .put("kind", a.kind)
                            .put("name", a.name)
                            .put("mimeType", a.mimeType)
                            .put("sizeBytes", a.sizeBytes)
                            .put("base64Data", a.base64Data.take(400_000))
                            .put("textContent", a.textContent.take(65_536))
                    )
                }
                val mObj = JSONObject()
                    .put("id", m.id)
                    .put("role", m.role)
                    .put("content", m.content)
                    .put("attachments", attArr)
                    .put("reasoning", m.reasoning)
                    .put("modelId", m.modelId)
                    .put("lane", m.lane)
                    .put("timestamp", m.timestamp)
                    .put("inputTokens", m.inputTokens)
                    .put("outputTokens", m.outputTokens)
                    .put("reasoningTokens", m.reasoningTokens)
                    .put("recovered", m.recovered)
                m.switchedFromModelId?.let { mObj.put("switchedFromModelId", it) }
                m.ttftMs?.let { mObj.put("ttftMs", it) }
                m.tokensPerSec?.let { if (it.isFinite()) mObj.put("tokensPerSec", it) }
                m.error?.let { mObj.put("error", it) }
                msgsArr.put(mObj)
            }
            arr.put(
                JSONObject()
                    .put("id", c.id)
                    .put("title", c.title)
                    .put("createdAt", c.createdAt)
                    .put("updatedAt", c.updatedAt)
                    .put("systemPrompt", c.systemPrompt)
                    .put("selectedModelId", c.selectedModelId)
                    .put("effort", c.effort)
                    .put("messages", msgsArr)
            )
        }
        atomicWrite(conversationsFile, JSONObject().put("conversations", arr).toString())
    }

    fun loadUsageRecords(): List<UsageRecord> {
        val root = readJsonObject(usageFile) ?: return emptyList()
        val arr = root.optJSONArray("records") ?: return emptyList()
        val out = ArrayList<UsageRecord>()
        for (i in 0 until arr.length()) {
            val r = arr.optJSONObject(i) ?: continue
            out.add(
                UsageRecord(
                    id = r.optString("id"),
                    timestamp = r.optLong("timestamp"),
                    modelId = r.optString("modelId"),
                    lane = r.optString("lane"),
                    success = r.optBoolean("success", true),
                    recovered = r.optBoolean("recovered", false),
                    durationMs = r.optLong("durationMs", 0L),
                    ttftMs = if (r.has("ttftMs")) r.optLong("ttftMs") else null,
                    inputTokens = r.optInt("inputTokens", 0),
                    outputTokens = r.optInt("outputTokens", 0),
                    reasoningTokens = r.optInt("reasoningTokens", 0),
                    errorSummary = if (r.has("errorSummary")) r.optString("errorSummary") else null
                )
            )
        }
        return out
    }

    fun saveUsageRecords(records: List<UsageRecord>) {
        val arr = JSONArray()
        for (r in records.take(400)) {
            val o = JSONObject()
                .put("id", r.id)
                .put("timestamp", r.timestamp)
                .put("modelId", r.modelId)
                .put("lane", r.lane)
                .put("success", r.success)
                .put("recovered", r.recovered)
                .put("durationMs", r.durationMs)
                .put("inputTokens", r.inputTokens)
                .put("outputTokens", r.outputTokens)
                .put("reasoningTokens", r.reasoningTokens)
            r.ttftMs?.let { o.put("ttftMs", it) }
            r.errorSummary?.let { o.put("errorSummary", it) }
            arr.put(o)
        }
        atomicWrite(usageFile, JSONObject().put("records", arr).toString())
    }

    private fun readJsonObject(file: File): JSONObject? = synchronized(ioLock) {
        if (!file.exists()) return null
        val raw = runCatching { file.readText(Charsets.UTF_8) }.getOrNull()
        val parsed = StoreFileRecovery.parseObject(raw)
        if (parsed == null) {
            // Preserve the damaged bytes instead of letting the next save overwrite them.
            val quarantined = StoreFileRecovery.quarantine(file)
            if (quarantined != null) {
                lastQuarantinedFiles = lastQuarantinedFiles + quarantined.name
            }
        }
        return parsed
    }

    private fun atomicWrite(target: File, content: String) = synchronized(ioLock) {
        val tmp = File(target.parentFile, "${target.name}.tmp")
        val bytes = content.toByteArray(Charsets.UTF_8)
        // Write + fsync the temporary file first so a crash cannot leave a half-written state file.
        java.io.FileOutputStream(tmp).use { out ->
            out.write(bytes)
            out.flush()
            runCatching { out.fd.sync() }
        }
        if (target.isFile) {
            // Keep the previous good revision: a single bad write is never fatal.
            runCatching { target.copyTo(File(target.parentFile, "${target.name}.bak"), overwrite = true) }
        }
        if (!tmp.renameTo(target)) {
            runCatching { target.writeText(content, Charsets.UTF_8) }
            tmp.delete()
        }
    }
}
