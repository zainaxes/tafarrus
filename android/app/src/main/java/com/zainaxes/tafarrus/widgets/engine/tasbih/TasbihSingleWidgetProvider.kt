package com.zainaxes.tafarrus.widgets.engine.tasbih

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.os.Bundle
import com.zainaxes.tafarrus.widgets.data.repository.TasbihRepository
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * Classic AppWidgetProvider fast path for single Interactive Tasbih (2x1, 2x2, 4x2).
 * Uses goAsync() + bounded IO scope to satisfy 4 to 5 taps per second without Glance queue latency.
 */
class TasbihSingleWidgetProvider : AppWidgetProvider() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        if (action.startsWith("com.zainaxes.tafarrus.widget.tasbih.")) {
            val widgetId = intent.getIntExtra(
                TasbihActionContract.EXTRA_WIDGET_ID,
                AppWidgetManager.INVALID_APPWIDGET_ID
            )
            if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) return
            val pendingResult = goAsync()
            val appCtx = context.applicationContext
            scope.launch {
                try {
                    TasbihWidgetController.handleAction(
                        context = appCtx,
                        appWidgetId = widgetId,
                        widgetKind = TasbihRepository.KIND_SINGLE,
                        slotIndex = 0,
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
                    TasbihWidgetController.refreshWidget(appCtx, id, TasbihRepository.KIND_SINGLE)
                }
            } finally {
                pendingResult.finish()
            }
        }
    }

    override fun onAppWidgetOptionsChanged(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetId: Int,
        newOptions: Bundle
    ) {
        val pendingResult = goAsync()
        val appCtx = context.applicationContext
        scope.launch {
            try {
                TasbihWidgetController.refreshWidget(appCtx, appWidgetId, TasbihRepository.KIND_SINGLE, newOptions)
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
                    TasbihWidgetController.refreshWidget(appCtx, id, TasbihRepository.KIND_SINGLE)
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
