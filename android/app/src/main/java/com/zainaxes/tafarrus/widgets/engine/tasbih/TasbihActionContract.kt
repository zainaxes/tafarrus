package com.zainaxes.tafarrus.widgets.engine.tasbih

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import com.zainaxes.tafarrus.widgets.core.routing.WidgetIntentFactory

object TasbihActionContract {
    const val ACTION_INCREMENT = "com.zainaxes.tafarrus.widget.tasbih.INCREMENT"
    const val ACTION_REQUEST_RESET = "com.zainaxes.tafarrus.widget.tasbih.REQUEST_RESET"
    const val ACTION_CANCEL_RESET = "com.zainaxes.tafarrus.widget.tasbih.CANCEL_RESET"
    const val ACTION_CONFIRM_RESET = "com.zainaxes.tafarrus.widget.tasbih.CONFIRM_RESET"
    const val ACTION_UNDO_RESET = "com.zainaxes.tafarrus.widget.tasbih.UNDO_RESET"
    const val ACTION_EXPIRE_UNDO = "com.zainaxes.tafarrus.widget.tasbih.EXPIRE_UNDO"

    const val EXTRA_WIDGET_ID = "extra_tasbih_widget_id"
    const val EXTRA_SLOT_INDEX = "extra_tasbih_slot_index"
    const val SLOT_ALL = -1

    fun actionPendingIntent(
        context: Context,
        receiverClass: Class<*>,
        appWidgetId: Int,
        slotIndex: Int,
        action: String,
        salt: Int
    ): PendingIntent {
        val intent = Intent(context, receiverClass).apply {
            this.action = action
            putExtra(EXTRA_WIDGET_ID, appWidgetId)
            putExtra(EXTRA_SLOT_INDEX, slotIndex)
            `package` = context.packageName
        }
        val reqCode = ((appWidgetId * 31 + slotIndex + 7) * 17) + salt
        return WidgetIntentFactory.createBroadcastPendingIntent(context, reqCode, intent)
    }

    fun configPendingIntent(
        context: Context,
        configActivityClass: Class<*>,
        appWidgetId: Int,
        salt: Int
    ): PendingIntent {
        val intent = Intent(context, configActivityClass).apply {
            action = "android.appwidget.action.APPWIDGET_CONFIGURE"
            putExtra(android.appwidget.AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId)
            `package` = context.packageName
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        return PendingIntent.getActivity(
            context,
            (appWidgetId * 37) + salt,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }
}
