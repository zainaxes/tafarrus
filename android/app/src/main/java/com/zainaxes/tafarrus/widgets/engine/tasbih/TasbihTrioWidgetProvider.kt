package com.zainaxes.tafarrus.widgets.engine.tasbih

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import com.zainaxes.tafarrus.widgets.data.repository.TasbihRepository
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * Classic AppWidgetProvider fast path for 4x2 Tasbih Trio (three independent slots).
 */
class TasbihTrioWidgetProvider : AppWidgetProvider() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        if (action.startsWith("com.zainaxes.tafarrus.widget.tasbih.")) {
            val widgetId = intent.getIntExtra(
                TasbihActionContract.EXTRA_WIDGET_ID,
                AppWidgetManager.INVALID_APPWIDGET_ID
            )
            if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) return
            val slotExtra = intent.getIntExtra(
                TasbihActionContract.EXTRA_SLOT_INDEX,
                TasbihActionContract.SLOT_ALL
            )
            val slotIndex = slotExtra.takeIf { it in 0..2 }
            val pendingResult = goAsync()
            val appCtx = context.applicationContext
            scope.launch {
                try {
                    TasbihWidgetController.handleAction(
                        context = appCtx,
                        appWidgetId = widgetId,
                        widgetKind = TasbihRepository.KIND_TRIO,
                        slotIndex = slotIndex,
                        actionString = action
                    )
                } finally {
                    pendingResult.finish()
                }
            }
            return
        }
        super.onReceive(context, intent)
    }

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        if (appWidgetIds.isEmpty()) return
        val pendingResult = goAsync()
        val appCtx = context.applicationContext
        scope.launch {
            try {
                for (id in appWidgetIds) {
                    TasbihWidgetController.refreshWidget(appCtx, id, TasbihRepository.KIND_TRIO)
                }
            } finally {
                pendingResult.finish()
            }
        }
    }

    override fun onDeleted(context: Context, appWidgetIds: IntArray) {
        if (appWidgetIds.isEmpty()) return
        val pendingResult = goAsync()
        val appCtx = context.applicationContext
        scope.launch {
            try {
                TasbihWidgetController.deleteWidgets(appCtx, appWidgetIds)
            } finally {
                pendingResult.finish()
            }
        }
    }

    override fun onRestored(context: Context, oldWidgetIds: IntArray, newWidgetIds: IntArray) {
        val pendingResult = goAsync()
        val appCtx = context.applicationContext
        scope.launch {
            try {
                TasbihWidgetController.remapWidgets(appCtx, oldWidgetIds, newWidgetIds)
                for (id in newWidgetIds) {
                    TasbihWidgetController.refreshWidget(appCtx, id, TasbihRepository.KIND_TRIO)
                }
            } finally {
                pendingResult.finish()
            }
        }
    }

    companion object {
        private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    }
}
