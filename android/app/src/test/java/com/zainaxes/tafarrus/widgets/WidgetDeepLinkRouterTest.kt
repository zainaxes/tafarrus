package com.zainaxes.tafarrus.widgets

import com.zainaxes.tafarrus.widgets.core.routing.WidgetRoute
import org.junit.Assert.assertEquals
import org.junit.Test

class WidgetDeepLinkRouterTest {
    @Test
    fun readerRouteEncodesModuleAndOffset() {
        val path = WidgetRoute.Reader(bookId = "bahar-e-shariat", moduleId = "ch 1", offset = 42).toAppPath()
        assertEquals("/book/bahar-e-shariat?module=ch+1&page=42", path)
    }

    @Test
    fun savedItemRoutesByContentType() {
        assertEquals("/track/item-1", WidgetRoute.SavedItem("item-1", "audio").toAppPath())
        assertEquals("/clips/clip-2", WidgetRoute.SavedItem("clip-2", "clip").toAppPath())
        assertEquals("/book/book-3", WidgetRoute.SavedItem("book-3", "book").toAppPath())
        assertEquals("/saved?item=ex-4", WidgetRoute.SavedItem("ex-4", "excerpt").toAppPath())
    }

    @Test
    fun utilityRoutesResolveToCanonicalAppPaths() {
        assertEquals("/search?scan=1", WidgetRoute.Scanner.toAppPath())
        assertEquals("/settings?section=schedule", WidgetRoute.Schedule.toAppPath())
        assertEquals("/social-corner", WidgetRoute.Community.toAppPath())
        assertEquals("/offline", WidgetRoute.OfflineLibrary.toAppPath())
        assertEquals("/recap", WidgetRoute.ConsistencySummary.toAppPath())
        assertEquals("/tools/tasbih", WidgetRoute.TasbihTool.toAppPath())
    }

    @Test
    fun quickLaunchAndMediaRoutesStayDistinct() {
        assertEquals("/tadabbur/quran", WidgetRoute.Quran.toAppPath())
        assertEquals("/tadabbur/hadith", WidgetRoute.Hadith.toAppPath())
        assertEquals("/search?focus=1", WidgetRoute.Search(focus = true).toAppPath())
        assertEquals("/search?voice=1", WidgetRoute.Search(voice = true).toAppPath())
        assertEquals(
            "/track/trk-9?autoplay=1&t=35",
            WidgetRoute.AudioPlayer(trackId = "trk-9", autoplay = true, positionSec = 35).toAppPath()
        )
        val codes = setOf(
            WidgetRoute.Quran.requestCode(),
            WidgetRoute.Hadith.requestCode(),
            WidgetRoute.Search(focus = true).requestCode(),
            WidgetRoute.Search(voice = true).requestCode(),
            WidgetRoute.ClipsFeed().requestCode(),
            WidgetRoute.SavedLibrary.requestCode()
        )
        assertEquals(6, codes.size)
    }
}
