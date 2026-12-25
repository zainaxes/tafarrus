package com.zainaxes.tafarrus.widgets.engine.search

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.widget.RemoteViews
import com.zainaxes.tafarrus.R
import com.zainaxes.tafarrus.widgets.core.routing.WidgetIntentFactory
import com.zainaxes.tafarrus.widgets.core.routing.WidgetRoute

/**
 * Dedicated monochrome Search Bar home screen widget with:
 * - Taffarus brand/search icon + interactive search bar opening focused Search (/search?focus=1)
 * - Dedicated 48dp Voice Search mic button launching VoiceSearchTrampolineActivity
 */
class SearchBarWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        if (appWidgetIds.isEmpty()) return
        val views = buildViews(context)
        for (id in appWidgetIds) {
            appWidgetManager.updateAppWidget(id, views)
        }
    }

    companion object {
        private const val REQ_CODE_SEARCH = 4101
        private const val REQ_CODE_VOICE = 4102

        fun refreshAll(context: Context) {
            val mgr = AppWidgetManager.getInstance(context)
            val ids = mgr.getAppWidgetIds(ComponentName(context, SearchBarWidgetProvider::class.java))
            if (ids == null || ids.isEmpty()) return
            val views = buildViews(context)
            for (id in ids) {
                mgr.updateAppWidget(id, views)
            }
        }

        private fun buildViews(context: Context): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.widget_search_bar)

            val searchPi = WidgetIntentFactory.createActivityPendingIntent(
                context = context,
                route = WidgetRoute.Search(focus = true),
                requestCode = REQ_CODE_SEARCH
            )
            views.setOnClickPendingIntent(R.id.widget_sb_search_area, searchPi)
            views.setOnClickPendingIntent(R.id.widget_sb_hint, searchPi)

            val voiceUri = Uri.parse("taffarus://feature/search?voice=1")
            val voiceIntent = Intent(context, VoiceSearchTrampolineActivity::class.java).apply {
                action = VoiceSearchTrampolineActivity.ACTION_TRIGGER_VOICE
                data = voiceUri
                `package` = context.packageName
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    identifier = "taffarus_widget_voice_search"
                }
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_CLEAR_TOP or
                    Intent.FLAG_ACTIVITY_NO_ANIMATION
            }
            val voicePi = PendingIntent.getActivity(
                context,
                REQ_CODE_VOICE,
                voiceIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            views.setOnClickPendingIntent(R.id.widget_sb_mic_btn, voicePi)

            return views
        }
    }
}
