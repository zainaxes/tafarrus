# Preserve readable stack traces for Google Play Console crash reports
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
-keepattributes *Annotation*, InnerClasses, Signature, EnclosingMethod

# Keep all Taffarus app classes, manifest services/receivers, widgets, and Capacitor plugins
-keep class com.zainaxes.tafarrus.** { *; }

# Keep Capacitor bridge core and all @CapacitorPlugin / @PluginMethod reflection entry points
-keep class com.getcapacitor.** { *; }
-keep public class * extends com.getcapacitor.Plugin { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepclassmembers class * {
    @com.getcapacitor.PluginMethod <methods>;
    @com.getcapacitor.annotation.PermissionCallback <methods>;
    @com.getcapacitor.annotation.ActivityCallback <methods>;
}

# Keep Capgo Capacitor plugin packages (media session & updater)
-keep class ee.forgr.capacitor_updater.** { *; }
-keep class com.capgo.** { *; }

# Keep WebView JavaScript bridge interfaces
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Keep AndroidX Media / MediaSession & WorkManager workers
-keep class androidx.media.** { *; }
-keep class android.support.v4.media.** { *; }
-keep class * extends androidx.work.ListenableWorker {
    public <init>(android.content.Context, androidx.work.WorkerParameters);
}

# Keep Jetpack Glance ActionCallbacks with zero-arg constructors
-keep class * implements androidx.glance.appwidget.action.ActionCallback {
    public <init>();
}

# Keep all AppWidgetProviders and GlanceAppWidgetReceivers
-keep class * extends android.appwidget.AppWidgetProvider {
    public <init>();
}
-keep class * extends androidx.glance.appwidget.GlanceAppWidgetReceiver {
    public <init>();
}

# Keep RemoteViewsService implementations
-keep class * extends android.widget.RemoteViewsService {
    public <init>();
}

# Keep widget snapshot serialization models
-dontnote kotlinx.serialization.AnnotationsKt
-keepclassmembers class com.zainaxes.tafarrus.widgets.data.model.** {
    *** Companion;
}
-keepclasseswithmembers class com.zainaxes.tafarrus.widgets.data.model.** {
    kotlinx.serialization.KSerializer serializer(...);
}
-keep,includedescriptorclasses class com.zainaxes.tafarrus.widgets.data.model.**$$serializer { *; }

# Keep Room database, entities, and DAOs
-keep class com.zainaxes.tafarrus.widgets.data.db.** { *; }
-keep class * extends androidx.room.RoomDatabase {
    public <init>();
}

# Keep Capacitor widget bridge plugin explicitly
-keep class com.zainaxes.tafarrus.widgets.sync.TaffarusWidgetBridgePlugin { *; }
