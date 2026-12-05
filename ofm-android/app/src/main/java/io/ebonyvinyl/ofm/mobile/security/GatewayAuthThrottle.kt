package io.ebonyvinyl.ofm.mobile.security

import java.util.concurrent.ConcurrentHashMap

/**
 * Failed-authentication throttle for the local gateway.
 *
 * Policy: [maxFailures] failed attempts inside [windowMs] block the peer for [blockMs]. Kept as a
 * standalone, Android-free class so the behaviour is unit-testable (the gateway itself needs a
 * live transport and socket).
 *
 * The map is bounded: pruning removes only entries whose window and block have expired, so an
 * attacker cannot lift active blocks by flooding the table with new addresses.
 */
internal class GatewayAuthThrottle(
    private val windowMs: Long = 60_000L,
    private val blockMs: Long = 60_000L,
    private val maxFailures: Int = 10,
    private val softLimit: Int = 512,
    private val hardLimit: Int = 4096
) {

    private data class Entry(var failures: Int, var windowStart: Long, var blockedUntil: Long)

    private val entries = ConcurrentHashMap<String, Entry>()

    fun isThrottled(peer: String, nowMs: Long): Boolean {
        val entry = entries[peer] ?: return false
        return entry.blockedUntil > nowMs
    }

    fun noteFailure(peer: String, nowMs: Long) {
        prune(nowMs)
        entries.compute(peer) { _, previous ->
            val entry = if (previous == null || nowMs - previous.windowStart > windowMs) {
                Entry(0, nowMs, 0L)
            } else {
                previous
            }
            entry.failures += 1
            if (entry.failures >= maxFailures) {
                entry.blockedUntil = nowMs + blockMs
                entry.failures = 0
                entry.windowStart = nowMs
            }
            entry
        }
    }

    fun clear(peer: String) {
        entries.remove(peer)
    }

    /** Number of tracked peers — exposed for diagnostics/tests. */
    val trackedPeers: Int get() = entries.size

    private fun prune(nowMs: Long) {
        if (entries.size < softLimit) return
        entries.entries.removeIf { (_, entry) ->
            entry.blockedUntil <= nowMs && nowMs - entry.windowStart > windowMs
        }
        // Absolute ceiling: never let the table grow without bound, even under a sustained flood.
        if (entries.size > hardLimit) {
            entries.entries.removeIf { (_, entry) -> entry.blockedUntil <= nowMs }
        }
    }
}
