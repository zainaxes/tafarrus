package com.zainaxes.tafarrus.widgets.data.repository

import com.zainaxes.tafarrus.widgets.data.db.TaffarusWidgetDatabase
import com.zainaxes.tafarrus.widgets.data.db.WidgetSnapshotCacheEntity
import com.zainaxes.tafarrus.widgets.data.model.CommunityCounterSnapshot
import com.zainaxes.tafarrus.widgets.data.model.ConsistencyLedgerSnapshot
import com.zainaxes.tafarrus.widgets.data.model.ContinueReadingSnapshot
import com.zainaxes.tafarrus.widgets.data.model.CreatorCatalogSnapshot
import com.zainaxes.tafarrus.widgets.data.model.DailyExcerptSnapshot
import com.zainaxes.tafarrus.widgets.data.model.NowPlayingSnapshot
import com.zainaxes.tafarrus.widgets.data.model.OfflineLibrarySnapshot
import com.zainaxes.tafarrus.widgets.data.model.SavedFeedSnapshot
import com.zainaxes.tafarrus.widgets.data.model.ScheduleCardSnapshot
import com.zainaxes.tafarrus.widgets.data.model.WidgetSnapshotKeys
import com.zainaxes.tafarrus.widgets.domain.ConsistencyAggregator
import com.zainaxes.tafarrus.widgets.domain.ConsistencySummary
import com.zainaxes.tafarrus.widgets.domain.WidgetSnapshotAssembler
import java.time.Clock
import java.time.LocalDate

class WidgetSnapshotRepository(
    private val database: TaffarusWidgetDatabase,
    private val clock: Clock = Clock.systemDefaultZone()
) {
    private val dao get() = database.widgetSnapshotDao()

    suspend fun getNowPlaying(): NowPlayingSnapshot {
        return WidgetSnapshotAssembler.decodeNowPlaying(dao.getSnapshot(WidgetSnapshotKeys.NOW_PLAYING)?.payloadJson)
    }

    suspend fun saveNowPlaying(snapshot: NowPlayingSnapshot) {
        upsert(WidgetSnapshotKeys.NOW_PLAYING, WidgetSnapshotAssembler.encodeNowPlaying(snapshot))
    }

    suspend fun getContinueReading(): ContinueReadingSnapshot {
        return WidgetSnapshotAssembler.decodeContinueReading(
            dao.getSnapshot(WidgetSnapshotKeys.CONTINUE_READING)?.payloadJson
        )
    }

    suspend fun saveContinueReading(snapshot: ContinueReadingSnapshot) {
        upsert(WidgetSnapshotKeys.CONTINUE_READING, WidgetSnapshotAssembler.encodeContinueReading(snapshot))
    }

    suspend fun getDailyExcerpt(): DailyExcerptSnapshot {
        return WidgetSnapshotAssembler.decodeDailyExcerpt(
            dao.getSnapshot(WidgetSnapshotKeys.DAILY_EXCERPT)?.payloadJson
        )
    }

    suspend fun saveDailyExcerpt(snapshot: DailyExcerptSnapshot) {
        upsert(WidgetSnapshotKeys.DAILY_EXCERPT, WidgetSnapshotAssembler.encodeDailyExcerpt(snapshot))
    }

    suspend fun getSavedExcerptPool(): DailyExcerptSnapshot {
        val raw = dao.getSnapshot(WidgetSnapshotKeys.DAILY_EXCERPT_SAVED_POOL)?.payloadJson
        return if (raw.isNullOrBlank()) {
            DailyExcerptSnapshot(items = emptyList())
        } else {
            WidgetSnapshotAssembler.decodeDailyExcerpt(raw)
        }
    }

    suspend fun saveSavedExcerptPool(snapshot: DailyExcerptSnapshot) {
        upsert(WidgetSnapshotKeys.DAILY_EXCERPT_SAVED_POOL, WidgetSnapshotAssembler.encodeDailyExcerpt(snapshot))
    }

    suspend fun getScheduleCard(): ScheduleCardSnapshot {
        return WidgetSnapshotAssembler.decodeScheduleCard(
            dao.getSnapshot(WidgetSnapshotKeys.SCHEDULE_CARD)?.payloadJson
        )
    }

    suspend fun saveScheduleCard(snapshot: ScheduleCardSnapshot) {
        upsert(WidgetSnapshotKeys.SCHEDULE_CARD, WidgetSnapshotAssembler.encodeScheduleCard(snapshot))
    }

    suspend fun getSavedFeed(): SavedFeedSnapshot {
        return WidgetSnapshotAssembler.decodeSavedFeed(dao.getSnapshot(WidgetSnapshotKeys.SAVED_FEED)?.payloadJson)
    }

    suspend fun saveSavedFeed(snapshot: SavedFeedSnapshot) {
        upsert(WidgetSnapshotKeys.SAVED_FEED, WidgetSnapshotAssembler.encodeSavedFeed(snapshot))
    }

    suspend fun getCommunityCounter(): CommunityCounterSnapshot {
        return WidgetSnapshotAssembler.decodeCommunityCounter(
            dao.getSnapshot(WidgetSnapshotKeys.COMMUNITY_COUNTER)?.payloadJson
        )
    }

    suspend fun saveCommunityCounter(snapshot: CommunityCounterSnapshot) {
        upsert(WidgetSnapshotKeys.COMMUNITY_COUNTER, WidgetSnapshotAssembler.encodeCommunityCounter(snapshot))
    }

    suspend fun getOfflineLibrary(): OfflineLibrarySnapshot {
        return WidgetSnapshotAssembler.decodeOfflineLibrary(
            dao.getSnapshot(WidgetSnapshotKeys.OFFLINE_LIBRARY)?.payloadJson
        )
    }

    suspend fun saveOfflineLibrary(snapshot: OfflineLibrarySnapshot) {
        upsert(WidgetSnapshotKeys.OFFLINE_LIBRARY, WidgetSnapshotAssembler.encodeOfflineLibrary(snapshot))
    }

    suspend fun getConsistencySnapshot(): ConsistencyLedgerSnapshot {
        return WidgetSnapshotAssembler.decodeConsistencyLedger(
            dao.getSnapshot(WidgetSnapshotKeys.CONSISTENCY_LEDGER)?.payloadJson
        )
    }

    suspend fun saveConsistencySnapshot(snapshot: ConsistencyLedgerSnapshot) {
        upsert(WidgetSnapshotKeys.CONSISTENCY_LEDGER, WidgetSnapshotAssembler.encodeConsistencyLedger(snapshot))
    }

    suspend fun getConsistencySummary(): ConsistencySummary {
        val today = LocalDate.now(clock)
        val snap = getConsistencySnapshot()
        val readingMinutes = if (snap.activeDateIso == today.toString()) snap.readingMinutesToday else 0
        val summaries = database.tasbihDailyHistoryDao()
            .getDailyTapSummariesSince(today.minusDays(365).toString())
        val dhikrMap = summaries.associate { it.localDateIso to it.totalTaps }
        return ConsistencyAggregator.compute(
            today = today,
            readingMinutesToday = readingMinutes,
            readingGoalMinutes = snap.readingGoalMinutes,
            dhikrTapsByDate = dhikrMap,
            dhikrGoalTaps = snap.dhikrGoalTaps,
            readingActiveDatesIso = snap.readingActiveDatesIso.toSet()
        )
    }

    suspend fun getCreatorCatalog(): CreatorCatalogSnapshot {
        return WidgetSnapshotAssembler.decodeCreatorCatalog(
            dao.getSnapshot(WidgetSnapshotKeys.CREATOR_CATALOG)?.payloadJson
        )
    }

    suspend fun saveCreatorCatalog(snapshot: CreatorCatalogSnapshot) {
        upsert(WidgetSnapshotKeys.CREATOR_CATALOG, WidgetSnapshotAssembler.encodeCreatorCatalog(snapshot))
    }

    private suspend fun upsert(key: String, payloadJson: String) {
        dao.upsertSnapshot(
            WidgetSnapshotCacheEntity(
                widgetKey = key,
                payloadJson = payloadJson,
                updatedAtEpochMs = clock.millis()
            )
        )
    }
}
