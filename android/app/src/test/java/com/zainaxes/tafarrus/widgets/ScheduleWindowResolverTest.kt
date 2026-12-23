package com.zainaxes.tafarrus.widgets

import com.zainaxes.tafarrus.widgets.data.model.ScheduleBlock
import com.zainaxes.tafarrus.widgets.domain.ScheduleWindowResolver
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import java.time.ZoneOffset

class ScheduleWindowResolverTest {
    private val sampleBlocks = listOf(
        ScheduleBlock("m", "Morning Reading", "Tadabbur", "", 5 * 60, 10 * 60),
        ScheduleBlock("d", "Midday Adhkar", "Tasbih", "", 12 * 60, 15 * 60),
        ScheduleBlock("n", "Night Audio", "Tilawat", "", 22 * 60, 2 * 60)
    )

    @Test
    fun resolvesActiveBlockAndMidpointProgress() {
        val clock = MutableClock(Instant.parse("2026-12-23T07:30:00Z"), ZoneOffset.UTC)
        val result = ScheduleWindowResolver(clock).resolve(sampleBlocks)
        assertFalse(result.isUpcoming)
        assertEquals("m", result.activeBlock?.id)
        assertEquals(0.5f, result.progressFraction, 0.01f)
    }

    @Test
    fun resolvesUpcomingBlockBetweenWindows() {
        val clock = MutableClock(Instant.parse("2026-12-23T11:00:00Z"), ZoneOffset.UTC)
        val result = ScheduleWindowResolver(clock).resolve(sampleBlocks)
        assertTrue(result.isUpcoming)
        assertEquals("d", result.activeBlock?.id)
        assertEquals(0f, result.progressFraction, 0.001f)
    }

    @Test
    fun resolvesOvernightWindowCorrectly() {
        val clock = MutableClock(Instant.parse("2026-12-24T00:00:00Z"), ZoneOffset.UTC)
        val result = ScheduleWindowResolver(clock).resolve(sampleBlocks)
        assertFalse(result.isUpcoming)
        assertEquals("n", result.activeBlock?.id)
        assertEquals(0.5f, result.progressFraction, 0.01f)
    }

    @Test
    fun returnsEmptyStateWhenNoBlocksConfigured() {
        val clock = MutableClock(Instant.parse("2026-12-23T11:00:00Z"), ZoneOffset.UTC)
        val result = ScheduleWindowResolver(clock).resolve(emptyList())
        assertNull(result.activeBlock)
        assertNull(result.nextBoundaryEpochMs)
    }
}
