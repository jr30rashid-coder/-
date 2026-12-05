package io.ebonyvinyl.ofm.mobile

import io.ebonyvinyl.ofm.mobile.security.GatewayAuthThrottle
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class GatewayAuthThrottleTest {

    @Test
    fun `nine failures do not block the peer`() {
        val throttle = GatewayAuthThrottle()
        var now = 1_000L
        repeat(9) { throttle.noteFailure("10.0.0.5", now); now += 10 }
        assertFalse(throttle.isThrottled("10.0.0.5", now))
    }

    @Test
    fun `tenth failure blocks for the block window then clears`() {
        val throttle = GatewayAuthThrottle()
        var now = 1_000L
        repeat(10) { throttle.noteFailure("10.0.0.5", now); now += 10 }
        assertTrue(throttle.isThrottled("10.0.0.5", now))
        assertTrue(throttle.isThrottled("10.0.0.5", now + 59_000))
        assertFalse(throttle.isThrottled("10.0.0.5", now + 61_000))
    }

    @Test
    fun `other peers are not affected and successful auth clears the counter`() {
        val throttle = GatewayAuthThrottle()
        var now = 5_000L
        repeat(10) { throttle.noteFailure("10.0.0.5", now); now += 10 }
        assertFalse(throttle.isThrottled("10.0.0.9", now))
        throttle.clear("10.0.0.5")
        assertFalse(throttle.isThrottled("10.0.0.5", now))
    }

    @Test
    fun `failures older than the window do not accumulate`() {
        val throttle = GatewayAuthThrottle()
        var now = 0L
        repeat(5) { throttle.noteFailure("p", now); now += 1 }
        now += 61_000 // let the window expire
        repeat(9) { throttle.noteFailure("p", now); now += 1 }
        assertFalse("9 failures after a fresh window must not block", throttle.isThrottled("p", now))
    }

    @Test
    fun `flooding with new peers does not lift an active block`() {
        val throttle = GatewayAuthThrottle(softLimit = 4, hardLimit = 8)
        var now = 1_000L
        repeat(10) { throttle.noteFailure("victim", now); now += 5 }
        assertTrue(throttle.isThrottled("victim", now))
        // The victim's block is still active; pruning must not remove it.
        repeat(50) { i -> throttle.noteFailure("attacker-$i", now) }
        assertTrue(throttle.isThrottled("victim", now))
    }

    @Test
    fun `tracked peers stay bounded under a flood`() {
        val throttle = GatewayAuthThrottle(softLimit = 4, hardLimit = 16)
        var now = 1_000L
        repeat(500) { i ->
            throttle.noteFailure("10.0.1.$i", now)
            now += 1
        }
        assertTrue(throttle.trackedPeers <= 16)
    }
}
