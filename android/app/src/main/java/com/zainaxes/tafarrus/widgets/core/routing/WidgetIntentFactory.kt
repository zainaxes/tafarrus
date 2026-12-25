package com.zainaxes.tafarrus.widgets.core.routing

import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import com.zainaxes.tafarrus.MainActivity

object WidgetIntentFactory {
    const val EXTRA_WIDGET_ROUTE_TYPE = "taffarus_widget_route_type"
    const val EXTRA_WIDGET_ARG_1 = "taffarus_widget_arg_1"
    const val EXTRA_WIDGET_ARG_2 = "taffarus_widget_arg_2"
    const val EXTRA_WIDGET_OFFSET = "taffarus_widget_offset"
    const val EXTRA_WIDGET_AUTOPLAY = "taffarus_widget_autoplay"
    const val EXTRA_WIDGET_VOICE = "taffarus_widget_voice"
    const val EXTRA_LEGACY_ROUTE = "lawaih_route"

    fun createMainActivityIntent(context: Context, route: WidgetRoute): Intent {
        val deepLinkUri = route.toDeepLinkUri()
        val intent = Intent(Intent.ACTION_VIEW, deepLinkUri, context, MainActivity::class.java).apply {
            component = ComponentName(context.packageName, MainActivity::class.java.name)
            `package` = context.packageName
            data = deepLinkUri
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                identifier = "taffarus_widget_${route.requestCode()}_${deepLinkUri.hashCode()}"
            }
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                Intent.FLAG_ACTIVITY_CLEAR_TOP or
                Intent.FLAG_ACTIVITY_SINGLE_TOP
            putExtra(EXTRA_LEGACY_ROUTE, route.toAppPath())
        }
        encodeRouteExtras(intent, route)
        return intent
    }

    fun createActivityPendingIntent(
        context: Context,
        route: WidgetRoute,
        requestCode: Int = route.requestCode()
    ): PendingIntent {
        return PendingIntent.getActivity(
            context,
            requestCode,
            createMainActivityIntent(context, route),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    /**
     * Backwards-compatible overload preserving existing callers with explicit requestCode.
     */
    fun createActivityPendingIntent(
        context: Context,
        requestCode: Int,
        route: WidgetRoute
    ): PendingIntent = createActivityPendingIntent(context = context, route = route, requestCode = requestCode)

    /**
     * Explicit broadcast PendingIntent for widget actions (API 31+ safe).
     */
    fun createBroadcastPendingIntent(
        context: Context,
        requestCode: Int,
        intent: Intent
    ): PendingIntent {
        val explicit = Intent(intent).apply {
            if (component == null) {
                `package` = context.packageName
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && identifier == null) {
                identifier = "taffarus_bcast_${requestCode}_${action.orEmpty()}"
            }
        }
        return PendingIntent.getBroadcast(
            context,
            requestCode,
            explicit,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    /**
     * Mutable template strictly for collection RemoteViews fillInIntent merging.
     */
    fun createCollectionTemplatePendingIntent(
        context: Context,
        requestCode: Int
    ): PendingIntent {
        val base = Intent(context, MainActivity::class.java).apply {
            action = Intent.ACTION_VIEW
            component = ComponentName(context.packageName, MainActivity::class.java.name)
            `package` = context.packageName
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                Intent.FLAG_ACTIVITY_CLEAR_TOP or
                Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        return PendingIntent.getActivity(
            context,
            requestCode,
            base,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE
        )
    }

    private fun encodeRouteExtras(intent: Intent, route: WidgetRoute) {
        when (route) {
            WidgetRoute.Home -> intent.putExtra(EXTRA_WIDGET_ROUTE_TYPE, "home")
            WidgetRoute.Quran -> intent.putExtra(EXTRA_WIDGET_ROUTE_TYPE, "quran")
            WidgetRoute.Hadith -> intent.putExtra(EXTRA_WIDGET_ROUTE_TYPE, "hadith")
            is WidgetRoute.Search -> {
                intent.putExtra(EXTRA_WIDGET_ROUTE_TYPE, "search")
                intent.putExtra(EXTRA_WIDGET_ARG_1, route.query.orEmpty())
                intent.putExtra(EXTRA_WIDGET_OFFSET, if (route.focus) 1 else 0)
                intent.putExtra(EXTRA_WIDGET_VOICE, route.voice)
            }
            is WidgetRoute.AudioPlayer -> {
                intent.putExtra(EXTRA_WIDGET_ROUTE_TYPE, "audio_player")
                intent.putExtra(EXTRA_WIDGET_ARG_1, route.trackId.orEmpty())
                intent.putExtra(EXTRA_WIDGET_AUTOPLAY, route.autoplay)
                intent.putExtra(EXTRA_WIDGET_OFFSET, route.positionSec.coerceAtLeast(0))
            }
            is WidgetRoute.ClipsFeed -> {
                intent.putExtra(EXTRA_WIDGET_ROUTE_TYPE, "clips_feed")
                intent.putExtra(EXTRA_WIDGET_ARG_1, route.clipId.orEmpty())
            }
            WidgetRoute.ReadingCenter -> intent.putExtra(EXTRA_WIDGET_ROUTE_TYPE, "reading_center")
            is WidgetRoute.Reader -> {
                intent.putExtra(EXTRA_WIDGET_ROUTE_TYPE, "reader")
                intent.putExtra(EXTRA_WIDGET_ARG_1, route.bookId)
                intent.putExtra(EXTRA_WIDGET_ARG_2, route.moduleId.orEmpty())
                intent.putExtra(EXTRA_WIDGET_OFFSET, route.offset.coerceAtLeast(0))
            }
            is WidgetRoute.SavedItem -> {
                intent.putExtra(EXTRA_WIDGET_ROUTE_TYPE, "saved_item")
                intent.putExtra(EXTRA_WIDGET_ARG_1, route.id)
                intent.putExtra(EXTRA_WIDGET_ARG_2, route.type)
            }
            WidgetRoute.SavedLibrary -> intent.putExtra(EXTRA_WIDGET_ROUTE_TYPE, "saved_library")
            WidgetRoute.Scanner -> intent.putExtra(EXTRA_WIDGET_ROUTE_TYPE, "scanner")
            WidgetRoute.Schedule -> intent.putExtra(EXTRA_WIDGET_ROUTE_TYPE, "schedule")
            WidgetRoute.Community -> intent.putExtra(EXTRA_WIDGET_ROUTE_TYPE, "community")
            WidgetRoute.OfflineLibrary -> intent.putExtra(EXTRA_WIDGET_ROUTE_TYPE, "offline_library")
            WidgetRoute.ConsistencySummary -> intent.putExtra(EXTRA_WIDGET_ROUTE_TYPE, "consistency_summary")
            is WidgetRoute.CreatorRelease -> {
                intent.putExtra(EXTRA_WIDGET_ROUTE_TYPE, "creator_release")
                intent.putExtra(EXTRA_WIDGET_ARG_1, route.creatorId)
                intent.putExtra(EXTRA_WIDGET_ARG_2, route.itemId.orEmpty())
            }
            WidgetRoute.TasbihTool -> intent.putExtra(EXTRA_WIDGET_ROUTE_TYPE, "tasbih_tool")
        }
    }
}
