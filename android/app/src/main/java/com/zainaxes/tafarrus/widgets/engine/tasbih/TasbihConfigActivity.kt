package com.zainaxes.tafarrus.widgets.engine.tasbih

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.zainaxes.tafarrus.widgets.core.theme.WidgetThemeResolver
import com.zainaxes.tafarrus.widgets.data.db.TaffarusWidgetDatabase
import com.zainaxes.tafarrus.widgets.data.db.TasbihPresetEntity
import com.zainaxes.tafarrus.widgets.data.repository.TasbihRepository
import kotlinx.coroutines.launch

class TasbihConfigActivity : ComponentActivity() {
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

        val repo = TasbihWidgetController.repository(this)

        setContent {
            val scope = rememberCoroutineScope()
            var presets by remember { mutableStateOf<List<TasbihPresetEntity>>(TaffarusWidgetDatabase.CANONICAL_PRESETS) }
            var selectedPresetId by remember { mutableStateOf("subhanallah") }
            var target by remember { mutableIntStateOf(33) }
            var loopEnabled by remember { mutableStateOf(true) }
            var hapticsEnabled by remember { mutableStateOf(true) }
            var themeOverride by remember { mutableStateOf("SYSTEM") }
            var scriptMode by remember { mutableStateOf("ARABIC_TRANSLIT") }

            LaunchedEffect(appWidgetId) {
                presets = repo.getAllPresets().ifEmpty { TaffarusWidgetDatabase.CANONICAL_PRESETS }
                val existing = repo.getOrCreateSlots(appWidgetId, TasbihRepository.KIND_SINGLE).firstOrNull()?.binding
                if (existing != null) {
                    selectedPresetId = existing.presetId
                    target = existing.target
                    loopEnabled = existing.loopEnabled
                    hapticsEnabled = existing.hapticsEnabled
                    themeOverride = existing.themeOverride
                    scriptMode = existing.scriptMode
                }
            }

            val palette = WidgetThemeResolver.resolve(this, themeOverride)

            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .background(palette.surfaceColor)
                    .safeDrawingPadding()
                    .verticalScroll(rememberScrollState())
                    .padding(bottom = 24.dp)
            ) {
                ConfigHeader(
                    title = "Tasbih",
                    palette = palette,
                    onClose = { finish() },
                    onSave = {
                        scope.launch {
                            repo.saveSingleConfig(
                                appWidgetId = appWidgetId,
                                presetId = selectedPresetId,
                                target = target,
                                loopEnabled = loopEnabled,
                                hapticsEnabled = hapticsEnabled,
                                themeOverride = themeOverride,
                                scriptMode = scriptMode
                            )
                            TasbihWidgetController.refreshWidget(
                                context = this@TasbihConfigActivity,
                                appWidgetId = appWidgetId,
                                widgetKind = TasbihRepository.KIND_SINGLE
                            )
                            setResult(Activity.RESULT_OK, resultIntent)
                            finish()
                        }
                    }
                )

                ConfigSectionLabel("Dhikr", palette)
                presets.forEach { preset ->
                    ConfigChoiceRow(
                        label = preset.englishLabel,
                        meta = if (preset.defaultTarget > 0) "${preset.arabicText} · ${preset.defaultTarget}" else preset.arabicText,
                        selected = preset.id == selectedPresetId,
                        palette = palette,
                        onClick = {
                            selectedPresetId = preset.id
                            target = preset.defaultTarget
                        }
                    )
                }

                ConfigSectionLabel("Target", palette)
                ConfigInlineSelectorRow(
                    label = "Cycle",
                    options = listOf("33" to "33", "34" to "34", "100" to "100", "0" to "Free"),
                    selectedKey = target.toString(),
                    palette = palette,
                    onSelect = { key -> target = key.toIntOrNull() ?: 33 }
                )

                ConfigSectionLabel("Behavior", palette)
                ConfigToggleRow(
                    label = "Loop",
                    enabled = loopEnabled,
                    palette = palette,
                    onToggle = { loopEnabled = !loopEnabled }
                )
                ConfigToggleRow(
                    label = "Haptics",
                    enabled = hapticsEnabled,
                    palette = palette,
                    onToggle = { hapticsEnabled = !hapticsEnabled }
                )

                ConfigSectionLabel("Appearance", palette)
                ConfigInlineSelectorRow(
                    label = "Surface",
                    options = listOf("SYSTEM" to "System", "LIGHT" to "Light", "DARK" to "Dark"),
                    selectedKey = themeOverride,
                    palette = palette,
                    onSelect = { themeOverride = it }
                )
                ConfigInlineSelectorRow(
                    label = "Script",
                    options = listOf(
                        "ARABIC_ONLY" to "AR",
                        "ARABIC_TRANSLIT" to "AR+EN",
                        "ARABIC_URDU" to "AR+UR",
                        "LABEL_ONLY" to "EN"
                    ),
                    selectedKey = scriptMode,
                    palette = palette,
                    onSelect = { scriptMode = it }
                )
            }
        }
    }
}
