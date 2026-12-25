package com.zainaxes.tafarrus;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.speech.RecognizerIntent;
import android.webkit.PermissionRequest;
import android.webkit.WebView;
import android.widget.Toast;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import com.zainaxes.tafarrus.widgets.core.routing.WidgetDeepLinkRouter;
import com.zainaxes.tafarrus.widgets.sync.TaffarusWidgetBridgePlugin;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Locale;

public class MainActivity extends BridgeActivity {
    public static final String ACTION_VOICE_SEARCH = "com.zainaxes.tafarrus.ACTION_VOICE_SEARCH";

    private PermissionRequest pendingWebAudioRequest;
    private boolean pendingNativeVoiceSearch = false;
    private ActivityResultLauncher<String> micPermissionLauncher;
    private ActivityResultLauncher<Intent> voiceSearchLauncher;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(LawaihNativePlugins.LawaihSharePlugin.class);
        registerPlugin(LawaihNativePlugins.LawaihVoicePlugin.class);
        registerPlugin(LawaihNativePlugins.LawaihUpdaterPlugin.class);
        registerPlugin(LawaihNativePlugins.LawaihMediaBridgePlugin.class);
        registerPlugin(LawaihNativePlugins.LawaihExportPlugin.class);
        registerPlugin(LawaihSilentPlugin.class);
        registerPlugin(TaffarusWidgetBridgePlugin.class);
        super.onCreate(savedInstanceState);

        micPermissionLauncher = registerForActivityResult(
            new ActivityResultContracts.RequestPermission(),
            granted -> {
                if (pendingNativeVoiceSearch) {
                    pendingNativeVoiceSearch = false;
                    if (granted) {
                        launchNativeVoiceSearchAfterPermission();
                    } else {
                        Toast.makeText(
                            MainActivity.this,
                            "Microphone permission is required for voice search.",
                            Toast.LENGTH_SHORT
                        ).show();
                        LawaihNativePlugins.LawaihMediaBridgePlugin.dispatchDeepLink("/search?focus=1");
                    }
                    return;
                }

                PermissionRequest req = pendingWebAudioRequest;
                pendingWebAudioRequest = null;
                if (req == null) return;
                if (granted) {
                    req.grant(req.getResources());
                } else {
                    req.deny();
                }
            }
        );

        voiceSearchLauncher = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            result -> {
                if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
                    ArrayList<String> matches = result.getData()
                        .getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
                    String spoken = (matches != null && !matches.isEmpty()) ? matches.get(0) : "";
                    if (spoken != null && !spoken.trim().isEmpty()) {
                        try {
                            String encoded = URLEncoder.encode(spoken.trim(), StandardCharsets.UTF_8.name());
                            LawaihNativePlugins.LawaihMediaBridgePlugin.dispatchDeepLink("/search?q=" + encoded);
                            return;
                        } catch (Exception ignored) {
                        }
                    }
                }
                LawaihNativePlugins.LawaihMediaBridgePlugin.dispatchDeepLink("/search?focus=1");
            }
        );

        installAudioCaptureWebChromeClient();
        handleIncomingIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIncomingIntent(intent);
    }

    private void installAudioCaptureWebChromeClient() {
        if (this.bridge == null) return;
        WebView webView = this.bridge.getWebView();
        if (webView == null) return;

        webView.setWebChromeClient(new BridgeWebChromeClient(this.bridge) {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                if (request == null) return;
                boolean needsAudio = false;
                for (String res : request.getResources()) {
                    if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)) {
                        needsAudio = true;
                        break;
                    }
                }
                if (!needsAudio) {
                    super.onPermissionRequest(request);
                    return;
                }
                runOnUiThread(() -> {
                    if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.RECORD_AUDIO)
                        == PackageManager.PERMISSION_GRANTED) {
                        request.grant(request.getResources());
                    } else {
                        pendingWebAudioRequest = request;
                        micPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO);
                    }
                });
            }
        });
    }

    private void handleIncomingIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();

        if (ACTION_VOICE_SEARCH.equals(action)) {
            launchNativeVoiceSearch();
            return;
        }

        // 1. Canonical typed widget extras OR taffarus://feature/* URIs
        String widgetRoute = WidgetDeepLinkRouter.resolveAppPath(intent);
        if (widgetRoute != null && widgetRoute.startsWith("/")) {
            LawaihNativePlugins.LawaihMediaBridgePlugin.dispatchDeepLink(widgetRoute);
            return;
        }

        // 2. Direct explicit route extra from widgets / notifications
        String explicitRoute = intent.getStringExtra("lawaih_route");
        if (explicitRoute != null && explicitRoute.startsWith("/")) {
            LawaihNativePlugins.LawaihMediaBridgePlugin.dispatchDeepLink(explicitRoute);
            return;
        }

        // 3. Generic deep links (taffarus://, lawaih://, https://taffarus.com)
        Uri data = intent.getData();
        if (data == null) return;
        String scheme = data.getScheme();
        if ("taffarus".equalsIgnoreCase(scheme) || "lawaih".equalsIgnoreCase(scheme)) {
            if ("voice-search".equalsIgnoreCase(data.getHost())) {
                launchNativeVoiceSearch();
                return;
            }
            String host = data.getHost() != null ? "/" + data.getHost() : "";
            String path = data.getPath() != null ? data.getPath() : "";
            String query = data.getEncodedQuery() != null ? "?" + data.getEncodedQuery() : "";
            String target = host + path + query;
            if (target.isEmpty()) target = "/";
            LawaihNativePlugins.LawaihMediaBridgePlugin.dispatchDeepLink(target);
        } else if ("https".equalsIgnoreCase(scheme) && ("taffarus.com".equalsIgnoreCase(data.getHost()) || "www.taffarus.com".equalsIgnoreCase(data.getHost()))) {
            String path = data.getPath() != null && !data.getPath().isEmpty() ? data.getPath() : "/";
            String query = data.getEncodedQuery() != null ? "?" + data.getEncodedQuery() : "";
            LawaihNativePlugins.LawaihMediaBridgePlugin.dispatchDeepLink(path + query);
        }
    }

    private void launchNativeVoiceSearch() {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
            != PackageManager.PERMISSION_GRANTED) {
            pendingNativeVoiceSearch = true;
            micPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO);
            return;
        }
        launchNativeVoiceSearchAfterPermission();
    }

    private void launchNativeVoiceSearchAfterPermission() {
        Intent speechIntent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        speechIntent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        speechIntent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault());
        speechIntent.putExtra(RecognizerIntent.EXTRA_PROMPT, "Search Quran, Hadith, books...");
        boolean canResolve = getPackageManager().resolveActivity(speechIntent, PackageManager.MATCH_DEFAULT_ONLY) != null;
        if (!canResolve) {
            // Device lacks Google Speech Services — fall back to in-app voice recorder
            LawaihNativePlugins.LawaihMediaBridgePlugin.dispatchDeepLink("/search?voice=1");
            return;
        }
        try {
            voiceSearchLauncher.launch(speechIntent);
        } catch (Exception e) {
            LawaihNativePlugins.LawaihMediaBridgePlugin.dispatchDeepLink("/search?voice=1");
        }
    }
}
