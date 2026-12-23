package com.zainaxes.tafarrus.widgets.core.format

import java.text.NumberFormat
import java.time.Instant
import java.time.LocalTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

object WidgetFormatters {
    private val clockFormatter: DateTimeFormatter = DateTimeFormatter.ofPattern("HH:mm", Locale.US)
    private val shortDateFormatter: DateTimeFormatter = DateTimeFormatter.ofPattern("d MMM", Locale.US)

    fun formatGroupedCount(value: Long): String {
        return NumberFormat.getIntegerInstance(Locale.US).format(value.coerceAtLeast(0L))
    }

    fun formatDurationCompact(durationSec: Int): String {
        val safe = durationSec.coerceAtLeast(0)
        val hours = safe / 3600
        val minutes = (safe % 3600) / 60
        val seconds = safe % 60
        return when {
            hours > 0 -> String.format(Locale.US, "%dh %dm", hours, minutes)
            minutes > 0 -> String.format(Locale.US, "%dm %02ds", minutes, seconds)
            else -> String.format(Locale.US, "%ds", seconds)
        }
    }

    fun formatMinutesCompact(minutes: Int): String {
        val safe = minutes.coerceAtLeast(0)
        return if (safe >= 60) {
            val h = safe / 60
            val m = safe % 60
            if (m == 0) "${h}h" else "${h}h ${m}m"
        } else {
            "${safe}m"
        }
    }

    fun formatClockTime(epochMs: Long, zoneId: ZoneId = ZoneId.systemDefault()): String {
        if (epochMs <= 0L) return ""
        return Instant.ofEpochMilli(epochMs).atZone(zoneId).toLocalTime().format(clockFormatter)
    }

    fun formatWindowRange(startMinuteOfDay: Int, endMinuteOfDay: Int): String {
        val start = LocalTime.of((startMinuteOfDay / 60).coerceIn(0, 23), (startMinuteOfDay % 60).coerceIn(0, 59))
        val end = LocalTime.of((endMinuteOfDay / 60).coerceIn(0, 23), (endMinuteOfDay % 60).coerceIn(0, 59))
        return "${start.format(clockFormatter)} – ${end.format(clockFormatter)}"
    }

    fun formatShortDate(epochMs: Long, zoneId: ZoneId = ZoneId.systemDefault()): String {
        if (epochMs <= 0L) return ""
        return Instant.ofEpochMilli(epochMs).atZone(zoneId).toLocalDate().format(shortDateFormatter)
    }

    fun formatTargetSuffix(target: Int): String {
        return if (target > 0) "of $target" else "free"
    }
}
