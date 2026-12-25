package com.zainaxes.tafarrus.widgets.engine.nowplaying

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.view.View
import android.widget.RemoteViews
import com.zainaxes.tafarrus.LawaihMediaActionReceiver
import com.zainaxes.tafarrus.LawaihMediaService
import com.zainaxes.tafarrus.LawaihNowPlayingWidgetProvider
import com.zainaxes.tafarrus.R
import com.zainaxes.tafarrus.widgets.core.routing.WidgetIntentFactory
import com.zainaxes.tafarrus.widgets.core.routing.WidgetRoute
import com.zainaxes.tafarrus.widgets.core.theme.WidgetBitmapDownsampler
import com.zainaxes.tafarrus.widgets.engine.glance.NowPlayingWidgetReceiver
import java.util.concurrent.Executors

/**
 * Single authoritative RemoteViews renderer for the Taffarus Now Playing widget.
 * Supports:
 * - Circular center-cropped real track cover art (downsampled <= 220px, cached)
 * - Launcher-safe circular motion ring (native indeterminate ProgressBar) synced to playback state
 * - Side-by-side Previous / Play-Pause / Next buttons with immediate icon toggle
 * - Active, Loading, and Empty/First-Time states
 * - Unique broadcast PendingIntents for headless control & cold-start auto-launch fallback
 */
object NowPlayingWidgetRenderer {
    private const val PREFS_NAME = "lawaih_np"
    private const val MAX_COVER_PX = 220
    private val artworkExecutor = Executors.newSingleThreadExecutor()

    private const val REQ_OPEN_AUDIO = 3100
    private const val REQ_PREV = 3101
    private const val REQ_PLAY_PAUSE = 3102
    private const val REQ_NEXT = 3103

    @JvmStatic
    fun updateAllWidgets(
        context: Context,
        title: String,
        creator: String,
        coverUrl: String,
        isPlaying: Boolean
    ) {
        val appCtx = context.applicationContext
        val prefs = appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit().apply {
            if (title.isNotBlank()) putString("title", title)
            if (creator.isNotBlank()) putString("creator", creator)
            if (coverUrl.isNotBlank()) putString("cover_url", coverUrl)
            putBoolean("is_playing", isPlaying)
            putBoolean("is_loading", false)
            putLong("updated_at", System.currentTimeMillis())
            apply()
        }
        refreshAll(appCtx)
    }

    @JvmStatic
    fun setLoadingState(context: Context, loading: Boolean) {
        val appCtx = context.applicationContext
        appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putBoolean("is_loading", loading)
            .apply()
        refreshAll(appCtx)
    }

    @JvmStatic
    fun refreshAll(context: Context) {
        val appCtx = context.applicationContext
        val mgr = AppWidgetManager.getInstance(appCtx)
        val glanceIds = mgr.getAppWidgetIds(ComponentName(appCtx, NowPlayingWidgetReceiver::class.java))
        val legacyIds = mgr.getAppWidgetIds(ComponentName(appCtx, LawaihNowPlayingWidgetProvider::class.java))
        if (glanceIds.isNotEmpty()) updateIds(appCtx, mgr, glanceIds)
        if (legacyIds.isNotEmpty()) updateIds(appCtx, mgr, legacyIds)
    }

    @JvmStatic
    fun updateIds(context: Context, mgr: AppWidgetManager, ids: IntArray) {
        if (ids.isEmpty()) return
        val appCtx = context.applicationContext
        val prefs = appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val coverUrl = prefs.getString("cover_url", "").orEmpty()
        val cached = if (coverUrl.isNotBlank()) {
            WidgetBitmapDownsampler.getCachedCircular(coverUrl, MAX_COVER_PX)
        } else {
            null
        }

        val immediate = buildViews(appCtx, cached)
        for (id in ids) {
            mgr.updateAppWidget(id, immediate)
        }

        if (coverUrl.isNotBlank() && cached == null) {
            artworkExecutor.execute {
                val fetched = WidgetBitmapDownsampler.loadCircularThumbnail(coverUrl, MAX_COVER_PX)
                if (fetched != null && !fetched.isRecycled) {
                    val latestUrl = appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                        .getString("cover_url", "")
                        .orEmpty()
                    if (coverUrl == latestUrl) {
                        val refreshed = buildViews(appCtx, fetched)
                        for (id in ids) {
                            mgr.updateAppWidget(id, refreshed)
                        }
                    }
                }
            }
        }
    }

    private fun buildViews(context: Context, circularCover: Bitmap?): RemoteViews {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val title = prefs.getString("title", "").orEmpty().trim()
        val creator = prefs.getString("creator", "").orEmpty().trim()
        val trackId = prefs.getString("track_id", "").orEmpty().trim()
        val isPlaying = prefs.getBoolean("is_playing", false)
        val isLoading = prefs.getBoolean("is_loading", false)
        val positionMs = prefs.getLong("position_ms", 0L).coerceAtLeast(0L)
        val durationMs = prefs.getLong("duration_ms", 0L).coerceAtLeast(0L)

        val hasMedia = title.isNotEmpty()
        val views = RemoteViews(context.packageName, R.layout.widget_now_playing)

        // Active / Loading / Empty states
        when {
            isLoading -> {
                views.setTextViewText(R.id.widget_np_title, title.ifEmpty { "Loading audio..." })
                views.setTextViewText(R.id.widget_np_creator, "Starting playback")
            }
            !hasMedia -> {
                views.setTextViewText(R.id.widget_np_title, "No recent audio")
                views.setTextViewText(R.id.widget_np_creator, "Tap to explore Quran & talks")
            }
            else -> {
                views.setTextViewText(R.id.widget_np_title, title)
                val subtitle = when {
                    isPlaying -> creator.ifEmpty { "Playing" }
                    creator.isNotEmpty() -> "Paused · $creator"
                    else -> "Paused · Tap to resume"
                }
                views.setTextViewText(R.id.widget_np_creator, subtitle)
            }
        }

        // Circular track artwork
        if (circularCover != null && !circularCover.isRecycled && hasMedia) {
            views.setImageViewBitmap(R.id.widget_np_cover, circularCover)
        } else {
            views.setImageViewResource(R.id.widget_np_cover, R.drawable.ic_widget_lawaih)
        }

        // Launcher-safe circular motion: animate only while playing or loading
        val animateRing = hasMedia && (isPlaying || isLoading)
        views.setViewVisibility(R.id.widget_np_orbit_active, if (animateRing) View.VISIBLE else View.GONE)
        views.setViewVisibility(R.id.widget_np_orbit_static, if (animateRing) View.GONE else View.VISIBLE)

        // Immediate Play/Pause icon state
        views.setImageViewResource(
            R.id.widget_np_play_pause,
            if (isPlaying) R.drawable.ic_widget_pause else R.drawable.ic_widget_play
        )

        // Playback hairline progress
        val progress = if (durationMs > 0L) {
            ((positionMs.toFloat() / durationMs.toFloat()) * 100f).toInt().coerceIn(0, 100)
        } else {
            0
        }
        views.setProgressBar(R.id.widget_np_progress, 100, progress, false)

        // Root/meta/artwork tap opens the active track directly (or audio home if empty)
        val openRoute = if (trackId.isNotEmpty()) {
            WidgetRoute.AudioPlayer(
                trackId = trackId,
                autoplay = false,
                positionSec = (positionMs / 1000L).toInt()
            )
        } else {
            WidgetRoute.Quran
        }
        val openPi = WidgetIntentFactory.createActivityPendingIntent(
            context = context,
            route = openRoute,
            requestCode = REQ_OPEN_AUDIO
        )
        views.setOnClickPendingIntent(R.id.widget_np_root, openPi)
        views.setOnClickPendingIntent(R.id.widget_np_art_container, openPi)
        views.setOnClickPendingIntent(R.id.widget_np_meta, openPi)

        // Unique broadcast PendingIntents for Prev / Play-Pause / Next
        views.setOnClickPendingIntent(
            R.id.widget_np_prev,
            mediaBroadcastPi(context, LawaihMediaService.ACTION_PREV, "prev", REQ_PREV)
        )
        views.setOnClickPendingIntent(
            R.id.widget_np_play_pause,
            mediaBroadcastPi(context, LawaihMediaService.ACTION_PLAY_PAUSE, "toggle", REQ_PLAY_PAUSE)
        )
        views.setOnClickPendingIntent(
            R.id.widget_np_next,
            mediaBroadcastPi(context, LawaihMediaService.ACTION_NEXT, "next", REQ_NEXT)
        )

        return views
    }

    private fun mediaBroadcastPi(
        context: Context,
        action: String,
        path: String,
        reqCode: Int
    ): PendingIntent {
        val intent = Intent(context, LawaihMediaActionReceiver::class.java).apply {
            this.action = action
            data = Uri.parse("taffarus://media/$path")
            `package` = context.packageName
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                identifier = "taffarus_media_$path"
            }
        }
        return PendingIntent.getBroadcast(
            context,
            reqCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }
}
