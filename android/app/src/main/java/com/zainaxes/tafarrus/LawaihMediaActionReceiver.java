package com.zainaxes.tafarrus;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioManager;
import android.os.Build;
import android.os.SystemClock;
import android.view.KeyEvent;
import androidx.core.content.ContextCompat;
import com.zainaxes.tafarrus.widgets.core.routing.WidgetIntentFactory;
import com.zainaxes.tafarrus.widgets.core.routing.WidgetRoute;
import com.zainaxes.tafarrus.widgets.engine.nowplaying.NowPlayingWidgetRenderer;

/**
 * Handles widget & notification media playback actions cleanly:
 * - Active/backgrounded app: controls playback headlessly via LawaihMediaBridgePlugin /
 *   LawaihMediaService WITHOUT forcing the app UI to open.
 * - Killed/dead app: attempts foreground media service resume first, and if blocked by
 *   Android 12+ ForegroundServiceStartNotAllowedException or uninitialized WebView engine,
 *   auto-launches MainActivity directly into the persisted saved track with autoplay=1.
 */
public class LawaihMediaActionReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        String action = intent.getAction();
        if (action == null) return;

        SharedPreferences prefs = context.getSharedPreferences("lawaih_np", Context.MODE_PRIVATE);
        String command;
        int mediaKeyCode;
        boolean wantPlay = false;

        if (LawaihMediaService.ACTION_PLAY_PAUSE.equals(action)) {
            boolean wasPlaying = prefs.getBoolean("is_playing", false);
            wantPlay = !wasPlaying;
            prefs.edit().putBoolean("is_playing", wantPlay).apply();
            command = "toggle";
            mediaKeyCode = KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE;
            NowPlayingWidgetRenderer.refreshAll(context);
        } else if (LawaihMediaService.ACTION_NEXT.equals(action)) {
            command = "next";
            mediaKeyCode = KeyEvent.KEYCODE_MEDIA_NEXT;
            wantPlay = true;
        } else if (LawaihMediaService.ACTION_PREV.equals(action)) {
            command = "previous";
            mediaKeyCode = KeyEvent.KEYCODE_MEDIA_PREVIOUS;
            wantPlay = true;
        } else {
            return;
        }

        // 1. Primary headless path: active Capacitor JS audio bridge (no UI launch)
        boolean deliveredToBridge = LawaihNativePlugins.LawaihMediaBridgePlugin.dispatchNativeMediaCommand(command);
        if (deliveredToBridge) {
            notifyServiceBestEffort(context, action, true);
            return;
        }

        // 2. App process is killed or bridge detached: try MediaService / media button first
        boolean serviceStarted = notifyServiceBestEffort(context, action, false);

        if (!serviceStarted) {
            // Try system media key dispatch (works if another active MediaSession exists)
            try {
                AudioManager am = (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
                if (am != null) {
                    long now = SystemClock.uptimeMillis();
                    am.dispatchMediaKeyEvent(new KeyEvent(now, now, KeyEvent.ACTION_DOWN, mediaKeyCode, 0));
                    am.dispatchMediaKeyEvent(new KeyEvent(now, now, KeyEvent.ACTION_UP, mediaKeyCode, 0));
                }
            } catch (Exception ignored) {
            }
        }

        // 3. Cold-start auto-launch when user pressed Play while app engine is completely killed
        if (wantPlay) {
            String trackId = prefs.getString("track_id", "");
            long positionMs = prefs.getLong("position_ms", 0L);
            int posSec = (int) Math.max(0L, positionMs / 1000L);

            NowPlayingWidgetRenderer.setLoadingState(context, true);

            WidgetRoute targetRoute = (trackId != null && !trackId.trim().isEmpty())
                ? new WidgetRoute.AudioPlayer(trackId.trim(), true, posSec)
                : WidgetRoute.Quran.INSTANCE;

            Intent launch = WidgetIntentFactory.INSTANCE.createMainActivityIntent(context, targetRoute);
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            try {
                context.startActivity(launch);
            } catch (Exception ignored) {
                NowPlayingWidgetRenderer.setLoadingState(context, false);
            }
        }
    }

    private boolean notifyServiceBestEffort(Context context, String action, boolean fromReceiver) {
        Intent svc = new Intent(context, LawaihMediaService.class);
        svc.setAction(action);
        svc.putExtra("from_receiver", fromReceiver);
        try {
            if (!fromReceiver && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                ContextCompat.startForegroundService(context, svc);
            } else {
                context.startService(svc);
            }
            return true;
        } catch (IllegalStateException | SecurityException ignored) {
            // Android 12+ ForegroundServiceStartNotAllowedException — caller will auto-launch saved track
            return false;
        } catch (Exception ignored) {
            return false;
        }
    }
}
