package io.ebonyvinyl.ofm.mobile.security

import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.net.URI
import java.security.MessageDigest

/**
 * Centralized security invariants and input validators for OFM Mobile:
 * - Constant-time SHA-256 token verification (zero length or prefix timing leak, fail-closed).
 * - Loopback DNS-rebinding & Origin/CORS validation for LocalGatewayServer.
 * - Outbound URL scheme, credential, and cleartext policy enforcement.
 * - Bounded stream readers and `.tgz` archive path-traversal / ID guards.
 */
object SecurityGuards {

    private val SAFE_EXTENSION_ID_RE = Regex("^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$")
    private val SAFE_DOMAIN_RE = Regex("^[A-Za-z0-9][A-Za-z0-9.-]{0,126}[A-Za-z0-9]$")

    /**
     * Compares [provided] and [expected] in constant time over fixed 32-byte SHA-256 digests.
     * Always fails closed (`false`) if either token is blank.
     */
    fun constantTimeTokenEquals(provided: String, expected: String): Boolean {
        if (provided.isBlank() || expected.isBlank()) return false
        val md = MessageDigest.getInstance("SHA-256")
        val aHash = md.digest(provided.toByteArray(Charsets.UTF_8))
        val bHash = MessageDigest.getInstance("SHA-256").digest(expected.toByteArray(Charsets.UTF_8))
        return MessageDigest.isEqual(aHash, bHash)
    }

    /**
     * Protects the loopback (`127.0.0.1`) HTTP gateway from DNS-Rebinding attacks where a website
     * resolves `evil.example` -> `127.0.0.1` and sends `Host: evil.example:18900`.
     */
    fun isAllowedLoopbackHostHeader(hostHeader: String?): Boolean {
        if (hostHeader.isNullOrBlank()) return true
        val trimmed = hostHeader.trim().lowercase()
        if (trimmed.any { it <= ' ' || it == '/' || it == '\\' || it == '@' }) return false
        val hostOnly = if (trimmed.startsWith("[")) {
            val close = trimmed.indexOf(']')
            if (close < 0) return false
            trimmed.substring(0, close + 1)
        } else {
            trimmed.substringBefore(':')
        }
        return hostOnly == "127.0.0.1" || hostOnly == "localhost" || hostOnly == "[::1]"
    }

    /**
     * Restricts CORS reflection strictly to local loopback origins (`localhost` / `127.0.0.1` / `[::1]`).
     * Never emits wildcard `*`, preventing arbitrary internet websites from reading gateway responses.
     */
    fun allowedCorsOrigin(originHeader: String?): String? {
        val raw = originHeader?.trim().orEmpty()
        if (raw.isEmpty() || raw == "null") return null
        val uri = runCatching { URI(raw) }.getOrNull() ?: return null
        val scheme = uri.scheme?.lowercase() ?: return null
        if (scheme != "http" && scheme != "https") return null
        val host = uri.host?.lowercase() ?: return null
        return if (host == "localhost" || host == "127.0.0.1" || host == "[::1]" || host == "::1") {
            raw
        } else {
            null
        }
    }

    /**
     * Validates an outbound HTTP/HTTPS base URL before making API requests:
     * - Rejects blank strings, control characters, embedded `user:pass@` credentials, and non-HTTP(S) schemes.
     * - Requires `https://` for public internet hosts; allows `http://` only for loopback and RFC1918
     *   private LAN hosts when [allowLocalCleartext] is `true` (e.g. local Ollama / LM Studio / OFM Bridge).
     */
    fun validateSafeHttpEndpoint(rawUrl: String, allowLocalCleartext: Boolean = true): String {
        val trimmed = rawUrl.trim().trimEnd('/')
        if (trimmed.isEmpty()) {
            throw IllegalArgumentException("Endpoint URL cannot be empty")
        }
        if (trimmed.any { it < ' ' || it == '\u007f' }) {
            throw IllegalArgumentException("Endpoint URL contains invalid control characters")
        }
        val uri = try {
            URI(trimmed)
        } catch (_: Exception) {
            throw IllegalArgumentException("Malformed endpoint URL")
        }
        val scheme = uri.scheme?.lowercase()
            ?: throw IllegalArgumentException("Endpoint URL must start with https://")
        if (scheme != "https" && scheme != "http") {
            throw IllegalArgumentException("Unsupported URL scheme '$scheme' (only https:// is permitted)")
        }
        if (!uri.userInfo.isNullOrEmpty()) {
            throw IllegalArgumentException("Embedded credentials in URL are not allowed")
        }
        val host = uri.host?.lowercase()?.trim('[', ']')
            ?: throw IllegalArgumentException("Endpoint URL is missing a valid host")
        if (host.isEmpty()) {
            throw IllegalArgumentException("Endpoint URL is missing a valid host")
        }
        if (scheme == "http") {
            if (!allowLocalCleartext || !isLoopbackOrPrivateLanHost(host)) {
                throw IllegalArgumentException("Cleartext http:// is blocked for public hosts; use https://")
            }
        }
        return trimmed
    }

    /**
     * Checks whether a URL is safe to open via `Intent.ACTION_VIEW` in an external browser (`https://` only).
     */
    fun isSafeHttpsBrowserUrl(rawUrl: String): Boolean {
        val trimmed = rawUrl.trim()
        if (trimmed.isEmpty() || trimmed.any { it < ' ' || it == '\u007f' }) return false
        val uri = runCatching { URI(trimmed) }.getOrNull() ?: return false
        return uri.scheme?.equals("https", ignoreCase = true) == true &&
            !uri.host.isNullOrBlank() &&
            uri.userInfo.isNullOrEmpty()
    }

    /**
     * Validates a GitHub domain used for Copilot Device OAuth (defaults to `github.com`).
     */
    fun sanitizeGitHubDomain(domain: String): String {
        val clean = domain.trim().lowercase().ifBlank { "github.com" }
        require(SAFE_DOMAIN_RE.matches(clean)) { "Invalid GitHub domain" }
        return clean
    }

    /**
     * Removes credential-looking fragments from text that may be shown to the user or persisted
     * (provider error bodies often echo part of the key that was rejected).
     */
    fun redactSecrets(text: String): String {
        if (text.isEmpty()) return text
        return text
            .replace(BEARER_RE, "Bearer ***")
            .replace(SK_KEY_RE, "sk-***")
            .replace(URL_KEY_RE) { match -> "${match.groupValues[1]}=***" }
            .replace(KV_KEY_RE) { match -> "${match.groupValues[1]}=***" }
    }

    private val BEARER_RE = Regex("""(?i)\bBearer\s+[A-Za-z0-9._~+/=-]{8,}""")
    private val SK_KEY_RE = Regex("""\bsk-[A-Za-z0-9_-]{8,}""")
    private val URL_KEY_RE = Regex("""(?i)[?&](key|api_key|apikey|access_token|token|auth)=[^&\s"']{8,}""")
    private val KV_KEY_RE = Regex(
        """(?i)\b(api[_-]?key|apikey|access[_-]?token|auth[_-]?token|token|secret|password)\b["']?\s*[:=]\s*["']?[A-Za-z0-9._~+/=-]{8,}"""
    )

    /**
     * True when [rawUrl] has the same scheme and a host equal to (or a subdomain of) one of the
     * declared [origins]. Used so a remote registry entry cannot point a provider's default
     * endpoint (which receives the user's API key) at a host it never declared.
     */
    fun isUrlCoveredByOrigins(rawUrl: String, origins: List<String>): Boolean {
        val uri = runCatching { java.net.URI(rawUrl.trim()) }.getOrNull() ?: return false
        val scheme = uri.scheme?.lowercase() ?: return false
        val host = uri.host?.lowercase()?.trim('[', ']') ?: return false
        val port = effectivePort(uri)
        return origins.any { origin ->
            val declared = runCatching { java.net.URI(origin.trim()) }.getOrNull() ?: return@any false
            val declaredHost = declared.host?.lowercase()?.trim('[', ']') ?: return@any false
            declared.scheme?.lowercase() == scheme &&
                effectivePort(declared) == port &&
                (host == declaredHost || host.endsWith(".$declaredHost"))
        }
    }

    /** Explicit port, or the default port of the scheme (-1 when unknown). */
    private fun effectivePort(uri: java.net.URI): Int = when {
        uri.port != -1 -> uri.port
        uri.scheme.equals("https", ignoreCase = true) -> 443
        uri.scheme.equals("http", ignoreCase = true) -> 80
        else -> -1
    }

    /**
     * Policy for an extension's outbound endpoint. An endpoint the USER typed is trusted; an
     * endpoint that came from registry defaults must stay inside the origins the extension
     * declared. Extensions that declare no origins keep the legacy behaviour.
     */
    fun isExtensionEndpointAllowed(userChoseEndpoint: Boolean, base: String, origins: List<String>): Boolean =
        userChoseEndpoint || origins.isEmpty() || isUrlCoveredByOrigins(base, origins)

    fun isLoopbackOrPrivateLanHost(rawHost: String): Boolean {
        val host = rawHost.trim().lowercase().trim('[', ']')
        if (host == "localhost" || host == "127.0.0.1" || host == "::1" || host == "10.0.2.2") {
            return true
        }
        if (host.endsWith(".local")) return true
        val parts = host.split('.')
        if (parts.size == 4 && parts.all { p -> p.toIntOrNull()?.let { it in 0..255 } == true }) {
            val a = parts[0].toInt()
            val b = parts[1].toInt()
            if (a == 10) return true
            if (a == 127) return true
            if (a == 192 && b == 168) return true
            if (a == 172 && b in 16..31) return true
        }
        return false
    }

    /**
     * Ensures a tar archive entry path contains no directory traversal (`..`), backslashes, or NULs.
     */
    fun isSafeArchiveEntryPath(rawPath: String): Boolean {
        if (rawPath.isBlank() || rawPath.length > 512) return false
        if (rawPath.any { it == '\u0000' || it == '\\' || it < ' ' }) return false
        val segments = rawPath.trim('/').split('/')
        return segments.none { it == ".." }
    }

    /**
     * Ensures an imported extension ID is safe for UI, storage keys, and `ext:<id>/<model>` routing.
     */
    fun isValidExtensionId(id: String): Boolean = SAFE_EXTENSION_ID_RE.matches(id.trim())

    /**
     * Reads at most [maxBytes] from [input]. Throws [IllegalArgumentException] immediately if the
     * stream exceeds [maxBytes], preventing Gzip/Tar decompression bombs and oversized file OOMs.
     */
    fun readBoundedBytes(input: InputStream, maxBytes: Int, label: String = "stream"): ByteArray {
        require(maxBytes > 0) { "maxBytes must be positive" }
        val out = ByteArrayOutputStream(minOf(maxBytes, 16_384))
        val buf = ByteArray(8_192)
        var total = 0L
        while (true) {
            val r = input.read(buf)
            if (r < 0) break
            if (r == 0) continue
            total += r
            if (total > maxBytes.toLong()) {
                throw IllegalArgumentException("$label exceeds maximum allowed size (${maxBytes / (1024 * 1024).coerceAtLeast(1)} MB)")
            }
            out.write(buf, 0, r)
        }
        return out.toByteArray()
    }

    /**
     * Reads up to [maxBytes] from [input] and truncates cleanly without throwing if longer.
     */
    fun readUpToBytes(input: InputStream, maxBytes: Int): ByteArray {
        val out = ByteArrayOutputStream(minOf(maxBytes, 16_384))
        val buf = ByteArray(8_192)
        var remaining = maxBytes
        while (remaining > 0) {
            val r = input.read(buf, 0, minOf(buf.size, remaining))
            if (r <= 0) break
            out.write(buf, 0, r)
            remaining -= r
        }
        return out.toByteArray()
    }
}
