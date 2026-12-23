package com.zainaxes.tafarrus.widgets.domain

import com.zainaxes.tafarrus.widgets.data.model.CommunityCounterSnapshot
import com.zainaxes.tafarrus.widgets.data.model.ConsistencyLedgerSnapshot
import com.zainaxes.tafarrus.widgets.data.model.ContinueReadingSnapshot
import com.zainaxes.tafarrus.widgets.data.model.CreatorCatalogSnapshot
import com.zainaxes.tafarrus.widgets.data.model.DailyExcerptSnapshot
import com.zainaxes.tafarrus.widgets.data.model.ExcerptItem
import com.zainaxes.tafarrus.widgets.data.model.NowPlayingSnapshot
import com.zainaxes.tafarrus.widgets.data.model.OfflineLibrarySnapshot
import com.zainaxes.tafarrus.widgets.data.model.SavedFeedSnapshot
import com.zainaxes.tafarrus.widgets.data.model.ScheduleBlock
import com.zainaxes.tafarrus.widgets.data.model.ScheduleCardSnapshot
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.time.LocalDate

object WidgetSnapshotAssembler {
    val json: Json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
        coerceInputValues = true
    }

    val DEFAULT_EXCERPTS: List<ExcerptItem> = listOf(
        ExcerptItem(
            id = "curated_dhikr",
            text = "Verily, in the remembrance of Allah do hearts find rest.",
            sourceTitle = "Surah Ar-Ra'd 13:28",
            author = "Al-Quran",
            script = "EN"
        ),
        ExcerptItem(
            id = "curated_patience",
            text = "Seek help through patience and prayer. Indeed, Allah is with the patient.",
            sourceTitle = "Surah Al-Baqarah 2:153",
            author = "Al-Quran",
            script = "EN"
        ),
        ExcerptItem(
            id = "curated_arabic_01",
            text = "أَلَا بِذِكْرِ اللّٰهِ تَطْمَئِنُّ الْقُلُوْبُ",
            sourceTitle = "سورة الرعد ١٣:٢٨",
            author = "القرآن الكريم",
            script = "AR"
        )
    )

    val DEFAULT_SCHEDULE_BLOCKS: List<ScheduleBlock> = listOf(
        ScheduleBlock(
            id = "morning_reading",
            windowLabel = "Morning Reading",
            title = "Daily Quran Tadabbur",
            subLabel = "Reflective reading",
            startMinuteOfDay = 5 * 60,
            endMinuteOfDay = 10 * 60,
            actionLabel = "Open",
            routeType = "reading_center"
        ),
        ScheduleBlock(
            id = "midday_adhkar",
            windowLabel = "Midday Adhkar",
            title = "Post-Prayer Tasbih",
            subLabel = "SubhanAllah · Alhamdulillah · Allahu Akbar",
            startMinuteOfDay = 12 * 60,
            endMinuteOfDay = 15 * 60,
            actionLabel = "Open",
            routeType = "tasbih_tool"
        ),
        ScheduleBlock(
            id = "evening_audio",
            windowLabel = "Evening Audio",
            title = "Quiet Lecture & Tilawat",
            subLabel = "Resume listening",
            startMinuteOfDay = 17 * 60,
            endMinuteOfDay = 23 * 60,
            actionLabel = "Play",
            routeType = "audio_player"
        )
    )

    fun encodeNowPlaying(snapshot: NowPlayingSnapshot): String = json.encodeToString(snapshot)
    fun decodeNowPlaying(raw: String?): NowPlayingSnapshot =
        decodeOrDefault(raw) { NowPlayingSnapshot() }

    fun encodeContinueReading(snapshot: ContinueReadingSnapshot): String = json.encodeToString(snapshot)
    fun decodeContinueReading(raw: String?): ContinueReadingSnapshot =
        decodeOrDefault(raw) { ContinueReadingSnapshot() }

    fun encodeDailyExcerpt(snapshot: DailyExcerptSnapshot): String = json.encodeToString(snapshot)
    fun decodeDailyExcerpt(raw: String?): DailyExcerptSnapshot =
        decodeOrDefault(raw) {
            DailyExcerptSnapshot(
                items = DEFAULT_EXCERPTS,
                activeIndex = 0,
                activeDateIso = LocalDate.now().toString()
            )
        }

    fun encodeScheduleCard(snapshot: ScheduleCardSnapshot): String = json.encodeToString(snapshot)
    fun decodeScheduleCard(raw: String?): ScheduleCardSnapshot =
        decodeOrDefault(raw) { ScheduleCardSnapshot(blocks = DEFAULT_SCHEDULE_BLOCKS) }

    fun encodeSavedFeed(snapshot: SavedFeedSnapshot): String = json.encodeToString(snapshot)
    fun decodeSavedFeed(raw: String?): SavedFeedSnapshot =
        decodeOrDefault(raw) { SavedFeedSnapshot() }

    fun encodeCommunityCounter(snapshot: CommunityCounterSnapshot): String = json.encodeToString(snapshot)
    fun decodeCommunityCounter(raw: String?): CommunityCounterSnapshot =
        decodeOrDefault(raw) { CommunityCounterSnapshot() }

    fun encodeOfflineLibrary(snapshot: OfflineLibrarySnapshot): String = json.encodeToString(snapshot)
    fun decodeOfflineLibrary(raw: String?): OfflineLibrarySnapshot =
        decodeOrDefault(raw) { OfflineLibrarySnapshot() }

    fun encodeConsistencyLedger(snapshot: ConsistencyLedgerSnapshot): String = json.encodeToString(snapshot)
    fun decodeConsistencyLedger(raw: String?): ConsistencyLedgerSnapshot =
        decodeOrDefault(raw) { ConsistencyLedgerSnapshot(activeDateIso = LocalDate.now().toString()) }

    fun encodeCreatorCatalog(snapshot: CreatorCatalogSnapshot): String = json.encodeToString(snapshot)
    fun decodeCreatorCatalog(raw: String?): CreatorCatalogSnapshot =
        decodeOrDefault(raw) { CreatorCatalogSnapshot() }

    private inline fun <reified T> decodeOrDefault(raw: String?, fallback: () -> T): T {
        if (raw.isNullOrBlank()) return fallback()
        return runCatching { json.decodeFromString<T>(raw) }.getOrElse { fallback() }
    }
}
