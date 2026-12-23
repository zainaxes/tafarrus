package com.zainaxes.tafarrus.widgets.domain

import java.time.LocalDate

data class ConsistencySummary(
    val readingMinutesToday: Int,
    val readingProgress: Float,
    val dhikrTapsToday: Long,
    val dhikrProgress: Float,
    val streakDays: Int
)

/**
 * Pure Kotlin aggregator computing today's reading, dhikr taps, and consecutive active-day streak.
 */
object ConsistencyAggregator {
    fun compute(
        today: LocalDate,
        readingMinutesToday: Int,
        readingGoalMinutes: Int,
        dhikrTapsByDate: Map<String, Long>,
        dhikrGoalTaps: Int,
        readingActiveDatesIso: Set<String>
    ): ConsistencySummary {
        val todayIso = today.toString()
        val safeReadingMinutes = readingMinutesToday.coerceAtLeast(0)
        val safeReadingGoal = readingGoalMinutes.coerceAtLeast(1)
        val dhikrToday = (dhikrTapsByDate[todayIso] ?: 0L).coerceAtLeast(0L)
        val safeDhikrGoal = dhikrGoalTaps.coerceAtLeast(1)

        val activeDates = buildSet {
            dhikrTapsByDate.forEach { (dateIso, taps) ->
                if (taps > 0L) add(dateIso)
            }
            addAll(readingActiveDatesIso)
            if (safeReadingMinutes > 0) add(todayIso)
        }

        // Start streak from today if active, otherwise allow yesterday so morning users keep continuity
        var cursor = if (activeDates.contains(todayIso)) today else today.minusDays(1)
        var streak = 0
        while (activeDates.contains(cursor.toString())) {
            streak++
            cursor = cursor.minusDays(1)
        }

        return ConsistencySummary(
            readingMinutesToday = safeReadingMinutes,
            readingProgress = (safeReadingMinutes.toFloat() / safeReadingGoal.toFloat()).coerceIn(0f, 1f),
            dhikrTapsToday = dhikrToday,
            dhikrProgress = (dhikrToday.toFloat() / safeDhikrGoal.toFloat()).coerceIn(0f, 1f),
            streakDays = streak
        )
    }
}
