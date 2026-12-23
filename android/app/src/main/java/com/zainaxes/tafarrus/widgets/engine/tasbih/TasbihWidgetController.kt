package com.zainaxes.tafarrus.widgets.engine.tasbih

import android.appwidget.AppWidgetManager
import android.content.Context
import android.os.Bundle
import com.zainaxes.tafarrus.widgets.core.haptics.WidgetHapticEngine
import com.zainaxes.tafarrus.widgets.data.db.WidgetDatabaseProvider
import com.zainaxes.tafarrus.widgets.data.prefs.WidgetPreferencesStore
import com.zainaxes.tafarrus.widgets.data.repository.TasbihRepository
import com.zainaxes.tafarrus.widgets.domain.TasbihAction
import com.zainaxes.tafarrus.widgets.domain.TasbihStateReducer
import com.zainaxes.tafarrus.widgets.sync.WidgetUpdateDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeout

object TasbihWidgetController {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    fun repository(context: Context): TasbihRepository {
        return TasbihRepository(WidgetDatabaseProvider.get(context))
    }

    suspend fun handleAction(
        context: Context,
        appWidgetId: Int,
        widgetKind: String,
        slotIndex: Int?,
        actionString: String
    ) {
        if (appWidgetId == AppWidgetManager.INVALID_APPWIDGET_ID) return
        val action = when (actionString) {
            TasbihActionContract.ACTION_INCREMENT -> TasbihAction.Increment
            TasbihActionContract.ACTION_REQUEST_RESET -> TasbihAction.RequestReset
            TasbihActionContract.ACTION_CANCEL_RESET -> TasbihAction.CancelReset
            TasbihActionContract.ACTION_CONFIRM_RESET -> TasbihAction.ConfirmReset
            TasbihActionContract.ACTION_UNDO_RESET -> TasbihAction.UndoReset
            TasbihActionContract.ACTION_EXPIRE_UNDO -> TasbihAction.NormalizeExpiry
            else -> return
        }

        val appContext = context.applicationContext
        val outcome = withTimeout(7_500L) {
            repository(appContext).applyAction(appWidgetId, widgetKind, slotIndex, action)
        }

        val mgr = AppWidgetManager.getInstance(appContext)
        val options = runCatching { mgr.getAppWidgetOptions(appWidgetId) }.getOrNull()
        renderImmediate(appContext, mgr, appWidgetId, widgetKind, outcome.slots, options)

        if (outcome.hapticsEnabled) {
            WidgetHapticEngine(appContext).trigger(outcome.hapticEvent, true)
        }

        if (action == TasbihAction.Increment) {
            WidgetUpdateDispatcher.onTasbihActivityDebounced(appContext)
        }

        if (outcome.shouldScheduleUndoExpiry) {
            scheduleUndoCollapse(appContext, appWidgetId, widgetKind)
        }
    }

    suspend fun refreshWidget(
        context: Context,
        appWidgetId: Int,
        widgetKind: String,
        optionsOverride: Bundle? = null
    ) {
        if (appWidgetId == AppWidgetManager.INVALID_APPWIDGET_ID) return
        val appContext = context.applicationContext
        val slots = repository(appContext).getOrCreateSlots(appWidgetId, widgetKind)
        val mgr = AppWidgetManager.getInstance(appContext)
        val options = optionsOverride ?: runCatching { mgr.getAppWidgetOptions(appWidgetId) }.getOrNull()
        renderImmediate(appContext, mgr, appWidgetId, widgetKind, slots, options)
    }

    suspend fun deleteWidgets(context: Context, appWidgetIds: IntArray) {
        if (appWidgetIds.isEmpty()) return
        val appContext = context.applicationContext
        repository(appContext).deleteBindings(appWidgetIds)
        WidgetPreferencesStore(appContext).clearWidgetKeys(appWidgetIds)
    }

    suspend fun remapWidgets(context: Context, oldIds: IntArray, newIds: IntArray) {
        val appContext = context.applicationContext
        repository(appContext).remapWidgetIds(oldIds, newIds)
        WidgetPreferencesStore(appContext).remapWidgetIds(oldIds, newIds)
    }

    private fun scheduleUndoCollapse(context: Context, appWidgetId: Int, widgetKind: String) {
        scope.launch {
            delay(TasbihStateReducer.UNDO_WINDOW_MS + 150L)
            runCatching {
                handleAction(
                    context = context,
                    appWidgetId = appWidgetId,
                    widgetKind = widgetKind,
                    slotIndex = TasbihActionContract.SLOT_ALL.takeIf { widgetKind == TasbihRepository.KIND_TRIO } ?: 0,
                    actionString = TasbihActionContract.ACTION_EXPIRE_UNDO
                )
            }
        }
    }

    private fun renderImmediate(
        context: Context,
        mgr: AppWidgetManager,
        appWidgetId: Int,
        widgetKind: String,
        slots: List<com.zainaxes.tafarrus.widgets.data.repository.TasbihHydratedSlot>,
        options: Bundle?
    ) {
        val remoteViews = if (widgetKind == TasbihRepository.KIND_TRIO) {
            TasbihRemoteViewsFactory.buildTrio(context, appWidgetId, slots)
        } else {
            val slot = slots.firstOrNull() ?: return
            TasbihRemoteViewsFactory.buildSingle(context, appWidgetId, slot, options)
        }
        mgr.updateAppWidget(appWidgetId, remoteViews)
    }
}
