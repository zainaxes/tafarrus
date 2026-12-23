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
-keepattributes *Annotation*, InnerClasses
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

# Keep Capacitor bridge plugin
-keep class com.zainaxes.tafarrus.widgets.sync.TaffarusWidgetBridgePlugin { *; }
