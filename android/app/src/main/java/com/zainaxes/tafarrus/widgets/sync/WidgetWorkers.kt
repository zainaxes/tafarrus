package com.zainaxes.tafarrus.widgets.sync

import android.content.Context
import androidx.glance.appwidget.updateAll
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.zainaxes.tafarrus.widgets.data.db.WidgetDatabaseProvider
import com.zainaxes.tafarrus.widgets.data.model.CommunityCounterSnapshot
import com.zainaxes.tafarrus.widgets.data.repository.CreatorWidgetRepository
import com.zainaxes.tafarrus.widgets.data.repository.WidgetSnapshotRepository
import com.zainaxes.tafarrus.widgets.domain.ScheduleWindowResolver
import com.zainaxes.tafarrus.widgets.engine.glance.CommunityCounterGlanceWidget
import com.zainaxes.tafarrus.widgets.engine.glance.ConsistencyLedgerGlanceWidget
import com.zainaxes.tafarrus.widgets.engine.glance.CreatorLatestGlanceWidget
import com.zainaxes.tafarrus.widgets.engine.glance.DailyExcerptGlanceWidget
import com.zainaxes.tafarrus.widgets.engine.glance.ScheduleCardGlanceWidget
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import java.net.HttpURLConnection
import java.net.URL
import java.time.Duration
import java.time.LocalDate
import java.time.ZonedDateTime
import java.util.concurrent.TimeUnit

object WidgetWorkers {
    private const val WORK_DAILY_EXCERPT = "taffarus_widget_daily_excerpt"
    private const val WORK_SCHEDULE_BOUNDARY = "taffarus_widget_schedule_boundary"
    private const val WORK_COMMUNITY_COUNTER = "taffarus_widget_community_counter"
    private const val WORK_CREATOR_DROP = "taffarus_widget_creator_drop"

    fun ensureDailyExcerptWorkerScheduled(context: Context) {
        val now = ZonedDateTime.now()
        val nextMidnight = now.toLocalDate().plusDays(1).atStartOfDay(now.zone).plusMinutes(1)
        val initialDelayMs = Duration.between(now, nextMidnight).toMillis().coerceAtLeast(60_000L)

        val request = PeriodicWorkRequestBuilder<DailyExcerptWorker>(24, TimeUnit.HOURS)
            .setInitialDelay(initialDelayMs, TimeUnit.MILLISECONDS)
            .setConstraints(
                Constraints.Builder()
                    .setRequiresBatteryNotLow(true)
                    .build()
            )
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 15, TimeUnit.MINUTES)
            .build()

        WorkManager.getInstance(context.applicationContext).enqueueUniquePeriodicWork(
            WORK_DAILY_EXCERPT,
            ExistingPeriodicWorkPolicy.KEEP,
            request
        )
    }

    fun cancelDailyExcerptWorker(context: Context) {
        WorkManager.getInstance(context.applicationContext).cancelUniqueWork(WORK_DAILY_EXCERPT)
    }

    fun scheduleNextWindowBoundary(context: Context) {
        val now = System.currentTimeMillis()
        val request = OneTimeWorkRequestBuilder<ScheduleWindowWorker>()
            .setInitialDelay(15, TimeUnit.MINUTES)
            .setConstraints(
                Constraints.Builder()
                    .setRequiresBatteryNotLow(true)
                    .build()
            )
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 10, TimeUnit.MINUTES)
            .addTag("scheduled_at_$now")
            .build()

        WorkManager.getInstance(context.applicationContext).enqueueUniqueWork(
            WORK_SCHEDULE_BOUNDARY,
            ExistingWorkPolicy.REPLACE,
            request
        )
    }

    fun enqueueWindowBoundaryAt(context: Context, boundaryEpochMs: Long) {
        val delayMs = (boundaryEpochMs - System.currentTimeMillis()).coerceAtLeast(60_000L)
        val request = OneTimeWorkRequestBuilder<ScheduleWindowWorker>()
            .setInitialDelay(delayMs, TimeUnit.MILLISECONDS)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 10, TimeUnit.MINUTES)
            .build()

        WorkManager.getInstance(context.applicationContext).enqueueUniqueWork(
            WORK_SCHEDULE_BOUNDARY,
            ExistingWorkPolicy.REPLACE,
            request
        )
    }

    fun cancelScheduleWindowWorker(context: Context) {
        WorkManager.getInstance(context.applicationContext).cancelUniqueWork(WORK_SCHEDULE_BOUNDARY)
    }

    fun ensureCommunityWorkerScheduled(context: Context) {
        val request = PeriodicWorkRequestBuilder<CommunityCounterWorker>(20, TimeUnit.MINUTES)
            .setConstraints(
                Constraints.Builder()
                    .setRequiredNetworkType(NetworkType.CONNECTED)
                    .setRequiresBatteryNotLow(true)
                    .build()
            )
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 15, TimeUnit.MINUTES)
            .build()

        WorkManager.getInstance(context.applicationContext).enqueueUniquePeriodicWork(
            WORK_COMMUNITY_COUNTER,
            ExistingPeriodicWorkPolicy.KEEP,
            request
        )
    }

    fun cancelCommunityWorker(context: Context) {
        WorkManager.getInstance(context.applicationContext).cancelUniqueWork(WORK_COMMUNITY_COUNTER)
    }

    fun ensureCreatorWorkerScheduled(context: Context) {
        val request = PeriodicWorkRequestBuilder<CreatorDropWorker>(60, TimeUnit.MINUTES)
            .setConstraints(
                Constraints.Builder()
                    .setRequiredNetworkType(NetworkType.CONNECTED)
                    .setRequiresBatteryNotLow(true)
                    .build()
            )
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.MINUTES)
            .build()

        WorkManager.getInstance(context.applicationContext).enqueueUniquePeriodicWork(
            WORK_CREATOR_DROP,
            ExistingPeriodicWorkPolicy.KEEP,
            request
        )
    }

    fun cancelCreatorWorker(context: Context) {
        WorkManager.getInstance(context.applicationContext).cancelUniqueWork(WORK_CREATOR_DROP)
    }
}

class DailyExcerptWorker(
    appContext: Context,
    workerParams: WorkerParameters
) : CoroutineWorker(appContext, workerParams) {
    override suspend fun doWork(): Result {
        return runCatching {
            val repo = WidgetSnapshotRepository(WidgetDatabaseProvider.get(applicationContext))
            val current = repo.getDailyExcerpt()
            val todayIso = LocalDate.now().toString()
            if (current.items.isNotEmpty() && current.activeDateIso != todayIso) {
                val nextIndex = (current.activeIndex + 1) % current.items.size
                repo.saveDailyExcerpt(
                    current.copy(activeIndex = nextIndex, activeDateIso = todayIso)
                )
            }
            DailyExcerptGlanceWidget().updateAll(applicationContext)
            ConsistencyLedgerGlanceWidget().updateAll(applicationContext)
            Result.success()
        }.getOrElse { Result.retry() }
    }
}

class ScheduleWindowWorker(
    appContext: Context,
    workerParams: WorkerParameters
) : CoroutineWorker(appContext, workerParams) {
    override suspend fun doWork(): Result {
        return runCatching {
            val repo = WidgetSnapshotRepository(WidgetDatabaseProvider.get(applicationContext))
            val snapshot = repo.getScheduleCard()
            val resolved = ScheduleWindowResolver().resolve(snapshot.blocks)
            ScheduleCardGlanceWidget().updateAll(applicationContext)
            resolved.nextBoundaryEpochMs?.let { boundary ->
                WidgetWorkers.enqueueWindowBoundaryAt(applicationContext, boundary)
            }
            Result.success()
        }.getOrElse { Result.retry() }
    }
}

class CommunityCounterWorker(
    appContext: Context,
    workerParams: WorkerParameters
) : CoroutineWorker(appContext, workerParams) {
    override suspend fun doWork(): Result {
        val repo = WidgetSnapshotRepository(WidgetDatabaseProvider.get(applicationContext))
        val remoteCount = fetchCommunityCount()
        if (remoteCount != null && remoteCount >= 0L) {
            repo.saveCommunityCounter(
                CommunityCounterSnapshot(
                    count = remoteCount,
                    label = "Active now",
                    updatedAtEpochMs = System.currentTimeMillis()
                )
            )
            runCatching { CommunityCounterGlanceWidget().updateAll(applicationContext) }
            return Result.success()
        }
        runCatching { CommunityCounterGlanceWidget().updateAll(applicationContext) }
        return Result.success()
    }

    private fun fetchCommunityCount(): Long? {
        var conn: HttpURLConnection? = null
        return runCatching {
            val url = URL("https://taffarus.com/api/community/stats")
            conn = (url.openConnection() as HttpURLConnection).apply {
                connectTimeout = 6_000
                readTimeout = 6_000
                setRequestProperty("User-Agent", "TaffarusWidget/1.0")
            }
            if (conn!!.responseCode != HttpURLConnection.HTTP_OK) return@runCatching null
            val body = conn!!.inputStream.bufferedReader().use { it.readText() }
            val obj = Json.parseToJsonElement(body).jsonObject
            obj["activeCount"]?.jsonPrimitive?.longOrNull
                ?: obj["count"]?.jsonPrimitive?.longOrNull
        }.getOrNull().also { conn?.disconnect() }
    }
}

class CreatorDropWorker(
    appContext: Context,
    workerParams: WorkerParameters
) : CoroutineWorker(appContext, workerParams) {
    override suspend fun doWork(): Result {
        return runCatching {
            val db = WidgetDatabaseProvider.get(applicationContext)
            val catalog = WidgetSnapshotRepository(db).getCreatorCatalog()
            if (catalog.creators.isNotEmpty()) {
                CreatorWidgetRepository(db).updateLatestFromCatalog(catalog.creators)
            }
            CreatorLatestGlanceWidget().updateAll(applicationContext)
            Result.success()
        }.getOrElse { Result.retry() }
    }
}
