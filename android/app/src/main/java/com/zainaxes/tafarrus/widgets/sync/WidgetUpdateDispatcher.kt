package com.zainaxes.tafarrus.widgets.sync

import android.content.Context
import androidx.glance.appwidget.updateAll
import com.zainaxes.tafarrus.widgets.data.db.WidgetDatabaseProvider
import com.zainaxes.tafarrus.widgets.data.model.CommunityCounterSnapshot
import com.zainaxes.tafarrus.widgets.data.model.ConsistencyLedgerSnapshot
import com.zainaxes.tafarrus.widgets.data.model.ContinueReadingSnapshot
import com.zainaxes.tafarrus.widgets.data.model.CreatorCatalogSnapshot
import com.zainaxes.tafarrus.widgets.data.model.DailyExcerptSnapshot
import com.zainaxes.tafarrus.widgets.data.model.NowPlayingSnapshot
import com.zainaxes.tafarrus.widgets.data.model.OfflineLibrarySnapshot
import com.zainaxes.tafarrus.widgets.data.model.SavedFeedSnapshot
import com.zainaxes.tafarrus.widgets.data.model.ScheduleCardSnapshot
import com.zainaxes.tafarrus.widgets.data.repository.CreatorWidgetRepository
import com.zainaxes.tafarrus.widgets.data.repository.WidgetSnapshotRepository
import com.zainaxes.tafarrus.widgets.engine.glance.CommunityCounterGlanceWidget
import com.zainaxes.tafarrus.widgets.engine.glance.ConsistencyLedgerGlanceWidget
import com.zainaxes.tafarrus.widgets.engine.glance.ContinueReadingGlanceWidget
import com.zainaxes.tafarrus.widgets.engine.glance.CreatorLatestGlanceWidget
import com.zainaxes.tafarrus.widgets.engine.glance.DailyExcerptGlanceWidget
import com.zainaxes.tafarrus.widgets.engine.glance.NowPlayingGlanceWidget
import com.zainaxes.tafarrus.widgets.engine.glance.OfflineLibraryGlanceWidget
import com.zainaxes.tafarrus.widgets.engine.glance.SavedFeedGlanceWidget
import com.zainaxes.tafarrus.widgets.engine.glance.ScheduleCardGlanceWidget
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * Centralized event-driven widget refresh dispatcher.
 * No tight polling loops and no per-second playback ticker spam.
 */
object WidgetUpdateDispatcher {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    @Volatile
    private var tasbihLedgerDebounceJob: Job? = null

    @JvmStatic
    fun onPlaybackChanged(
        context: Context,
        title: String,
        speaker: String,
        coverUrl: String,
        isPlaying: Boolean,
        trackId: String? = null,
        sourceLabel: String = "",
        positionMs: Long = 0L,
        durationMs: Long = 0L
    ) {
        val appCtx = context.applicationContext
        val prefs = appCtx.getSharedPreferences("lawaih_np", Context.MODE_PRIVATE)
        prefs.edit().apply {
            if (title.isNotBlank()) putString("title", title)
            if (speaker.isNotBlank()) putString("creator", speaker)
            if (coverUrl.isNotBlank()) putString("cover_url", coverUrl)
            if (!trackId.isNullOrBlank()) putString("track_id", trackId)
            if (sourceLabel.isNotBlank()) putString("source_label", sourceLabel)
            if (positionMs > 0L) putLong("position_ms", positionMs)
            if (durationMs > 0L) putLong("duration_ms", durationMs)
            putBoolean("is_playing", isPlaying)
            putBoolean("is_loading", false)
            putLong("updated_at", System.currentTimeMillis())
            apply()
        }
        runCatching {
            com.zainaxes.tafarrus.widgets.engine.nowplaying.NowPlayingWidgetRenderer.refreshAll(appCtx)
        }
        scope.launch {
            val repo = WidgetSnapshotRepository(WidgetDatabaseProvider.get(appCtx))
            val existing = repo.getNowPlaying()
            repo.saveNowPlaying(
                NowPlayingSnapshot(
                    trackId = trackId ?: existing.trackId,
                    title = title.ifBlank { existing.title },
                    speaker = speaker.ifBlank { existing.speaker },
                    sourceLabel = sourceLabel.ifBlank { existing.sourceLabel },
                    coverUrl = coverUrl.ifBlank { existing.coverUrl },
                    isPlaying = isPlaying,
                    positionMs = if (positionMs > 0L) positionMs else existing.positionMs,
                    durationMs = if (durationMs > 0L) durationMs else existing.durationMs,
                    updatedAtEpochMs = System.currentTimeMillis()
                )
            )
        }
    }

    @JvmStatic
    fun refreshNowPlaying(context: Context) {
        val appCtx = context.applicationContext
        runCatching {
            com.zainaxes.tafarrus.widgets.engine.nowplaying.NowPlayingWidgetRenderer.refreshAll(appCtx)
        }
        scope.launch {
            val prefs = appCtx.getSharedPreferences("lawaih_np", Context.MODE_PRIVATE)
            val title = prefs.getString("title", "").orEmpty()
            val speaker = prefs.getString("creator", "").orEmpty()
            val coverUrl = prefs.getString("cover_url", "").orEmpty()
            val trackId = prefs.getString("track_id", "").orEmpty().ifBlank { null }
            val isPlaying = prefs.getBoolean("is_playing", false)
            val posMs = prefs.getLong("position_ms", 0L)
            val durMs = prefs.getLong("duration_ms", 0L)
            if (title.isNotBlank()) {
                val repo = WidgetSnapshotRepository(WidgetDatabaseProvider.get(appCtx))
                val existing = repo.getNowPlaying()
                repo.saveNowPlaying(
                    existing.copy(
                        trackId = trackId ?: existing.trackId,
                        title = title,
                        speaker = speaker,
                        coverUrl = coverUrl.ifBlank { existing.coverUrl },
                        isPlaying = isPlaying,
                        positionMs = if (posMs > 0L) posMs else existing.positionMs,
                        durationMs = if (durMs > 0L) durMs else existing.durationMs,
                        updatedAtEpochMs = System.currentTimeMillis()
                    )
                )
            }
        }
    }

    fun onReadingProgressSaved(context: Context, snapshot: ContinueReadingSnapshot, consistency: ConsistencyLedgerSnapshot? = null) {
        val appCtx = context.applicationContext
        scope.launch {
            val repo = WidgetSnapshotRepository(WidgetDatabaseProvider.get(appCtx))
            repo.saveContinueReading(snapshot)
            if (consistency != null) {
                repo.saveConsistencySnapshot(consistency)
            }
            runCatching { ContinueReadingGlanceWidget().updateAll(appCtx) }
            runCatching { ConsistencyLedgerGlanceWidget().updateAll(appCtx) }
        }
    }

    fun onSavedFeedChanged(context: Context, feed: SavedFeedSnapshot, savedExcerpts: DailyExcerptSnapshot? = null) {
        val appCtx = context.applicationContext
        scope.launch {
            val repo = WidgetSnapshotRepository(WidgetDatabaseProvider.get(appCtx))
            repo.saveSavedFeed(feed)
            if (savedExcerpts != null) {
                repo.saveSavedExcerptPool(savedExcerpts)
                runCatching { DailyExcerptGlanceWidget().updateAll(appCtx) }
            }
            runCatching { SavedFeedGlanceWidget().updateAll(appCtx) }
        }
    }

    fun onOfflineLibraryChanged(context: Context, snapshot: OfflineLibrarySnapshot) {
        val appCtx = context.applicationContext
        scope.launch {
            val repo = WidgetSnapshotRepository(WidgetDatabaseProvider.get(appCtx))
            repo.saveOfflineLibrary(snapshot)
            runCatching { OfflineLibraryGlanceWidget().updateAll(appCtx) }
        }
    }

    fun onScheduleChanged(context: Context, snapshot: ScheduleCardSnapshot) {
        val appCtx = context.applicationContext
        scope.launch {
            val repo = WidgetSnapshotRepository(WidgetDatabaseProvider.get(appCtx))
            repo.saveScheduleCard(snapshot)
            runCatching { ScheduleCardGlanceWidget().updateAll(appCtx) }
            WidgetWorkers.scheduleNextWindowBoundary(appCtx)
        }
    }

    fun onCommunityCounterUpdated(context: Context, snapshot: CommunityCounterSnapshot) {
        val appCtx = context.applicationContext
        scope.launch {
            val repo = WidgetSnapshotRepository(WidgetDatabaseProvider.get(appCtx))
            repo.saveCommunityCounter(snapshot)
            runCatching { CommunityCounterGlanceWidget().updateAll(appCtx) }
        }
    }

    fun onDailyExcerptPoolUpdated(context: Context, snapshot: DailyExcerptSnapshot) {
        val appCtx = context.applicationContext
        scope.launch {
            val repo = WidgetSnapshotRepository(WidgetDatabaseProvider.get(appCtx))
            repo.saveDailyExcerpt(snapshot)
            runCatching { DailyExcerptGlanceWidget().updateAll(appCtx) }
        }
    }

    fun onCreatorCatalogUpdated(context: Context, catalog: CreatorCatalogSnapshot) {
        val appCtx = context.applicationContext
        scope.launch {
            val db = WidgetDatabaseProvider.get(appCtx)
            WidgetSnapshotRepository(db).saveCreatorCatalog(catalog)
            CreatorWidgetRepository(db).updateLatestFromCatalog(catalog.creators)
            runCatching { CreatorLatestGlanceWidget().updateAll(appCtx) }
        }
    }

    fun onTasbihActivityDebounced(context: Context) {
        val appCtx = context.applicationContext
        tasbihLedgerDebounceJob?.cancel()
        tasbihLedgerDebounceJob = scope.launch {
            delay(2_000L)
            runCatching { ConsistencyLedgerGlanceWidget().updateAll(appCtx) }
        }
    }

    fun onTimeOrDateChanged(context: Context) {
        val appCtx = context.applicationContext
        scope.launch {
            runCatching { DailyExcerptGlanceWidget().updateAll(appCtx) }
            runCatching { ScheduleCardGlanceWidget().updateAll(appCtx) }
            runCatching { ConsistencyLedgerGlanceWidget().updateAll(appCtx) }
            WidgetWorkers.scheduleNextWindowBoundary(appCtx)
        }
    }
}
