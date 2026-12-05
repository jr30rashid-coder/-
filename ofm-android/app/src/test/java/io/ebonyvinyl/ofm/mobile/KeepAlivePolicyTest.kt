package io.ebonyvinyl.ofm.mobile.service

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class KeepAlivePolicyTest {
    @Test
    fun off_neverRuns() {
        assertFalse(KeepAlivePolicy.shouldRun("off", streamingChat = true, gatewayRunning = true))
    }

    @Test
    fun tasks_runsOnlyWhileStreaming() {
        assertTrue(KeepAlivePolicy.shouldRun("tasks", streamingChat = true, gatewayRunning = false))
        assertFalse(KeepAlivePolicy.shouldRun("tasks", streamingChat = false, gatewayRunning = true))
    }

    @Test
    fun always_alsoRunsForGateway() {
        assertTrue(KeepAlivePolicy.shouldRun("always", streamingChat = false, gatewayRunning = true))
        assertFalse(KeepAlivePolicy.shouldRun("always", streamingChat = false, gatewayRunning = false))
    }

    @Test
    fun unknownMode_fallsBackToTasks() {
        assertEquals("tasks", KeepAlivePolicy.normalize("weird"))
    }
}
