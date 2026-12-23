package com.zainaxes.tafarrus.widgets.domain

import com.zainaxes.tafarrus.widgets.data.model.ScheduleBlock
import java.time.Clock
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZonedDateTime

data class ResolvedScheduleState(
    val activeBlock: ScheduleBlock?,
    val isUpcoming: Boolean,
    val progressFraction: Float,
    val nextBoundaryEpochMs: Long?
)

/**
 * Resolves the active or next upcoming schedule block and exact next transition boundary.
 */
class ScheduleWindowResolver(
    private val clock: Clock = Clock.systemDefaultZone()
) {
    fun resolve(blocks: List<ScheduleBlock>, zoneId: ZoneId = clock.zone): ResolvedScheduleState {
        if (blocks.isEmpty()) {
            return ResolvedScheduleState(
                activeBlock = null,
                isUpcoming = false,
                progressFraction = 0f,
                nextBoundaryEpochMs = null
            )
        }

        val nowZdt = ZonedDateTime.ofInstant(clock.instant(), zoneId)
        val today = nowZdt.toLocalDate()
        val nowMinute = nowZdt.hour * 60 + nowZdt.minute
        val sorted = blocks.sortedBy { it.startMinuteOfDay }

        val active = sorted.firstOrNull { block ->
            containsMinute(block.startMinuteOfDay, block.endMinuteOfDay, nowMinute)
        }
        if (active != null) {
            val durationMinutes = windowLengthMinutes(active.startMinuteOfDay, active.endMinuteOfDay)
            val elapsedMinutes = elapsedInWindow(active.startMinuteOfDay, nowMinute)
            val progress = if (durationMinutes > 0) {
                (elapsedMinutes.toFloat() / durationMinutes.toFloat()).coerceIn(0f, 1f)
            } else {
                0f
            }
            val endBoundary = nextOccurrenceOfMinute(today, active.endMinuteOfDay, zoneId, nowZdt)
            return ResolvedScheduleState(
                activeBlock = active,
                isUpcoming = false,
                progressFraction = progress,
                nextBoundaryEpochMs = endBoundary.toInstant().toEpochMilli()
            )
        }

        val upcoming = sorted.firstOrNull { it.startMinuteOfDay > nowMinute } ?: sorted.first()
        val startBoundary = nextOccurrenceOfMinute(today, upcoming.startMinuteOfDay, zoneId, nowZdt)
        return ResolvedScheduleState(
            activeBlock = upcoming,
            isUpcoming = true,
            progressFraction = 0f,
            nextBoundaryEpochMs = startBoundary.toInstant().toEpochMilli()
        )
    }

    private fun containsMinute(start: Int, end: Int, nowMinute: Int): Boolean {
        return if (end > start) {
            nowMinute in start until end
        } else if (end < start) {
            nowMinute >= start || nowMinute < end
        } else {
            false
        }
    }

    private fun windowLengthMinutes(start: Int, end: Int): Int {
        return if (end > start) end - start else (1440 - start) + end
    }

    private fun elapsedInWindow(start: Int, nowMinute: Int): Int {
        return if (nowMinute >= start) nowMinute - start else (1440 - start) + nowMinute
    }

    private fun nextOccurrenceOfMinute(
        today: LocalDate,
        minuteOfDay: Int,
        zoneId: ZoneId,
        nowZdt: ZonedDateTime
    ): ZonedDateTime {
        val safeMinute = minuteOfDay.coerceIn(0, 1439)
        val time = LocalTime.of(safeMinute / 60, safeMinute % 60)
        val candidate = ZonedDateTime.of(today, time, zoneId)
        return if (candidate.isAfter(nowZdt)) candidate else candidate.plusDays(1)
    }
}
