package com.zainaxes.tafarrus.widgets.core.routing

import android.content.Intent
import android.net.Uri

/**
 * Single validated parser converting widget extras AND canonical taffarus://feature/<path> URIs
 * into typed WidgetRoutes. Defensively ignores malformed input and returns null for non-widget intents.
 */
object WidgetDeepLinkRouter {
    fun parse(intent: Intent?): WidgetRoute? {
        if (intent == null) return null

        val type = intent.getStringExtra(WidgetIntentFactory.EXTRA_WIDGET_ROUTE_TYPE)
            ?.trim()
            ?.lowercase()
            .orEmpty()

        if (type.isNotEmpty()) {
            val arg1 = sanitize(intent.getStringExtra(WidgetIntentFactory.EXTRA_WIDGET_ARG_1))
            val arg2 = sanitize(intent.getStringExtra(WidgetIntentFactory.EXTRA_WIDGET_ARG_2))
            val offset = intent.getIntExtra(WidgetIntentFactory.EXTRA_WIDGET_OFFSET, 0).coerceAtLeast(0)
            val autoplay = intent.getBooleanExtra(WidgetIntentFactory.EXTRA_WIDGET_AUTOPLAY, false)
            val voice = intent.getBooleanExtra(WidgetIntentFactory.EXTRA_WIDGET_VOICE, false)

            return when (type) {
                "home" -> WidgetRoute.Home
                "quran" -> WidgetRoute.Quran
                "hadith" -> WidgetRoute.Hadith
                "search" -> WidgetRoute.Search(query = arg1, focus = offset == 1 || !voice, voice = voice)
                "audio_player" -> WidgetRoute.AudioPlayer(trackId = arg1, autoplay = autoplay, positionSec = offset)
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

        // Fallback: parse canonical taffarus://feature/<path> URI directly
        return parseUri(intent.data)
    }

    fun parseUri(uri: Uri?): WidgetRoute? {
        if (uri == null) return null
        val scheme = uri.scheme?.lowercase().orEmpty()
        if (scheme != "taffarus" && scheme != "lawaih") return null
        if (!uri.authority.equals("feature", ignoreCase = true)) return null

        val segments = uri.pathSegments.orEmpty().mapNotNull { sanitize(it) }
        val head = segments.firstOrNull()?.lowercase().orEmpty()
        val second = segments.getOrNull(1)
        val third = segments.getOrNull(2)

        return when (head) {
            "home" -> WidgetRoute.Home
            "quran" -> WidgetRoute.Quran
            "hadith" -> WidgetRoute.Hadith
            "search" -> WidgetRoute.Search(
                query = sanitize(uri.getQueryParameter("q")),
                focus = uri.getQueryParameter("focus") == "1",
                voice = uri.getQueryParameter("voice") == "1"
            )
            "audio", "track" -> WidgetRoute.AudioPlayer(
                trackId = second,
                autoplay = uri.getQueryParameter("autoplay") == "1",
                positionSec = uri.getQueryParameter("t")?.toIntOrNull()?.coerceAtLeast(0) ?: 0
            )
            "clips" -> WidgetRoute.ClipsFeed(second)
            "reading", "books" -> WidgetRoute.ReadingCenter
            "reader" -> if (second != null) {
                WidgetRoute.Reader(
                    bookId = second,
                    moduleId = sanitize(uri.getQueryParameter("module")),
                    offset = uri.getQueryParameter("offset")?.toIntOrNull()?.coerceAtLeast(0) ?: 0
                )
            } else {
                WidgetRoute.ReadingCenter
            }
            "saved-item" -> if (second != null && third != null) {
                WidgetRoute.SavedItem(id = third, type = second)
            } else {
                WidgetRoute.SavedLibrary
            }
            "library", "saved" -> WidgetRoute.SavedLibrary
            "scanner" -> WidgetRoute.Scanner
            "schedule" -> WidgetRoute.Schedule
            "community" -> WidgetRoute.Community
            "offline" -> WidgetRoute.OfflineLibrary
            "ledger" -> WidgetRoute.ConsistencySummary
            "creator" -> if (second != null) {
                WidgetRoute.CreatorRelease(creatorId = second, itemId = third)
            } else {
                WidgetRoute.Home
            }
            "tasbih" -> WidgetRoute.TasbihTool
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
