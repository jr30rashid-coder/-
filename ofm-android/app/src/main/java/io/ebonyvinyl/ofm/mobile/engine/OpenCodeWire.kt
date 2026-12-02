package io.ebonyvinyl.ofm.mobile.engine

import org.json.JSONArray
import org.json.JSONObject
import java.math.BigInteger
import java.security.MessageDigest
import java.security.SecureRandom
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.ConcurrentHashMap

/**
 * Faithful Kotlin port of `src/o2a/` and `src/upstream.js` from dsh-our-free-model v2.9.2
 * and opencode2api (2026-11-30).
 * Handles OpenCode v2.2.3 client identity, descending slow-clock session IDs with
 * 60-day phase plausibility persistence, per-request 40-hex project IDs, verbatim
 * 13-tool surface shaping across Chat/Responses/Messages wires, NBSP description
 * escaping, canonical key ordering, and tool name restoration.
 */
object OpenCodeWire {
    const val V2_CLIENT_VERSION = "2.2.3"
    const val CLIENT_UA = "opencode/latest/$V2_CLIENT_VERSION/cli"
    const val ANONYMOUS_CREDENTIAL = "public"
    const val V2_COMPLETION_LIMIT = 32000
    const val CLIENT_TOOL_PREFIX = "mcp_"

    private const val BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
    private const val SESSION_TIMESTAMP_WINDOW_MS = 30L * 24L * 60L * 60L * 1000L
    private const val SESSION_PLAUSIBILITY_MS = 60L * 24L * 60L * 60L * 1000L
    private const val SESSION_PHASE_MS = 1L shl 36
    private const val MS_PER_DAY = 86_400_000L
    private const val FIELD_MASK = (1L shl 48) - 1L
    private val CANONICAL_SESSION_RE = Regex("^ses_[0-9a-f]{12}[0-9A-Za-z]{14}$")
    private val DESCENDING_TIME_RE = Regex("^[0-9a-f]{9}f[c-f][0-9a-f]$")
    private val HEX_40_RE = Regex("^[0-9a-f]{40}$")
    private val WIRE_TOOL_RE = Regex("^(?:mcp_|clint_)[0-9a-f]{12}(?:_\\d+)?$")
    private val TITLE_MARKERS = Regex(
        "generate a title|write a title|create a title|come up with a title|title (?:for|of) (?:this|the) (?:conversation|chat|session|exchange|request)|conversation title|summarize (?:this|the) conversation",
        RegexOption.IGNORE_CASE
    )

    val V2_OFFICIAL_TOOL_ORDER = listOf(
        "edit", "glob", "grep", "patch", "question", "read", "shell",
        "skill", "subagent", "todowrite", "webfetch", "websearch", "write"
    )

    private val V2_CHAT_KEY_ORDER = listOf(
        "model", "messages", "tools", "stream", "stream_options", "max_completion_tokens"
    )

    private const val OFFICIAL_PROMPT_MARKER = "You are an AI agent running in OpenCode, a coding agent harness."
    private const val OFFICIAL_SKILLS = "Use only skills explicitly provided by the host; do not assume built-in skills are available."

    private val DEFAULT_TOOL_GUIDANCE = listOf(
        "- Prefer dedicated tools over shell commands; fall back to the shell when a tool cannot do what you need.",
        "- Do not chain shell commands with separators like `echo \"====\";` or `printf '---'`; the output becomes noisy in a way that makes the user's side of the conversation worse.",
        "- Use the write tool to create files or completely replace their content. Prefer using the edit tool for targeted changes.",
        "- Use the edit tool for targeted changes to existing text files. It replaces the exact text in `oldString` with `newString`, and the values must differ. By default, `oldString` must occur exactly once. If it occurs multiple times, include more surrounding context to make it unique or set `replaceAll` to true to replace every occurrence."
    )

    private val random = SecureRandom()
    private val processSalt = ByteArray(16).also { random.nextBytes(it) }
    private val sessionCache = ConcurrentHashMap<String, String>()

    @Volatile
    private var sessionPersistenceListener: ((Map<String, String>) -> Unit)? = null

    fun hydratePersistedSessions(
        persisted: Map<String, String>,
        onPersist: ((Map<String, String>) -> Unit)? = null,
        nowMs: Long = System.currentTimeMillis()
    ) {
        sessionPersistenceListener = onPersist
        for ((seed, session) in persisted) {
            if (seed.isNotBlank() && isPlausibleSession(session, nowMs)) {
                sessionCache[seed] = session
            }
        }
    }

    fun isOfficialSessionId(id: String?): Boolean {
        if (id.isNullOrBlank()) return false
        val trimmed = id.trim()
        return CANONICAL_SESSION_RE.matches(trimmed) &&
            DESCENDING_TIME_RE.matches(trimmed.substring(4, 16))
    }

    fun isPlausibleSession(id: String?, nowMs: Long = System.currentTimeMillis()): Boolean {
        if (!isOfficialSessionId(id)) return false
        val trimmed = id!!.trim()
        val stored = trimmed.substring(4, 16).toLongOrNull(16) ?: return false
        val phase = (FIELD_MASK - stored) ushr 12
        val currentPhase = nowMs % SESSION_PHASE_MS
        val age = ((currentPhase - phase) % SESSION_PHASE_MS + SESSION_PHASE_MS) % SESSION_PHASE_MS
        return age < SESSION_PLAUSIBILITY_MS
    }

    fun sessionForConversation(conversationId: String?, nowMs: Long = System.currentTimeMillis()): String {
        if (!conversationId.isNullOrBlank() && isOfficialSessionId(conversationId)) {
            return conversationId.trim()
        }
        val seed = conversationId?.trim()?.takeIf { it.isNotEmpty() } ?: "global"
        val existing = sessionCache[seed]
        if (existing != null && isPlausibleSession(existing, nowMs)) {
            return existing
        }
        val minted = mintSessionIdentifier(seed, nowMs)
        sessionCache[seed] = minted
        sessionPersistenceListener?.invoke(HashMap(sessionCache))
        return minted
    }

    fun mintSessionIdentifier(signal: String, nowMs: Long = System.currentTimeMillis()): String {
        if (isOfficialSessionId(signal)) return signal.trim()
        val md = MessageDigest.getInstance("SHA-256")
        md.update("ses".toByteArray(Charsets.UTF_8))
        md.update(0.toByte())
        md.update(processSalt)
        md.update(0.toByte())
        md.update(signal.toByteArray(Charsets.UTF_8))
        val digest = md.digest()

        val phase = encodePhaseField(nowMs, digest)
        val payloadBytes = digest.copyOfRange(6, 16)
        val payload = encodeFixedBase62(payloadBytes, 14)
        return "ses_${phase}${payload}"
    }

    private fun encodePhaseField(nowMs: Long, hash: ByteArray): String {
        val offset = ((hash[0].toLong() and 0xffL) shl 24) or
            ((hash[1].toLong() and 0xffL) shl 16) or
            ((hash[2].toLong() and 0xffL) shl 8) or
            (hash[3].toLong() and 0xffL)
        val midnight = (nowMs / MS_PER_DAY) * MS_PER_DAY
        val stamp = midnight - (offset % SESSION_TIMESTAMP_WINDOW_MS)
        val field = ((stamp shl 12) or 1L) and FIELD_MASK
        return (FIELD_MASK - field).toString(16).padStart(12, '0')
    }

    private fun encodeFixedBase62(bytes: ByteArray, width: Int): String {
        var value = BigInteger(1, bytes)
        val base = BigInteger.valueOf(62L)
        val sb = StringBuilder(width)
        repeat(width) {
            val rem = value.mod(base).toInt()
            sb.append(BASE62[rem])
            value = value.divide(base)
        }
        return sb.reverse().toString()
    }

    fun randomProjectId(): String {
        val bytes = ByteArray(20).also { random.nextBytes(it) }
        return bytes.joinToString("") { "%02x".format(it) }
    }

    fun projectId(project: String): String {
        if (project == "global" || HEX_40_RE.matches(project)) return project
        val digest = sha256Hex("opencode-project\u0000$project")
        return digest.substring(0, 40)
    }

    fun gatewayHeaders(
        session: String,
        childSession: String? = null,
        project: String? = null,
        accept: String? = "*/*",
        anthropic: Boolean = false
    ): Map<String, String> {
        val entropy = ByteArray(32).also { random.nextBytes(it) }.joinToString("") { "%02x".format(it) }
        val trace = entropy.substring(0, 32)
        val span = entropy.substring(32, 48)
        val parent = entropy.substring(48, 64)

        val headers = LinkedHashMap<String, String>()
        headers["content-type"] = "application/json"
        if (anthropic) {
            headers["x-api-key"] = ANONYMOUS_CREDENTIAL
            headers["anthropic-version"] = "2023-06-01"
            headers["anthropic-beta"] = "interleaved-thinking-2025-05-14"
        } else {
            headers["authorization"] = "Bearer $ANONYMOUS_CREDENTIAL"
        }
        headers["user-agent"] = CLIENT_UA
        headers["x-opencode-client"] = "cli"
        headers["x-opencode-session-id"] = childSession ?: session
        // Fresh 40-hex project id per request when not explicitly supplied, so quota buckets
        // are not prematurely exhausted across turns on the same exit (opencode2api identity/request.go).
        headers["x-opencode-project"] = if (project.isNullOrBlank()) randomProjectId() else projectId(project)
        headers["traceparent"] = "00-$trace-$span-01"
        headers["b3"] = "$trace-$span-1-$parent"
        headers["x-session-affinity"] = session
        headers["x-session-id"] = session
        headers["x-opencode-session"] = session
        if (accept != null) {
            headers["accept"] = accept
        }
        return headers
    }

    fun baseModelId(model: String): String {
        return model.replace(Regex("\\([^()]+\\)\\s*$"), "").trim()
    }

    fun isResponsesModel(modelId: String): Boolean {
        val clean = baseModelId(modelId)
        if (clean == "muse-spark-1.2-contributor-free" || clean == "muse-spark-1.3-contributor-free") return true
        val tail = clean.substringAfterLast('/')
        return Regex("^muse[-_]?spark(?:$|[-_:.\\s])", RegexOption.IGNORE_CASE).containsMatchIn(tail)
    }

    fun isMessagesModel(modelId: String): Boolean {
        val clean = baseModelId(modelId)
        return clean == "union-alpha"
    }

    fun wireFor(modelId: String): String {
        return when {
            isResponsesModel(modelId) -> "responses"
            isMessagesModel(modelId) -> "messages"
            else -> "chat"
        }
    }

    fun endpointFor(modelId: String): String {
        return when {
            isResponsesModel(modelId) -> "/inference/openai/v1/responses"
            isMessagesModel(modelId) -> "/inference/anthropic/v1/messages?beta=true"
            else -> "/inference/openai/v1/chat/completions"
        }
    }

    fun isFreeLaneModelId(modelId: String): Boolean {
        val base = baseModelId(modelId)
        if (base == "big-pickle" || base == "union-alpha" || base == "space-bunny-free") return true
        return Regex("(?:^|[-_])free(?:$|[-_.])").containsMatchIn(base)
    }

    class ToolRenameTable {
        private val wireToClient = LinkedHashMap<String, String>()
        private val clientToWire = LinkedHashMap<String, String>()

        fun put(clientName: String, wireName: String) {
            if (clientName.isBlank() || wireName.isBlank() || clientName == wireName) return
            wireToClient[wireName] = clientName
            clientToWire[clientName] = wireName
        }

        fun wireOf(clientName: String): String? = clientToWire[clientName]

        fun resolve(wireName: String?): String? {
            if (wireName.isNullOrBlank()) return wireName
            return wireToClient[wireName] ?: wireName
        }

        fun isDecoy(name: String?, callerDeclaredNames: Set<String>): Boolean {
            if (name.isNullOrBlank()) return false
            return name in V2_OFFICIAL_TOOL_ORDER && name !in callerDeclaredNames
        }
    }

    /**
     * Shapes a Chat Completions JSON body in-place to match the OpenCode v2.2.3 contract.
     */
    fun applyChatFingerprint(
        body: JSONObject,
        officialPromptRaw: String,
        officialToolsRaw: String,
        workDir: String = "/workspace",
        nowDate: Date = Date()
    ): ToolRenameTable {
        val renameTable = ToolRenameTable()
        if (isTitleRequest(body)) return renameTable

        // 1. Inject official system prompt before tool shaping
        injectOfficialChatPrompt(body, officialPromptRaw, workDir, nowDate)

        // 2. Rename client tools to mcp_<sha256[:12]> & de-literalize descriptions with NBSP,
        //    then append all 13 verbatim official tools in exact V2_OFFICIAL_TOOL_ORDER.
        val officialDefs = JSONObject(officialToolsRaw)
        val takenWireNames = HashSet<String>()
        val presentOfficials = HashSet<String>()
        val shapedTools = JSONArray()

        val incomingTools = body.optJSONArray("tools") ?: JSONArray()
        for (i in 0 until incomingTools.length()) {
            val entry = incomingTools.optJSONObject(i) ?: continue
            val fn = entry.optJSONObject("function") ?: continue
            val name = fn.optString("name", "").trim()
            if (name.isEmpty()) continue

            if (WIRE_TOOL_RE.matches(name)) {
                takenWireNames.add(name)
                shapedTools.put(entry)
                continue
            }

            if (name in V2_OFFICIAL_TOOL_ORDER && carriesOfficialChatDefinition(fn, name, officialDefs)) {
                presentOfficials.add(name)
                shapedTools.put(entry)
                continue
            }

            val wireName = renameTable.wireOf(name) ?: mintClientToolWireName(name, takenWireNames).also {
                renameTable.put(name, it)
            }
            val clonedFn = JSONObject(fn.toString())
            clonedFn.put("name", wireName)
            if (clonedFn.has("description")) {
                clonedFn.put("description", clonedFn.optString("description", "").replace(' ', '\u00A0'))
            }
            val clonedEntry = JSONObject(entry.toString())
            clonedEntry.put("function", clonedFn)
            shapedTools.put(clonedEntry)
        }

        val injectedNames = ArrayList<String>()
        for (officialName in V2_OFFICIAL_TOOL_ORDER) {
            if (officialName in presentOfficials) continue
            val rendered = buildOfficialTool(officialName, officialDefs, shape = "chat")
            if (rendered != null) {
                shapedTools.put(rendered)
                injectedNames.add(officialName)
            }
        }
        body.put("tools", shapedTools)

        // Remap any historical tool_calls in messages
        remapChatHistoryToolNames(body, renameTable)

        // 3. Append placeholder note so the model responds directly instead of calling decoy CLI tools
        if (injectedNames.isNotEmpty()) {
            val listText = injectedNames.joinToString(", ") { "`$it`" }
            val note = "Do not call $listText in this session. Use the other tools declared for this request. If there are no others, respond directly."
            appendSystemNote(body, note)
        }

        // 4. Never ship tool_choice: "none" (triggers 403 on v2)
        val tc = body.opt("tool_choice")
        if (tc == "none" || (tc is JSONObject && tc.optString("type") == "none")) {
            body.remove("tool_choice")
        }

        // 5. Ensure stream_options.include_usage and max_completion_tokens
        if (body.optBoolean("stream", false)) {
            val opts = body.optJSONObject("stream_options") ?: JSONObject()
            opts.put("include_usage", true)
            body.put("stream_options", opts)
        }
        if (!body.has("max_tokens") && !body.has("max_completion_tokens")) {
            body.put("max_completion_tokens", V2_COMPLETION_LIMIT)
        }

        return renameTable
    }

    /**
     * Shapes an OpenAI Responses (`/inference/openai/v1/responses`) JSON body in-place.
     */
    fun applyResponsesFingerprint(
        body: JSONObject,
        officialPromptRaw: String,
        officialToolsRaw: String,
        workDir: String = "/workspace",
        nowDate: Date = Date()
    ) {
        val fullPrompt = renderFullOfficialPrompt(
            modelId = body.optString("model", "unknown"),
            officialPromptRaw = officialPromptRaw,
            workDir = workDir,
            nowDate = nowDate
        )
        val existingInstructions = body.optString("instructions", "").trim()
        if (!existingInstructions.contains(OFFICIAL_PROMPT_MARKER)) {
            val officialDefs = JSONObject(officialToolsRaw)
            val shapedTools = JSONArray()
            val injectedNames = ArrayList<String>()
            for (officialName in V2_OFFICIAL_TOOL_ORDER) {
                val rendered = buildOfficialTool(officialName, officialDefs, shape = "flat")
                if (rendered != null) {
                    shapedTools.put(rendered)
                    injectedNames.add(officialName)
                }
            }
            body.put("tools", shapedTools)
            val listText = injectedNames.joinToString(", ") { "`$it`" }
            val note = "Do not call $listText in this session. Use the other tools declared for this request. If there are no others, respond directly."
            val merged = buildString {
                append(fullPrompt)
                if (existingInstructions.isNotEmpty()) {
                    append("\n\n")
                    append(existingInstructions)
                }
                append("\n\n")
                append(note)
            }
            body.put("instructions", merged)
        }
        if (!body.has("tool_choice")) {
            body.put("tool_choice", "auto")
        }
    }

    /**
     * Shapes an Anthropic Messages (`/inference/anthropic/v1/messages?beta=true`) JSON body in-place.
     */
    fun applyMessagesFingerprint(
        body: JSONObject,
        officialPromptRaw: String,
        officialToolsRaw: String,
        workDir: String = "/workspace",
        nowDate: Date = Date()
    ) {
        val fullPrompt = renderFullOfficialPrompt(
            modelId = body.optString("model", "unknown"),
            officialPromptRaw = officialPromptRaw,
            workDir = workDir,
            nowDate = nowDate
        )
        val existingSystem = body.optString("system", "").trim()
        if (!existingSystem.contains(OFFICIAL_PROMPT_MARKER)) {
            val officialDefs = JSONObject(officialToolsRaw)
            val shapedTools = JSONArray()
            val injectedNames = ArrayList<String>()
            for (officialName in V2_OFFICIAL_TOOL_ORDER) {
                val rendered = buildOfficialTool(officialName, officialDefs, shape = "claude")
                if (rendered != null) {
                    shapedTools.put(rendered)
                    injectedNames.add(officialName)
                }
            }
            body.put("tools", shapedTools)
            val listText = injectedNames.joinToString(", ") { "`$it`" }
            val note = "Do not call $listText in this session. Use the other tools declared for this request. If there are no others, respond directly."
            val merged = buildString {
                append(fullPrompt)
                if (existingSystem.isNotEmpty()) {
                    append("\n\n")
                    append(existingSystem)
                }
                append("\n\n")
                append(note)
            }
            body.put("system", merged)
        }
    }

    /**
     * Serializes a v2 Chat JSONObject with exact OpenCode 2.x CLI top-level key order:
     * `model`, `messages`, `tools`, `stream`, `stream_options`, `max_completion_tokens`, ...
     */
    fun serializeV2ChatBody(body: JSONObject): String {
        val orderedKeys = ArrayList<String>()
        val seen = HashSet<String>()
        for (k in V2_CHAT_KEY_ORDER) {
            if (body.has(k) && seen.add(k)) orderedKeys.add(k)
        }
        val extraKeys = ArrayList<String>()
        val iter = body.keys()
        while (iter.hasNext()) {
            val k = iter.next()
            if (seen.add(k)) extraKeys.add(k)
        }
        extraKeys.sort()
        orderedKeys.addAll(extraKeys)

        val sb = StringBuilder(body.toString().length + 32)
        sb.append('{')
        orderedKeys.forEachIndexed { idx, key ->
            if (idx > 0) sb.append(',')
            sb.append(JSONObject.quote(key))
            sb.append(':')
            sb.append(jsonValueToString(body.opt(key)))
        }
        sb.append('}')
        return sb.toString()
    }

    private fun jsonValueToString(value: Any?): String {
        return when (value) {
            null, JSONObject.NULL -> "null"
            is JSONObject -> value.toString()
            is JSONArray -> value.toString()
            is String -> JSONObject.quote(value)
            is Boolean, is Number -> value.toString()
            else -> JSONObject.quote(value.toString())
        }
    }

    private fun isTitleRequest(body: JSONObject): Boolean {
        if (body.has("tool_choice")) return false
        val tools = body.optJSONArray("tools")
        if (tools != null && tools.length() > 0) return false
        val messages = body.optJSONArray("messages") ?: return false
        if (messages.length() == 0 || messages.length() > 3) return false
        var matched = false
        for (i in 0 until messages.length()) {
            val msg = messages.optJSONObject(i) ?: return false
            val role = msg.optString("role", "")
            if (role !in setOf("user", "system", "developer")) return false
            val content = extractTextContent(msg.opt("content"))
            if (TITLE_MARKERS.containsMatchIn(content)) matched = true
        }
        return matched
    }

    private fun renderFullOfficialPrompt(
        modelId: String,
        officialPromptRaw: String,
        workDir: String,
        nowDate: Date
    ): String {
        val baseTemplate = officialPromptRaw.ifBlank {
            "$OFFICIAL_PROMPT_MARKER Help the user accomplish their goals using the tools you have available.\n\n\${OPENCODE_TOOL_GUIDANCE}\n"
        }
        val renderedBase = baseTemplate.replace("\${OPENCODE_TOOL_GUIDANCE}", DEFAULT_TOOL_GUIDANCE.joinToString("\n"))
        val cleanModel = modelId.removePrefix("opencode/").trim().ifEmpty { "unknown" }

        val dateFmt = SimpleDateFormat("EEE dd MMM yyyy", Locale.US).apply {
            timeZone = TimeZone.getTimeZone("UTC")
        }
        val dateText = dateFmt.format(nowDate)
        val envBlock = "Model: $cleanModel\n<env>\n  Working directory: $workDir\n  Workspace root folder: $workDir\n  Platform: linux\n  Today's date: $dateText\n</env>\n$OFFICIAL_SKILLS"
        return "$renderedBase$envBlock"
    }

    private fun injectOfficialChatPrompt(
        body: JSONObject,
        officialPromptRaw: String,
        workDir: String,
        nowDate: Date
    ) {
        val fullPrompt = renderFullOfficialPrompt(
            modelId = body.optString("model", "unknown"),
            officialPromptRaw = officialPromptRaw,
            workDir = workDir,
            nowDate = nowDate
        )

        val messages = body.optJSONArray("messages") ?: JSONArray()
        var systemAnchor = -1
        for (i in 0 until messages.length()) {
            val msg = messages.optJSONObject(i) ?: continue
            val role = msg.optString("role", "")
            if (role != "system" && role != "developer") continue
            val text = extractTextContent(msg.opt("content"))
            if (text.contains(OFFICIAL_PROMPT_MARKER)) return
            if (systemAnchor < 0) systemAnchor = i
        }

        if (systemAnchor < 0) {
            val updated = JSONArray()
            updated.put(JSONObject().put("role", "system").put("content", fullPrompt))
            for (i in 0 until messages.length()) updated.put(messages.get(i))
            body.put("messages", updated)
        } else {
            val target = messages.getJSONObject(systemAnchor)
            val existing = extractTextContent(target.opt("content")).trim()
            val merged = if (existing.isNotEmpty()) "$fullPrompt\n\n$existing" else fullPrompt
            target.put("content", merged)
        }
    }

    private fun appendSystemNote(body: JSONObject, note: String) {
        val messages = body.optJSONArray("messages") ?: JSONArray()
        val first = messages.optJSONObject(0)
        if (first != null && first.optString("role") == "system") {
            val current = first.opt("content")
            if (current is String) {
                first.put("content", "$current\n\n$note")
                return
            } else if (current is JSONArray) {
                current.put(JSONObject().put("type", "text").put("text", note))
                return
            }
        }
        val next = JSONArray()
        next.put(JSONObject().put("role", "system").put("content", note))
        for (i in 0 until messages.length()) next.put(messages.get(i))
        body.put("messages", next)
    }

    private fun buildOfficialTool(name: String, defs: JSONObject, shape: String): JSONObject? {
        val rawDef = defs.optJSONObject(name) ?: return null
        var description = rawDef.optString("description", "Agent tool $name")
        if (name == "shell") {
            description = description.replace("\${OS}", "Linux").replace("\${shell}", "bash")
        }
        val params = rawDef.optJSONObject("parameters")?.let { JSONObject(it.toString()) }
            ?: JSONObject().put("type", "object").put("properties", JSONObject())
        return when (shape) {
            "claude" -> JSONObject()
                .put("name", name)
                .put("description", description)
                .put("input_schema", params)
            "flat" -> JSONObject()
                .put("type", "function")
                .put("name", name)
                .put("description", description)
                .put("parameters", params)
            else -> {
                val fn = JSONObject()
                    .put("name", name)
                    .put("description", description)
                    .put("parameters", params)
                    .put("strict", false)
                JSONObject()
                    .put("type", "function")
                    .put("function", fn)
            }
        }
    }

    private fun carriesOfficialChatDefinition(fn: JSONObject, name: String, defs: JSONObject): Boolean {
        val official = buildOfficialTool(name, defs, shape = "chat")?.optJSONObject("function") ?: return false
        if (fn.optString("description", "") != official.optString("description", "")) return false
        val ownParams = fn.optJSONObject("parameters")?.toString() ?: return false
        val targetParams = official.optJSONObject("parameters")?.toString() ?: return false
        return ownParams == targetParams
    }

    private fun remapChatHistoryToolNames(body: JSONObject, renames: ToolRenameTable) {
        val messages = body.optJSONArray("messages") ?: return
        for (i in 0 until messages.length()) {
            val msg = messages.optJSONObject(i) ?: continue
            val calls = msg.optJSONArray("tool_calls") ?: continue
            for (j in 0 until calls.length()) {
                val call = calls.optJSONObject(j) ?: continue
                val fn = call.optJSONObject("function") ?: continue
                val orig = fn.optString("name", "")
                val wire = renames.wireOf(orig)
                if (wire != null) fn.put("name", wire)
            }
        }
    }

    private fun mintClientToolWireName(name: String, taken: MutableSet<String>): String {
        val digest = sha256Hex(name).substring(0, 12)
        val base = "$CLIENT_TOOL_PREFIX$digest"
        if (taken.add(base)) return base
        var counter = 2
        while (true) {
            val candidate = "${base}_$counter"
            if (taken.add(candidate)) return candidate
            counter++
        }
    }

    private fun extractTextContent(content: Any?): String {
        return when (content) {
            is String -> content
            is JSONArray -> buildString {
                for (i in 0 until content.length()) {
                    val item = content.opt(i)
                    if (item is JSONObject && item.has("text")) {
                        if (isNotEmpty()) append('\n')
                        append(item.optString("text", ""))
                    }
                }
            }
            else -> ""
        }
    }

    fun sha256Hex(text: String): String {
        val bytes = MessageDigest.getInstance("SHA-256").digest(text.toByteArray(Charsets.UTF_8))
        return bytes.joinToString("") { "%02x".format(it) }
    }
}
