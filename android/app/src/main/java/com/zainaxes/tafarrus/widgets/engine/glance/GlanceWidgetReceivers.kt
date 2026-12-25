package com.zainaxes.tafarrus.widgets.engine.glance

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import com.zainaxes.tafarrus.widgets.data.db.WidgetDatabaseProvider
import com.zainaxes.tafarrus.widgets.data.prefs.WidgetPreferencesStore
import com.zainaxes.tafarrus.widgets.data.repository.CreatorWidgetRepository
import com.zainaxes.tafarrus.widgets.engine.nowplaying.NowPlayingWidgetRenderer
import com.zainaxes.tafarrus.widgets.sync.WidgetWorkers
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * Native RemoteViews receiver for Now Playing widget so the circular rotating orbit ring
 * animates smoothly via launcher-safe ProgressBar primitives with zero polling loops.
 */
class NowPlayingWidgetReceiver : AppWidgetProvider() {
    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        NowPlayingWidgetRenderer.updateIds(context, appWidgetManager, appWidgetIds)
    }
}

class ContinueReadingWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = ContinueReadingGlanceWidget()
}

class DailyExcerptWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = DailyExcerptGlanceWidget()

    override fun onEnabled(context: Context) {
        super.onEnabled(context)
        WidgetWorkers.ensureDailyExcerptWorkerScheduled(context)
    }

    override fun onDeleted(context: Context, appWidgetIds: IntArray) {
        super.onDeleted(context, appWidgetIds)
        val appCtx = context.applicationContext
        receiverScope.launch {
            WidgetPreferencesStore(appCtx).clearWidgetKeys(appWidgetIds)
        }
    }

    override fun onDisabled(context: Context) {
        super.onDisabled(context)
        WidgetWorkers.cancelDailyExcerptWorker(context)
    }
}

class QuickLaunchWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = QuickLaunchGlanceWidget()
}

class ScheduleCardWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = ScheduleCardGlanceWidget()

    override fun onEnabled(context: Context) {
        super.onEnabled(context)
        WidgetWorkers.scheduleNextWindowBoundary(context)
    }

    override fun onDisabled(context: Context) {
        super.onDisabled(context)
        WidgetWorkers.cancelScheduleWindowWorker(context)
    }
}

class SavedFeedWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = SavedFeedGlanceWidget()
}

class CommunityCounterWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = CommunityCounterGlanceWidget()

    override fun onEnabled(context: Context) {
        super.onEnabled(context)
        WidgetWorkers.ensureCommunityWorkerScheduled(context)
    }

    override fun onDisabled(context: Context) {
        super.onDisabled(context)
        WidgetWorkers.cancelCommunityWorker(context)
    }
}

class OfflineLibraryWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = OfflineLibraryGlanceWidget()
}

class ConsistencyLedgerWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = ConsistencyLedgerGlanceWidget()
}

class CreatorLatestWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = CreatorLatestGlanceWidget()

    override fun onEnabled(context: Context) {
        super.onEnabled(context)
        WidgetWorkers.ensureCreatorWorkerScheduled(context)
    }

    override fun onDeleted(context: Context, appWidgetIds: IntArray) {
        super.onDeleted(context, appWidgetIds)
        val appCtx = context.applicationContext
        receiverScope.launch {
            CreatorWidgetRepository(WidgetDatabaseProvider.get(appCtx)).deleteBindings(appWidgetIds)
            WidgetPreferencesStore(appCtx).clearWidgetKeys(appWidgetIds)
        }
    }

    override fun onDisabled(context: Context) {
        super.onDisabled(context)
        WidgetWorkers.cancelCreatorWorker(context)
    }
}

private val receiverScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
