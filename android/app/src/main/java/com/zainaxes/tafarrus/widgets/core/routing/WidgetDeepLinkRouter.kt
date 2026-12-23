package com.zainaxes.tafarrus.widgets.core.routing

import android.content.Intent

/**
 * Single validated parser converting widget extras into canonical typed routes.
 * Defensively ignores malformed extras and returns null for non-widget intents.
 */
object WidgetDeepLinkRouter {
    fun parse(intent: Intent?): WidgetRoute? {
        if (intent == null) return null
        val type = intent.getStringExtra(WidgetIntentFactory.EXTRA_WIDGET_ROUTE_TYPE)
            ?.trim()
            ?.lowercase()
            .orEmpty()
        if (type.isEmpty()) return null

        val arg1 = sanitize(intent.getStringExtra(WidgetIntentFactory.EXTRA_WIDGET_ARG_1))
        val arg2 = sanitize(intent.getStringExtra(WidgetIntentFactory.EXTRA_WIDGET_ARG_2))
        val offset = intent.getIntExtra(WidgetIntentFactory.EXTRA_WIDGET_OFFSET, 0).coerceAtLeast(0)

        return when (type) {
            "home" -> WidgetRoute.Home
            "audio_player" -> WidgetRoute.AudioPlayer(arg1)
            "clips_feed" -> WidgetRoute.ClipsFeed(arg1)
            "reading_center" -> WidgetRoute.ReadingCenter
            "reader" -> if (arg1 != null) {
                WidgetRoute.Reader(bookId = arg1, moduleId = arg2, offset = offset)
            } else {
                WidgetRoute.ReadingCenter
            }
            "saved_item" -> if (arg1 != null && arg2 != null) {
                WidgetRoute.SavedItem(id = arg1, type = arg2)
            } else {
                WidgetRoute.SavedLibrary
            }
            "saved_library" -> WidgetRoute.SavedLibrary
            "scanner" -> WidgetRoute.Scanner
            "schedule" -> WidgetRoute.Schedule
            "community" -> WidgetRoute.Community
            "offline_library" -> WidgetRoute.OfflineLibrary
            "consistency_summary" -> WidgetRoute.ConsistencySummary
            "creator_release" -> if (arg1 != null) {
                WidgetRoute.CreatorRelease(creatorId = arg1, itemId = arg2)
            } else {
                WidgetRoute.Home
            }
            "tasbih_tool" -> WidgetRoute.TasbihTool
            else -> null
        }
    }

    @JvmStatic
    fun resolveAppPath(intent: Intent?): String? {
        return parse(intent)?.toAppPath()
    }

    private fun sanitize(raw: String?): String? {
        val trimmed = raw?.trim().orEmpty()
        if (trimmed.isEmpty() || trimmed.length > 200) return null
        if (trimmed.contains("..") || trimmed.contains('\n') || trimmed.contains('\r')) return null
        return trimmed
    }
}
