package io.ebonyvinyl.ofm.mobile.engine

import io.ebonyvinyl.ofm.mobile.model.ImportedTgzReceipt
import io.ebonyvinyl.ofm.mobile.model.OfmExtensionEntry
import io.ebonyvinyl.ofm.mobile.security.SecurityGuards
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.security.MessageDigest
import java.util.zip.GZIPInputStream
import kotlin.io.encoding.Base64
import kotlin.io.encoding.ExperimentalEncodingApi

/**
 * Pure-Kotlin reader and installer for OFM `.tgz` / `.tar.gz` packages:
 *  1. Full DSH release tarballs (`ebony-vinyl-dsh-our-free-model-2.9.3.tgz` / `dsh-our-free-model-<ver>.tgz`)
 *     containing `package.json` + `vendor/ofm-native/<digest>.json.gz` (`ofm-native-archive/1`).
 *  2. Individual OFM extension `.tgz` packages containing `ofm-plugin.json` (Schema v1 or API v3).
 *
 * Enforces strict decompression limits, path-traversal checks, and extension ID validation.
 */
object TgzPackageImporter {

    internal const val MAX_COMPRESSED_TGZ_BYTES = 32 * 1024 * 1024
    internal const val MAX_TAR_BYTES = 96 * 1024 * 1024
    internal const val MAX_NATIVE_JSON_BYTES = 24 * 1024 * 1024
    private const val MAX_SINGLE_ENTRY_BYTES = 16L * 1024L * 1024L
    /** Hard cap on tar headers processed, so a crafted archive cannot spin the reader. */
    internal const val MAX_TAR_ENTRIES = 20_000
    /** Hard cap on how many extension packages one archive may install. */
    internal const val MAX_PACKAGE_ENTRIES = 64

    /**
     * True when the last import carried a `bundleDigest` inside the archive that did not match the
     * SHA-256 we computed from the bytes. The computed digest is always the one we store.
     */
    @Volatile
    var lastDigestMismatch: Boolean = false
        private set

    data class ImportResult(
        val receipt: ImportedTgzReceipt,
        val extensions: List<OfmExtensionEntry>
    )

    fun importFromStream(
        rawStream: InputStream,
        sourceFileName: String,
        maxCompressedBytes: Int = MAX_COMPRESSED_TGZ_BYTES,
        maxTarBytes: Int = MAX_TAR_BYTES
    ): ImportResult {
        val bufferedBytes = SecurityGuards.readBoundedBytes(
            input = rawStream,
            maxBytes = maxCompressedBytes,
            label = "TGZ archive"
        )
        if (bufferedBytes.isEmpty()) {
            throw IllegalArgumentException("الملف المختار فارغ ($sourceFileName)")
        }
        val fileDigest = sha256Hex(bufferedBytes)

        val tarBytes = if (isGzip(bufferedBytes)) {
            GZIPInputStream(ByteArrayInputStream(bufferedBytes)).use { gz ->
                SecurityGuards.readBoundedBytes(gz, maxTarBytes, "Decompressed TAR stream")
            }
        } else {
            if (bufferedBytes.size > maxTarBytes) {
                throw IllegalArgumentException("TAR archive exceeds maximum allowed size")
            }
            bufferedBytes
        }

        val entries = readTarEntries(
            tarInput = ByteArrayInputStream(tarBytes),
            filterPredicate = { path ->
                val norm = normalizeEntryPath(path)
                norm == "package.json" ||
                    norm == "ofm-plugin.json" ||
                    norm == "vendor/ofm-native/active.json" ||
                    (norm.startsWith("vendor/ofm-native/") && norm.endsWith(".json.gz")) ||
                    norm == "catalog/dsh-plugin.json"
            }
        )

        val pkgJsonText = entries["package.json"]?.toString(Charsets.UTF_8)
        val pkgJson = pkgJsonText?.let { runCatching { JSONObject(it) }.getOrNull() }

        // Case 1: Full dsh-our-free-model release tarball with vendor/ofm-native/<digest>.json.gz
        val nativeGzEntry = entries.entries.firstOrNull { (k, _) ->
            k.startsWith("vendor/ofm-native/") && k.endsWith(".json.gz")
        }
        if (nativeGzEntry != null) {
            val archiveJsonBytes = GZIPInputStream(ByteArrayInputStream(nativeGzEntry.value)).use { gz ->
                SecurityGuards.readBoundedBytes(gz, MAX_NATIVE_JSON_BYTES, "Native bundle JSON")
            }
            val archiveJsonText = archiveJsonBytes.toString(Charsets.UTF_8)
            val parsedList = parseOfmNativeArchiveJson(
                archiveJson = archiveJsonText,
                sourceOrigin = "imported-tgz"
            )
            val archiveRoot = JSONObject(archiveJsonText)
            // The digest we computed from the bytes is authoritative; a digest declared inside the
            // archive itself is only an unverified claim, so it can never replace the computed one.
            val declaredDigest = archiveRoot.optString("bundleDigest", "").trim()
            lastDigestMismatch = declaredDigest.isNotEmpty() &&
                !declaredDigest.equals(fileDigest, ignoreCase = true)
            if (lastDigestMismatch) {
                android.util.Log.w(
                    "OFM",
                    "Archive declares bundleDigest=$declaredDigest but the file hashes to $fileDigest; storing the computed digest"
                )
            }
            val bundleDigest = fileDigest
            val pkgName = pkgJson?.optString("name")?.takeIf { it.isNotBlank() }
                ?: "@ebony-vinyl/dsh-our-free-model"
            val pkgVer = pkgJson?.optString("version")?.takeIf { it.isNotBlank() } ?: "2.9.3"

            return ImportResult(
                receipt = ImportedTgzReceipt(
                    packageName = pkgName,
                    packageVersion = pkgVer,
                    bundleDigest = bundleDigest,
                    packageCount = parsedList.size,
                    sourceFileName = sourceFileName,
                    importedAtMs = System.currentTimeMillis(),
                    builtInPreloaded = false
                ),
                extensions = parsedList
            )
        }

        // Case 2: Individual OFM plugin tarball containing ofm-plugin.json
        val pluginJsonText = entries["ofm-plugin.json"]?.toString(Charsets.UTF_8)
        if (!pluginJsonText.isNullOrBlank()) {
            val manifest = JSONObject(pluginJsonText)
            val pluginId = manifest.optString("id", "").trim()
            if (!SecurityGuards.isValidExtensionId(pluginId)) {
                throw IllegalArgumentException("معرّف الملحق داخل الأرشيف غير صالح: $pluginId")
            }
            val ext = ExtensionEngine.manifestJsonToExtensionEntry(
                manifest = manifest,
                digest = fileDigest,
                sourceOrigin = "imported-tgz",
                defaultInstalled = true,
                defaultEnabled = true
            )
            return ImportResult(
                receipt = ImportedTgzReceipt(
                    packageName = ext.id,
                    packageVersion = ext.version,
                    bundleDigest = fileDigest,
                    packageCount = 1,
                    sourceFileName = sourceFileName,
                    importedAtMs = System.currentTimeMillis(),
                    builtInPreloaded = false
                ),
                extensions = listOf(ext)
            )
        }

        throw IllegalArgumentException(
            "لم يتم العثور على سجل حزم OFM صالح داخل الأرشيف ($sourceFileName)"
        )
    }

    /**
     * Parses `vendor/ofm-native/<digest>.json.gz` (`format: "ofm-native-archive/1"`).
     */
    @OptIn(ExperimentalEncodingApi::class)
    fun parseOfmNativeArchiveJson(
        archiveJson: String,
        sourceOrigin: String = "imported-tgz"
    ): List<OfmExtensionEntry> {
        val root = JSONObject(archiveJson)
        val filesArr = root.optJSONArray("files") ?: JSONArray()
        if (filesArr.length() > MAX_TAR_ENTRIES) {
            throw IllegalArgumentException("Native bundle declares too many files")
        }
        val decodedFiles = LinkedHashMap<String, ByteArray>()
        for (i in 0 until filesArr.length()) {
            val item = filesArr.optJSONObject(i) ?: continue
            val path = item.optString("path")
            val b64 = item.optString("base64")
            if (path.isNotBlank() && b64.isNotBlank() && SecurityGuards.isSafeArchiveEntryPath(path)) {
                if (path.endsWith("/bundle.json") || path.endsWith("/ofm-plugin.json")) {
                    decodedFiles[path] = Base64.Mime.decode(b64)
                }
            }
        }

        val bundleEntry = decodedFiles.entries.firstOrNull { it.key.endsWith("/bundle.json") }
        val digestsById = mutableMapOf<String, String>()
        if (bundleEntry != null) {
            val bundleObj = runCatching { JSONObject(bundleEntry.value.toString(Charsets.UTF_8)) }.getOrNull()
            val pkgs = bundleObj?.optJSONArray("packages") ?: JSONArray()
            for (i in 0 until pkgs.length()) {
                val p = pkgs.optJSONObject(i) ?: continue
                digestsById[p.optString("id")] = p.optString("digest")
            }
        }

        val results = mutableListOf<OfmExtensionEntry>()
        for ((path, bytes) in decodedFiles) {
            if (!path.endsWith("/ofm-plugin.json")) continue
            if (results.size >= MAX_PACKAGE_ENTRIES) {
                throw IllegalArgumentException("Archive declares more than $MAX_PACKAGE_ENTRIES extensions")
            }
            val manifest = runCatching { JSONObject(bytes.toString(Charsets.UTF_8)) }.getOrNull() ?: continue
            val id = manifest.optString("id").trim()
            if (!SecurityGuards.isValidExtensionId(id)) continue
            val digest = digestsById[id].orEmpty()
            results += ExtensionEngine.manifestJsonToExtensionEntry(
                manifest = manifest,
                digest = digest,
                sourceOrigin = sourceOrigin,
                defaultInstalled = id == "zen-free",
                defaultEnabled = id == "zen-free"
            )
        }
        return results
    }

    private fun isGzip(bytes: ByteArray): Boolean {
        return bytes.size >= 2 &&
            (bytes[0].toInt() and 0xFF) == 0x1F &&
            (bytes[1].toInt() and 0xFF) == 0x8B
    }

    private fun normalizeEntryPath(rawPath: String): String {
        val clean = rawPath.trim().trimStart('.', '/')
        return if (clean.startsWith("package/")) clean.removePrefix("package/") else clean
    }

    /**
     * Minimal POSIX / USTAR / PAX / GNU-LongLink tar reader with path-traversal rejection.
     */
    internal fun readTarEntries(
        tarInput: InputStream,
        filterPredicate: (String) -> Boolean
    ): Map<String, ByteArray> {
        val result = LinkedHashMap<String, ByteArray>()
        val header = ByteArray(512)
        var pendingLongName: String? = null
        var pendingPaxPath: String? = null
        var entryCount = 0

        while (true) {
            val read = readFullyOrEof(tarInput, header)
            if (read < 512 || header.all { it == 0.toByte() }) break
            entryCount += 1
            if (entryCount > MAX_TAR_ENTRIES) {
                throw IllegalArgumentException("TAR archive contains too many entries (max $MAX_TAR_ENTRIES)")
            }

            val nameField = readNullTerminatedString(header, 0, 100)
            val sizeOctal = readNullTerminatedString(header, 124, 12).trim()
            val typeFlag = header[156].toInt().toChar()
            val prefixField = readNullTerminatedString(header, 345, 155)

            val size = sizeOctal.takeIf { it.isNotEmpty() }?.toLongOrNull(8) ?: 0L
            if (size < 0L) throw IllegalArgumentException("Corrupted TAR header entry size")

            val fullName = when {
                !pendingPaxPath.isNullOrEmpty() -> pendingPaxPath!!
                !pendingLongName.isNullOrEmpty() -> pendingLongName!!
                prefixField.isNotEmpty() -> "$prefixField/$nameField"
                else -> nameField
            }
            pendingLongName = null
            pendingPaxPath = null

            val paddedBytes = ((size + 511L) / 512L) * 512L

            when (typeFlag) {
                'L' -> {
                    if (size > 4096L) throw IllegalArgumentException("Oversized TAR LongLink name")
                    val payload = readExactBytes(tarInput, size.toInt())
                    skipExact(tarInput, paddedBytes - size)
                    pendingLongName = payload.toString(Charsets.UTF_8).trimEnd('\u0000', '\n', '\r')
                }
                'x' -> {
                    if (size > 32_768L) throw IllegalArgumentException("Oversized TAR PAX header")
                    val payload = readExactBytes(tarInput, size.toInt())
                    skipExact(tarInput, paddedBytes - size)
                    pendingPaxPath = parsePaxPath(payload.toString(Charsets.UTF_8))
                }
                '0', '\u0000' -> {
                    if (!SecurityGuards.isSafeArchiveEntryPath(fullName)) {
                        throw IllegalArgumentException("Unsafe archive entry path rejected: $fullName")
                    }
                    if (size in 0L..MAX_SINGLE_ENTRY_BYTES && filterPredicate(fullName)) {
                        val payload = readExactBytes(tarInput, size.toInt())
                        skipExact(tarInput, paddedBytes - size)
                        result[normalizeEntryPath(fullName)] = payload
                    } else {
                        skipExact(tarInput, paddedBytes)
                    }
                }
                else -> {
                    skipExact(tarInput, paddedBytes)
                }
            }
        }
        return result
    }

    private fun parsePaxPath(paxText: String): String? {
        for (line in paxText.lineSequence()) {
            val idx = line.indexOf(" path=")
            if (idx >= 0) {
                return line.substring(idx + 6).trimEnd('\n', '\r')
            }
        }
        return null
    }

    private fun readNullTerminatedString(buf: ByteArray, offset: Int, len: Int): String {
        var end = offset
        val limit = offset + len
        while (end < limit && buf[end] != 0.toByte()) end++
        return String(buf, offset, end - offset, Charsets.UTF_8)
    }

    private fun readFullyOrEof(input: InputStream, buf: ByteArray): Int {
        var total = 0
        while (total < buf.size) {
            val r = input.read(buf, total, buf.size - total)
            if (r <= 0) break
            total += r
        }
        return total
    }

    private fun readExactBytes(input: InputStream, count: Int): ByteArray {
        val out = ByteArrayOutputStream(minOf(count.coerceAtLeast(0), 16_384))
        val tmp = ByteArray(8192)
        var remaining = count
        while (remaining > 0) {
            val r = input.read(tmp, 0, minOf(tmp.size, remaining))
            if (r <= 0) break
            out.write(tmp, 0, r)
            remaining -= r
        }
        return out.toByteArray()
    }

    private fun skipExact(input: InputStream, bytesToSkip: Long) {
        var remaining = bytesToSkip
        val scratch = ByteArray(4096)
        while (remaining > 0L) {
            val skipped = input.skip(remaining)
            if (skipped > 0L) {
                remaining -= skipped
            } else {
                val r = input.read(scratch, 0, minOf(scratch.size.toLong(), remaining).toInt())
                if (r <= 0) break
                remaining -= r
            }
        }
    }

    private fun sha256Hex(bytes: ByteArray): String {
        val md = MessageDigest.getInstance("SHA-256")
        return md.digest(bytes).joinToString("") { "%02x".format(it) }
    }
}
