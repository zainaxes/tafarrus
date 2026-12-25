package com.zainaxes.tafarrus;

import android.app.ForegroundServiceStartNotAllowedException;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Build;
import android.os.IBinder;
import android.support.v4.media.MediaMetadataCompat;
import android.support.v4.media.session.MediaSessionCompat;
import android.support.v4.media.session.PlaybackStateCompat;
import android.util.Log;
import androidx.annotation.RequiresApi;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;
import androidx.media.session.MediaButtonReceiver;

/**
 * Android API 36 hardened media foreground service for Taffarus.
 *
 * Guarantees:
 * - Typed FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK via ServiceCompat.startForeground()
 *   with safe ForegroundServiceStartNotAllowedException / SecurityException handling.
 * - Full AudioManager AudioFocusRequest (API 26+) and legacy audio focus lifecycle
 *   supporting permanent loss, transient pause/auto-resume, and volume ducking (20% -> 100%).
 * - Dynamic ACTION_AUDIO_BECOMING_NOISY headset/Bluetooth disconnect receiver registered
 *   with ContextCompat.RECEIVER_NOT_EXPORTED only during active playback.
 * - Bidirectional dispatch into Capacitor WebView audio engine via LawaihMediaBridgePlugin.
 */
public class LawaihMediaService extends Service {
    private static final String TAG = "LawaihMediaService";
    public static final String CHANNEL_ID = "lawaih_media_channel";
    public static final int NOTIFICATION_ID = 1001;

    public static final String ACTION_UPDATE = "com.zainaxes.tafarrus.MEDIA_UPDATE";
    public static final String ACTION_PLAY_PAUSE = "com.zainaxes.tafarrus.MEDIA_PLAY_PAUSE";
    public static final String ACTION_NEXT = "com.zainaxes.tafarrus.MEDIA_NEXT";
    public static final String ACTION_PREV = "com.zainaxes.tafarrus.MEDIA_PREV";
    public static final String ACTION_STOP = "com.zainaxes.tafarrus.MEDIA_STOP";

    private MediaSessionCompat mediaSession;
    private AudioManager audioManager;
    private AudioFocusRequest audioFocusRequest;

    private boolean isCurrentlyPlaying = false;
    private boolean hasAudioFocus = false;
    private boolean resumeOnFocusGain = false;
    private boolean isDucked = false;
    private boolean noisyReceiverRegistered = false;

    private final AudioManager.OnAudioFocusChangeListener audioFocusChangeListener = focusChange -> {
        switch (focusChange) {
            case AudioManager.AUDIOFOCUS_LOSS:
                // Permanent focus loss (e.g., another media app started playing): pause & abandon focus
                resumeOnFocusGain = false;
                if (isDucked) {
                    isDucked = false;
                    dispatchMediaCommand("unduck");
                }
                abandonAudioFocus();
                pauseFromNativeEvent();
                break;

            case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT:
                // Transient interruption (phone call, voice assistant): pause & remember to resume
                resumeOnFocusGain = isCurrentlyPlaying;
                pauseFromNativeEvent();
                break;

            case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK:
                // Short notification / navigation prompt: lower WebView audio volume to 20%
                if (isCurrentlyPlaying) {
                    isDucked = true;
                    dispatchMediaCommand("duck");
                }
                break;

            case AudioManager.AUDIOFOCUS_GAIN:
                hasAudioFocus = true;
                if (isDucked) {
                    isDucked = false;
                    dispatchMediaCommand("unduck");
                }
                if (resumeOnFocusGain) {
                    resumeOnFocusGain = false;
                    resumeFromNativeEvent();
                }
                break;

            default:
                break;
        }
    };

    private final BroadcastReceiver becomingNoisyReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (intent != null && AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent.getAction())) {
                // Headphones/Bluetooth disconnected: immediately pause and do NOT auto-resume
                resumeOnFocusGain = false;
                if (isDucked) {
                    isDucked = false;
                    dispatchMediaCommand("unduck");
                }
                pauseFromNativeEvent();
            }
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        createChannel();
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);

        mediaSession = new MediaSessionCompat(this, "LawaihMediaSession");
        mediaSession.setCallback(new MediaSessionCompat.Callback() {
            @Override
            public void onPlay() {
                if (requestAudioFocus()) {
                    resumeOnFocusGain = false;
                    setLocalPlayingState(true);
                    registerNoisyReceiver();
                    dispatchMediaCommand("play");
                    updateNotificationAndWidget();
                }
            }

            @Override
            public void onPause() {
                resumeOnFocusGain = false;
                pauseFromNativeEvent();
            }

            @Override
            public void onStop() {
                resumeOnFocusGain = false;
                isDucked = false;
                abandonAudioFocus();
                pauseFromNativeEvent();
                stopForegroundCompat();
            }

            @Override
            public void onSkipToNext() {
                dispatchMediaCommand("next");
            }

            @Override
            public void onSkipToPrevious() {
                dispatchMediaCommand("previous");
            }
        });
        mediaSession.setActive(true);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null) {
            MediaButtonReceiver.handleIntent(mediaSession, intent);
            String action = intent.getAction();
            boolean fromReceiver = intent.getBooleanExtra("from_receiver", false);

            if (ACTION_PLAY_PAUSE.equals(action)) {
                SharedPreferences prefs = getSharedPreferences("lawaih_np", Context.MODE_PRIVATE);
                boolean nextPlaying;
                if (!fromReceiver) {
                    boolean wasPlaying = prefs.getBoolean("is_playing", false);
                    nextPlaying = !wasPlaying;
                    if (nextPlaying) {
                        if (!requestAudioFocus()) {
                            return START_STICKY;
                        }
                        resumeOnFocusGain = false;
                        setLocalPlayingState(true);
                        registerNoisyReceiver();
                        dispatchMediaCommand("play");
                    } else {
                        resumeOnFocusGain = false;
                        setLocalPlayingState(false);
                        unregisterNoisyReceiver();
                        dispatchMediaCommand("pause");
                    }
                } else {
                    nextPlaying = prefs.getBoolean("is_playing", false);
                    isCurrentlyPlaying = nextPlaying;
                    if (nextPlaying) {
                        requestAudioFocus();
                        registerNoisyReceiver();
                    } else {
                        resumeOnFocusGain = false;
                        unregisterNoisyReceiver();
                    }
                }
                updateNotificationAndWidget();
            } else if (ACTION_NEXT.equals(action)) {
                if (!fromReceiver) dispatchMediaCommand("next");
            } else if (ACTION_PREV.equals(action)) {
                if (!fromReceiver) dispatchMediaCommand("previous");
            } else if (ACTION_STOP.equals(action)) {
                resumeOnFocusGain = false;
                isDucked = false;
                abandonAudioFocus();
                pauseFromNativeEvent();
                stopForegroundCompat();
                stopSelf();
            } else if (ACTION_UPDATE.equals(action)) {
                boolean nextPlaying = intent.getBooleanExtra("is_playing", false);
                SharedPreferences prefs = getSharedPreferences("lawaih_np", Context.MODE_PRIVATE);
                SharedPreferences.Editor editor = prefs.edit()
                    .putBoolean("is_playing", nextPlaying)
                    .putBoolean("is_loading", false)
                    .putLong("updated_at", System.currentTimeMillis());
                String updTitle = intent.getStringExtra("title");
                if (updTitle != null && !updTitle.isEmpty()) editor.putString("title", updTitle);
                String updCreator = intent.getStringExtra("creator");
                if (updCreator != null && !updCreator.isEmpty()) editor.putString("creator", updCreator);
                if (intent.hasExtra("cover_url")) {
                    editor.putString("cover_url", intent.getStringExtra("cover_url"));
                }
                String updTrackId = intent.getStringExtra("track_id");
                if (updTrackId != null && !updTrackId.isEmpty()) editor.putString("track_id", updTrackId);
                String updAudioUrl = intent.getStringExtra("audio_url");
                if (updAudioUrl != null && !updAudioUrl.isEmpty()) editor.putString("audio_url", updAudioUrl);
                String updSource = intent.getStringExtra("source_label");
                if (updSource != null && !updSource.isEmpty()) editor.putString("source_label", updSource);
                long updPos = intent.getLongExtra("position_ms", 0L);
                if (updPos > 0L) editor.putLong("position_ms", updPos);
                long updDur = intent.getLongExtra("duration_ms", 0L);
                if (updDur > 0L) editor.putLong("duration_ms", updDur);
                editor.apply();

                isCurrentlyPlaying = nextPlaying;
                if (nextPlaying) {
                    requestAudioFocus();
                    registerNoisyReceiver();
                } else {
                    unregisterNoisyReceiver();
                }
                updateNotificationAndWidget();
            }
        }
        return START_STICKY;
    }

    private void setLocalPlayingState(boolean playing) {
        isCurrentlyPlaying = playing;
        SharedPreferences prefs = getSharedPreferences("lawaih_np", Context.MODE_PRIVATE);
        prefs.edit().putBoolean("is_playing", playing).apply();
    }

    private void pauseFromNativeEvent() {
        setLocalPlayingState(false);
        unregisterNoisyReceiver();
        dispatchMediaCommand("pause");
        updateNotificationAndWidget();
    }

    private void resumeFromNativeEvent() {
        if (!requestAudioFocus()) return;
        setLocalPlayingState(true);
        registerNoisyReceiver();
        dispatchMediaCommand("play");
        updateNotificationAndWidget();
    }

    private boolean requestAudioFocus() {
        if (audioManager == null) return true;
        if (hasAudioFocus) return true;

        int result;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (audioFocusRequest == null) {
                AudioAttributes attrs = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build();
                audioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                    .setAudioAttributes(attrs)
                    .setAcceptsDelayedFocusGain(false)
                    .setWillPauseWhenDucked(false)
                    .setOnAudioFocusChangeListener(audioFocusChangeListener)
                    .build();
            }
            result = audioManager.requestAudioFocus(audioFocusRequest);
        } else {
            //noinspection deprecation
            result = audioManager.requestAudioFocus(
                audioFocusChangeListener,
                AudioManager.STREAM_MUSIC,
                AudioManager.AUDIOFOCUS_GAIN
            );
        }

        hasAudioFocus = (result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED);
        return hasAudioFocus;
    }

    private void abandonAudioFocus() {
        if (audioManager == null) return;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                if (audioFocusRequest != null) {
                    audioManager.abandonAudioFocusRequest(audioFocusRequest);
                }
            } else {
                //noinspection deprecation
                audioManager.abandonAudioFocus(audioFocusChangeListener);
            }
        } catch (Exception e) {
            Log.w(TAG, "Failed to abandon audio focus cleanly", e);
        } finally {
            hasAudioFocus = false;
        }
    }

    private void registerNoisyReceiver() {
        if (noisyReceiverRegistered) return;
        try {
            IntentFilter filter = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
            ContextCompat.registerReceiver(
                this,
                becomingNoisyReceiver,
                filter,
                ContextCompat.RECEIVER_NOT_EXPORTED
            );
            noisyReceiverRegistered = true;
        } catch (Exception e) {
            Log.w(TAG, "Failed to register ACTION_AUDIO_BECOMING_NOISY receiver", e);
        }
    }

    private void unregisterNoisyReceiver() {
        if (!noisyReceiverRegistered) return;
        try {
            unregisterReceiver(becomingNoisyReceiver);
        } catch (IllegalArgumentException ignored) {
            // Receiver already unregistered
        } finally {
            noisyReceiverRegistered = false;
        }
    }

    private void dispatchMediaCommand(String cmd) {
        LawaihNativePlugins.LawaihMediaBridgePlugin.dispatchNativeMediaCommand(cmd);
        Intent b = new Intent("com.zainaxes.tafarrus.JS_MEDIA_CMD");
        b.setPackage(getPackageName());
        b.putExtra("command", cmd);
        sendBroadcast(b);
    }

    private void updateNotificationAndWidget() {
        SharedPreferences prefs = getSharedPreferences("lawaih_np", Context.MODE_PRIVATE);
        String title = prefs.getString("title", "Taffarus Audio");
        String creator = prefs.getString("creator", "Taffarus");
        boolean isPlaying = prefs.getBoolean("is_playing", false);
        isCurrentlyPlaying = isPlaying;

        if (mediaSession != null) {
            mediaSession.setMetadata(
                new MediaMetadataCompat.Builder()
                    .putString(MediaMetadataCompat.METADATA_KEY_TITLE, title)
                    .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, creator)
                    .build()
            );
            int state = isPlaying ? PlaybackStateCompat.STATE_PLAYING : PlaybackStateCompat.STATE_PAUSED;
            mediaSession.setPlaybackState(
                new PlaybackStateCompat.Builder()
                    .setActions(
                        PlaybackStateCompat.ACTION_PLAY |
                        PlaybackStateCompat.ACTION_PAUSE |
                        PlaybackStateCompat.ACTION_PLAY_PAUSE |
                        PlaybackStateCompat.ACTION_STOP |
                        PlaybackStateCompat.ACTION_SKIP_TO_NEXT |
                        PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS
                    )
                    .setState(state, PlaybackStateCompat.PLAYBACK_POSITION_UNKNOWN, isPlaying ? 1.0f : 0.0f)
                    .build()
            );
        }

        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent contentPi = PendingIntent.getActivity(
            this, 0, openIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Notification notification = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle(title)
            .setContentText(creator)
            .setSmallIcon(R.drawable.ic_widget_lawaih)
            .setContentIntent(contentPi)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(isPlaying)
            .addAction(R.drawable.ic_widget_prev, "Previous", broadcastActionPi(ACTION_PREV, 11))
            .addAction(
                isPlaying ? R.drawable.ic_widget_pause : R.drawable.ic_widget_play,
                isPlaying ? "Pause" : "Play",
                broadcastActionPi(ACTION_PLAY_PAUSE, 12)
            )
            .addAction(R.drawable.ic_widget_next, "Next", broadcastActionPi(ACTION_NEXT, 13))
            .setStyle(
                new androidx.media.app.NotificationCompat.MediaStyle()
                    .setMediaSession(mediaSession.getSessionToken())
                    .setShowActionsInCompactView(0, 1, 2)
            )
            .build();

        startForegroundTypedCompat(notification);

        LawaihNowPlayingWidgetProvider.updateAllWidgets(
            this, title, creator, prefs.getString("cover_url", ""), isPlaying
        );
    }

    private void startForegroundTypedCompat(Notification notification) {
        int fgType = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
            ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
            : 0;
        try {
            ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, fgType);
        } catch (SecurityException e) {
            Log.w(TAG, "Foreground service mediaPlayback security restriction; falling back to notification", e);
            notifyFallback(notification);
        } catch (IllegalStateException e) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && Api31Helper.isFgsStartNotAllowed(e)) {
                Log.w(TAG, "ForegroundServiceStartNotAllowedException (API 31+); falling back to notification", e);
            } else {
                Log.w(TAG, "IllegalStateException starting foreground service; falling back to notification", e);
            }
            notifyFallback(notification);
        } catch (RuntimeException e) {
            Log.w(TAG, "Unexpected error starting foreground service; falling back to notification", e);
            notifyFallback(notification);
        }
    }

    private void notifyFallback(Notification notification) {
        try {
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) nm.notify(NOTIFICATION_ID, notification);
        } catch (Exception ignored) {
        }
    }

    private void stopForegroundCompat() {
        try {
            ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_DETACH);
        } catch (Exception ignored) {
        }
    }

    @RequiresApi(Build.VERSION_CODES.S)
    private static final class Api31Helper {
        static boolean isFgsStartNotAllowed(Throwable t) {
            return t instanceof ForegroundServiceStartNotAllowedException;
        }
    }

    private PendingIntent broadcastActionPi(String action, int reqCode) {
        Intent i = new Intent(this, LawaihMediaActionReceiver.class);
        i.setAction(action);
        return PendingIntent.getBroadcast(
            this, reqCode, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(
                CHANNEL_ID, "Taffarus Playback", NotificationManager.IMPORTANCE_LOW
            );
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) nm.createNotificationChannel(ch);
        }
    }

    @Override
    public void onDestroy() {
        resumeOnFocusGain = false;
        isDucked = false;
        unregisterNoisyReceiver();
        abandonAudioFocus();
        if (mediaSession != null) {
            mediaSession.setActive(false);
            mediaSession.release();
            mediaSession = null;
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
