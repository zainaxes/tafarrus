package com.zainaxes.tafarrus.widgets

import com.zainaxes.tafarrus.widgets.domain.ConsistencyAggregator
import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.LocalDate

class ConsistencyAggregatorTest {
    @Test
    fun computesConsecutiveStreakAcrossDhikrAndReading() {
        val today = LocalDate.of(2026, 12, 23)
        val summary = ConsistencyAggregator.compute(
            today = today,
            readingMinutesToday = 15,
            readingGoalMinutes = 30,
            dhikrTapsByDate = mapOf(
                "2026-12-23" to 100L,
                "2026-12-21" to 33L
            ),
            dhikrGoalTaps = 100,
            readingActiveDatesIso = setOf("2026-12-22", "2026-12-20")
        )
        assertEquals(15, summary.readingMinutesToday)
        assertEquals(0.5f, summary.readingProgress, 0.001f)
        assertEquals(100L, summary.dhikrTapsToday)
        assertEquals(1.0f, summary.dhikrProgress, 0.001f)
        assertEquals(4, summary.streakDays)
    }

    @Test
    fun preservesYesterdayStreakBeforeFirstActionToday() {
        val today = LocalDate.of(2026, 12, 23)
        val summary = ConsistencyAggregator.compute(
            today = today,
            readingMinutesToday = 0,
            readingGoalMinutes = 30,
            dhikrTapsByDate = mapOf(
                "2026-12-22" to 66L,
                "2026-12-21" to 33L
            ),
            dhikrGoalTaps = 100,
            readingActiveDatesIso = emptySet()
        )
        assertEquals(2, summary.streakDays)
    }

    @Test
    fun guardsAgainstZeroGoals() {
        val today = LocalDate.of(2026, 12, 23)
        val summary = ConsistencyAggregator.compute(
            today = today,
            readingMinutesToday = 10,
            readingGoalMinutes = 0,
            dhikrTapsByDate = emptyMap(),
            dhikrGoalTaps = 0,
            readingActiveDatesIso = emptySet()
        )
        assertEquals(1.0f, summary.readingProgress, 0.001f)
        assertEquals(1, summary.streakDays)
    }
}
