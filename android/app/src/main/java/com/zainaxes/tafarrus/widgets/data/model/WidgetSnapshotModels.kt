package com.zainaxes.tafarrus.widgets.data.model

import kotlinx.serialization.Serializable

object WidgetSnapshotKeys {
    const val NOW_PLAYING = "now_playing"
    const val CONTINUE_READING = "continue_reading"
    const val DAILY_EXCERPT = "daily_excerpt"
    const val DAILY_EXCERPT_SAVED_POOL = "daily_excerpt_saved_pool"
    const val SCHEDULE_CARD = "schedule_card"
    const val COMMUNITY_COUNTER = "community_counter"
    const val CONSISTENCY_LEDGER = "consistency_ledger"
    const val SAVED_FEED = "saved_feed"
    const val OFFLINE_LIBRARY = "offline_library"
    const val CREATOR_CATALOG = "creator_catalog"
}

@Serializable
data class NowPlayingSnapshot(
    val schemaVersion: Int = 1,
    val trackId: String? = null,
    val title: String = "",
    val speaker: String = "",
    val sourceLabel: String = "",
    val coverUrl: String = "",
    val isPlaying: Boolean = false,
    val positionMs: Long = 0L,
    val durationMs: Long = 0L,
    val updatedAtEpochMs: Long = 0L
)

@Serializable
data class ContinueReadingSnapshot(
    val schemaVersion: Int = 1,
    val bookId: String? = null,
    val bookTitle: String = "",
    val moduleId: String? = null,
    val moduleLabel: String = "",
    val pageCurrent: Int = 0,
    val pageTotal: Int = 0,
    val progressPercent: Int = 0,
    val scrollOffset: Int = 0,
    val excerptText: String = "",
    val coverUrl: String = "",
    val isUrduNastaliq: Boolean = false,
    val updatedAtEpochMs: Long = 0L
)

@Serializable
data class ExcerptItem(
    val id: String,
    val text: String,
    val sourceTitle: String,
    val author: String = "",
    val script: String = "EN",
    val deepLinkType: String = "reading_center",
    val targetId: String? = null
)

@Serializable
data class DailyExcerptSnapshot(
    val schemaVersion: Int = 1,
    val items: List<ExcerptItem> = emptyList(),
    val activeIndex: Int = 0,
    val activeDateIso: String = ""
)

@Serializable
data class ScheduleBlock(
    val id: String,
    val windowLabel: String,
    val title: String,
    val subLabel: String = "",
    val startMinuteOfDay: Int,
    val endMinuteOfDay: Int,
    val actionLabel: String = "Open",
    val routeType: String = "reading_center",
    val targetId: String? = null
)

@Serializable
data class ScheduleCardSnapshot(
    val schemaVersion: Int = 1,
    val blocks: List<ScheduleBlock> = emptyList(),
    val updatedAtEpochMs: Long = 0L
)

@Serializable
data class SavedFeedItem(
    val id: String,
    val type: String,
    val title: String,
    val meta: String = "",
    val coverUrl: String = "",
    val savedAtEpochMs: Long = 0L
)

@Serializable
data class SavedFeedSnapshot(
    val schemaVersion: Int = 1,
    val items: List<SavedFeedItem> = emptyList(),
    val totalCount: Int = 0
)

@Serializable
data class CommunityCounterSnapshot(
    val schemaVersion: Int = 1,
    val count: Long = 0L,
    val label: String = "Active now",
    val updatedAtEpochMs: Long = 0L
)

@Serializable
data class OfflineItem(
    val id: String,
    val type: String,
    val title: String,
    val meta: String = "",
    val localPath: String = "",
    val coverUrl: String = "",
    val progressPercent: Int = 0
)

@Serializable
data class OfflineLibrarySnapshot(
    val schemaVersion: Int = 1,
    val items: List<OfflineItem> = emptyList(),
    val totalCount: Int = 0
)

@Serializable
data class ConsistencyLedgerSnapshot(
    val schemaVersion: Int = 1,
    val readingMinutesToday: Int = 0,
    val readingGoalMinutes: Int = 30,
    val dhikrGoalTaps: Int = 100,
    val activeDateIso: String = "",
    val readingActiveDatesIso: List<String> = emptyList()
)

@Serializable
data class CreatorDirectoryEntry(
    val creatorId: String,
    val creatorName: String,
    val latestItemId: String? = null,
    val latestItemType: String? = null,
    val latestTitle: String? = null,
    val coverUrl: String = "",
    val latestPublishedAtEpochMs: Long? = null
)

@Serializable
data class CreatorCatalogSnapshot(
    val schemaVersion: Int = 1,
    val creators: List<CreatorDirectoryEntry> = emptyList()
)
