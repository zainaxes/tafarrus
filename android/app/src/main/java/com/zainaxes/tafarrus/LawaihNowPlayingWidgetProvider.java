package com.zainaxes.tafarrus;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import com.zainaxes.tafarrus.widgets.engine.nowplaying.NowPlayingWidgetRenderer;
import com.zainaxes.tafarrus.widgets.sync.WidgetUpdateDispatcher;

/**
 * Legacy AppWidgetProvider retained for backwards compatibility.
 * Delegates all rendering to NowPlayingWidgetRenderer (single source of truth).
 */
public class LawaihNowPlayingWidgetProvider extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        if (appWidgetIds == null || appWidgetIds.length == 0) return;
        NowPlayingWidgetRenderer.updateIds(context.getApplicationContext(), appWidgetManager, appWidgetIds);
    }

    public static void updateAllWidgets(
        Context context,
        String title,
        String creator,
        String coverUrl,
        boolean isPlaying
    ) {
        if (context == null) return;
        NowPlayingWidgetRenderer.updateAllWidgets(
            context,
            title != null ? title : "",
            creator != null ? creator : "",
            coverUrl != null ? coverUrl : "",
            isPlaying
        );
        WidgetUpdateDispatcher.onPlaybackChanged(
            context,
            title != null ? title : "",
            creator != null ? creator : "",
            coverUrl != null ? coverUrl : "",
            isPlaying,
            null,
            "",
            0L,
            0L
        );
    }

    public static void refreshAllWidgets(Context context) {
        if (context == null) return;
        Context appCtx = context.getApplicationContext();
        NowPlayingWidgetRenderer.refreshAll(appCtx);
        WidgetUpdateDispatcher.refreshNowPlaying(appCtx);
    }
}
