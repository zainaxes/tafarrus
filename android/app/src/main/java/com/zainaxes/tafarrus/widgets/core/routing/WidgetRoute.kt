package com.zainaxes.tafarrus.widgets.core.routing

/**
 * Strongly typed deep-link destinations emitted by all 11 Taffarus widgets.
 */
sealed interface WidgetRoute {
    data object Home : WidgetRoute
    data class AudioPlayer(val trackId: String? = null) : WidgetRoute
    data class ClipsFeed(val clipId: String? = null) : WidgetRoute
    data object ReadingCenter : WidgetRoute
    data class Reader(
        val bookId: String,
        val moduleId: String? = null,
        val offset: Int = 0
    ) : WidgetRoute
    data class SavedItem(val id: String, val type: String) : WidgetRoute
    data object SavedLibrary : WidgetRoute
    data object Scanner : WidgetRoute
    data object Schedule : WidgetRoute
    data object Community : WidgetRoute
    data object OfflineLibrary : WidgetRoute
    data object ConsistencySummary : WidgetRoute
    data class CreatorRelease(val creatorId: String, val itemId: String? = null) : WidgetRoute
    data object TasbihTool : WidgetRoute

    fun toAppPath(): String = when (this) {
        Home -> "/"
        is AudioPlayer -> if (!trackId.isNullOrBlank()) "/track/${encodeSegment(trackId)}" else "/quran"
        is ClipsFeed -> if (!clipId.isNullOrBlank()) "/clips/${encodeSegment(clipId)}" else "/clips"
        ReadingCenter -> "/books"
        is Reader -> {
            val base = "/book/${encodeSegment(bookId)}"
            val query = buildList {
                if (!moduleId.isNullOrBlank()) add("module=${encodeQuery(moduleId)}")
                if (offset > 0) add("offset=$offset")
            }
            if (query.isEmpty()) base else "$base?${query.joinToString("&")}"
        }
        is SavedItem -> when (type.lowercase()) {
            "audio", "track" -> "/track/${encodeSegment(id)}"
            "clip", "video" -> "/clips/${encodeSegment(id)}"
            "book", "reading" -> "/book/${encodeSegment(id)}"
            else -> "/saved?item=${encodeQuery(id)}"
        }
        SavedLibrary -> "/saved"
        Scanner -> "/search?scan=1"
        Schedule -> "/settings?section=schedule"
        Community -> "/social-corner"
        OfflineLibrary -> "/offline"
        ConsistencySummary -> "/recap"
        is CreatorRelease -> {
            if (!itemId.isNullOrBlank()) {
                "/track/${encodeSegment(itemId)}?creator=${encodeQuery(creatorId)}"
            } else {
                "/creator/${encodeSegment(creatorId)}"
            }
        }
        TasbihTool -> "/tools/tasbih"
    }

    private fun encodeSegment(raw: String): String =
        java.net.URLEncoder.encode(raw.trim(), Charsets.UTF_8.name()).replace("+", "%20")

    private fun encodeQuery(raw: String): String =
        java.net.URLEncoder.encode(raw.trim(), Charsets.UTF_8.name())
}
