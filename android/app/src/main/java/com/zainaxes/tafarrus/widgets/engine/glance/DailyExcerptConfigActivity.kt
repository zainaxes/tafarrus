package com.zainaxes.tafarrus.widgets.engine.glance

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.glance.appwidget.GlanceAppWidgetManager
import com.zainaxes.tafarrus.widgets.core.theme.WidgetThemeResolver
import com.zainaxes.tafarrus.widgets.data.prefs.ExcerptSourceMode
import com.zainaxes.tafarrus.widgets.data.prefs.WidgetPreferencesStore
import com.zainaxes.tafarrus.widgets.engine.tasbih.ConfigHeader
import com.zainaxes.tafarrus.widgets.engine.tasbih.ConfigInlineSelectorRow
import com.zainaxes.tafarrus.widgets.engine.tasbih.ConfigSectionLabel
import kotlinx.coroutines.launch

class DailyExcerptConfigActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val appWidgetId = intent?.getIntExtra(
            AppWidgetManager.EXTRA_APPWIDGET_ID,
            AppWidgetManager.INVALID_APPWIDGET_ID
        ) ?: AppWidgetManager.INVALID_APPWIDGET_ID

        val resultIntent = Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId)
        setResult(Activity.RESULT_CANCELED, resultIntent)
        if (appWidgetId == AppWidgetManager.INVALID_APPWIDGET_ID) {
            finish()
            return
        }

        val prefs = WidgetPreferencesStore(this)

        setContent {
            val scope = rememberCoroutineScope()
            var sourceMode by remember { mutableStateOf(ExcerptSourceMode.CURATED.storageValue) }
            var themeOverride by remember { mutableStateOf("SYSTEM") }

            LaunchedEffect(appWidgetId) {
                sourceMode = prefs.getExcerptSource(appWidgetId).storageValue
                themeOverride = prefs.getThemeOverride(appWidgetId)
            }

            val palette = WidgetThemeResolver.resolve(this, themeOverride)

            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .background(palette.surfaceColor)
                    .safeDrawingPadding()
            ) {
                ConfigHeader(
                    title = "Daily Excerpt",
                    palette = palette,
                    onClose = { finish() },
                    onSave = {
                        scope.launch {
                            prefs.setExcerptSource(appWidgetId, ExcerptSourceMode.fromStorage(sourceMode))
                            prefs.setThemeOverride(appWidgetId, themeOverride)
                            val glanceManager = GlanceAppWidgetManager(this@DailyExcerptConfigActivity)
                            runCatching {
                                val glanceId = glanceManager.getGlanceIdBy(appWidgetId)
                                DailyExcerptGlanceWidget().update(this@DailyExcerptConfigActivity, glanceId)
                            }
                            setResult(Activity.RESULT_OK, resultIntent)
                            finish()
                        }
                    }
                )
                ConfigSectionLabel("Source", palette)
                ConfigInlineSelectorRow(
                    label = "Feed",
                    options = listOf("CURATED" to "Curated", "SAVED" to "Saved"),
                    selectedKey = sourceMode,
                    palette = palette,
                    onSelect = { sourceMode = it }
                )
                ConfigSectionLabel("Appearance", palette)
                ConfigInlineSelectorRow(
                    label = "Surface",
                    options = listOf("SYSTEM" to "System", "LIGHT" to "Light", "DARK" to "Dark"),
                    selectedKey = themeOverride,
                    palette = palette,
                    onSelect = { themeOverride = it }
                )
            }
        }
    }
}
