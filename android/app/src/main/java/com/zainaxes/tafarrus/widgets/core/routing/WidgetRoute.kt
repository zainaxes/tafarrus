package com.zainaxes.tafarrus.widgets.core.routing

import android.net.Uri
import java.net.URLEncoder

/**
 * Strongly typed deep-link destinations emitted by all Taffarus widgets.
 * Every route produces a unique canonical URI and requestCode so Android's
 * Intent.filterEquals() and PendingIntent cache never collide across buttons.
 */
sealed interface WidgetRoute {
    data object Home : WidgetRoute
    data object Quran : WidgetRoute
    data object Hadith : WidgetRoute
    data class Search(
        val query: String? = null,
        val focus: Boolean = false,
        val voice: Boolean = false
    ) : WidgetRoute
    data class AudioPlayer(
        val trackId: String? = null,
        val autoplay: Boolean = false,
        val positionSec: Int = 0
    ) : WidgetRoute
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
        Quran -> "/tadabbur/quran"
        Hadith -> "/tadabbur/hadith"
        is Search -> {
            val params = buildList {
                if (!query.isNullOrBlank()) add("q=${encodeQuery(query)}")
                if (voice) add("voice=1")
                else if (focus) add("focus=1")
            }
            if (params.isEmpty()) "/search?focus=1" else "/search?${params.joinToString("&")}"
        }
        is AudioPlayer -> {
            if (!trackId.isNullOrBlank()) {
                val base = "/track/${encodeSegment(trackId)}"
                val params = buildList {
                    if (autoplay) add("autoplay=1")
                    if (positionSec > 0) add("t=$positionSec")
                }
                if (params.isEmpty()) base else "$base?${params.joinToString("&")}"
            } else {
                "/quran"
            }
        }
        is ClipsFeed -> if (!clipId.isNullOrBlank()) "/clips/${encodeSegment(clipId)}" else "/clips"
        ReadingCenter -> "/books"
        is Reader -> {
            val mod = moduleId?.trim()?.lowercase().orEmpty()
            when {
                mod == "quran" && bookId.contains(':') -> {
                    val parts = bookId.split(':')
                    val surah = parts.getOrNull(0)?.trim().orEmpty()
                    val ayah = parts.getOrNull(1)?.trim().orEmpty()
                    if (surah.isNotEmpty() && ayah.isNotEmpty()) {
                        "/tadabbur/quran/$surah/$ayah"
                    } else {
                        "/tadabbur/quran"
                    }
                }
                mod == "quran" -> "/tadabbur/quran"
                mod == "ahadith" || mod == "hadith" -> "/tadabbur/hadith"
                mod == "fiqh" -> "/tadabbur/fiqh/${encodeSegment(bookId)}"
                mod == "ibadah" -> "/tadabbur/ibadah"
                mod == "names" -> "/tadabbur/names"
                else -> {
                    val base = "/book/${encodeSegment(bookId)}"
                    val query = buildList {
                        if (!moduleId.isNullOrBlank()) add("module=${encodeQuery(moduleId)}")
                        if (offset > 0) add("page=$offset")
                    }
                    if (query.isEmpty()) base else "$base?${query.joinToString("&")}"
                }
            }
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

    /**
     * Canonical unique Intent.data URI for PendingIntent isolation.
     * Prevents Android from collapsing distinct shortcut buttons into one PendingIntent.
     */
    fun toDeepLinkUri(): Uri {
        val builder = Uri.Builder()
            .scheme("taffarus")
            .authority("feature")
        when (this) {
            Home -> builder.appendPath("home")
            Quran -> builder.appendPath("quran")
            Hadith -> builder.appendPath("hadith")
            is Search -> {
                builder.appendPath("search")
                if (!query.isNullOrBlank()) builder.appendQueryParameter("q", query.trim())
                if (voice) builder.appendQueryParameter("voice", "1")
                else if (focus) builder.appendQueryParameter("focus", "1")
            }
            is AudioPlayer -> {
                builder.appendPath("audio")
                if (!trackId.isNullOrBlank()) builder.appendPath(trackId.trim())
                if (autoplay) builder.appendQueryParameter("autoplay", "1")
                if (positionSec > 0) builder.appendQueryParameter("t", positionSec.toString())
            }
            is ClipsFeed -> {
                builder.appendPath("clips")
                if (!clipId.isNullOrBlank()) builder.appendPath(clipId.trim())
            }
            ReadingCenter -> builder.appendPath("reading")
            is Reader -> {
                builder.appendPath("reader")
                builder.appendPath(bookId.trim())
                if (!moduleId.isNullOrBlank()) builder.appendQueryParameter("module", moduleId.trim())
                if (offset > 0) builder.appendQueryParameter("offset", offset.toString())
            }
            is SavedItem -> {
                builder.appendPath("saved-item")
                builder.appendPath(type.trim().lowercase())
                builder.appendPath(id.trim())
            }
            SavedLibrary -> builder.appendPath("library")
            Scanner -> builder.appendPath("scanner")
            Schedule -> builder.appendPath("schedule")
            Community -> builder.appendPath("community")
            OfflineLibrary -> builder.appendPath("offline")
            ConsistencySummary -> builder.appendPath("ledger")
            is CreatorRelease -> {
                builder.appendPath("creator")
                builder.appendPath(creatorId.trim())
                if (!itemId.isNullOrBlank()) builder.appendPath(itemId.trim())
            }
            TasbihTool -> builder.appendPath("tasbih")
        }
        return builder.build()
    }

    /**
     * Deterministic unique positive requestCode per route/feature.
     */
    fun requestCode(): Int = when (this) {
        Home -> 1001
        Quran -> 1002
        Hadith -> 1003
        is Search -> if (voice) 1004 else if (!query.isNullOrBlank()) 1005 else 1006
        is AudioPlayer -> 1010 + (stableHash(trackId.orEmpty()) % 500)
        is ClipsFeed -> 1600 + (stableHash(clipId.orEmpty()) % 200)
        ReadingCenter -> 1007
        is Reader -> 2000 + (stableHash("${moduleId.orEmpty()}:$bookId") % 500)
        is SavedItem -> 2600 + (stableHash("$type:$id") % 500)
        SavedLibrary -> 1008
        Scanner -> 1009
        Schedule -> 1011
        Community -> 1012
        OfflineLibrary -> 1013
        ConsistencySummary -> 1014
        is CreatorRelease -> 3200 + (stableHash("$creatorId:${itemId.orEmpty()}") % 500)
        TasbihTool -> 1015
    }

    private fun stableHash(raw: String): Int {
        var h = 17
        for (c in raw) {
            h = 31 * h + c.code
        }
        return h and 0x7FFFFFFF
    }

    private fun encodeSegment(raw: String): String =
        URLEncoder.encode(raw.trim(), Charsets.UTF_8.name()).replace("+", "%20")

    private fun encodeQuery(raw: String): String =
        URLEncoder.encode(raw.trim(), Charsets.UTF_8.name())
}
