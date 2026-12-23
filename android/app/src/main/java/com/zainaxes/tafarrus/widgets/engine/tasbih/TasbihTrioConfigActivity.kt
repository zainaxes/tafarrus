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
import androidx.compose.runtime.mutableStateListOf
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

class TasbihTrioConfigActivity : ComponentActivity() {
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
            val slotPresets = remember {
                mutableStateListOf("subhanallah", "alhamdulillah", "allahu_akbar")
            }
            val slotTargets = remember { mutableStateListOf(33, 33, 34) }
            var activeSlot by remember { mutableIntStateOf(0) }
            var loopEnabled by remember { mutableStateOf(true) }
            var hapticsEnabled by remember { mutableStateOf(true) }
            var themeOverride by remember { mutableStateOf("SYSTEM") }
            var scriptMode by remember { mutableStateOf("ARABIC_TRANSLIT") }

            LaunchedEffect(appWidgetId) {
                presets = repo.getAllPresets().ifEmpty { TaffarusWidgetDatabase.CANONICAL_PRESETS }
                val existing = repo.getOrCreateSlots(appWidgetId, TasbihRepository.KIND_TRIO)
                existing.forEach { slot ->
                    if (slot.binding.slotIndex in 0..2) {
                        slotPresets[slot.binding.slotIndex] = slot.binding.presetId
                        slotTargets[slot.binding.slotIndex] = slot.binding.target
                    }
                }
                existing.firstOrNull()?.binding?.let { first ->
                    loopEnabled = first.loopEnabled
                    hapticsEnabled = first.hapticsEnabled
                    themeOverride = first.themeOverride
                    scriptMode = first.scriptMode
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
                    title = "Tasbih Trio",
                    palette = palette,
                    onClose = { finish() },
                    onSave = {
                        scope.launch {
                            repo.saveTrioConfig(
                                appWidgetId = appWidgetId,
                                slotPresetIds = slotPresets.toList(),
                                slotTargets = slotTargets.toList(),
                                loopEnabled = loopEnabled,
                                hapticsEnabled = hapticsEnabled,
                                themeOverride = themeOverride,
                                scriptMode = scriptMode
                            )
                            TasbihWidgetController.refreshWidget(
                                context = this@TasbihTrioConfigActivity,
                                appWidgetId = appWidgetId,
                                widgetKind = TasbihRepository.KIND_TRIO
                            )
                            setResult(Activity.RESULT_OK, resultIntent)
                            finish()
                        }
                    }
                )

                ConfigSectionLabel("Slot", palette)
                ConfigInlineSelectorRow(
                    label = "Editing",
                    options = listOf("0" to "Row 1", "1" to "Row 2", "2" to "Row 3"),
                    selectedKey = activeSlot.toString(),
                    palette = palette,
                    onSelect = { activeSlot = it.toIntOrNull()?.coerceIn(0, 2) ?: 0 }
                )

                ConfigSectionLabel("Dhikr", palette)
                presets.forEach { preset ->
                    ConfigChoiceRow(
                        label = preset.englishLabel,
                        meta = if (preset.defaultTarget > 0) "${preset.defaultTarget}" else "Free",
                        selected = preset.id == slotPresets[activeSlot],
                        palette = palette,
                        onClick = {
                            slotPresets[activeSlot] = preset.id
                            slotTargets[activeSlot] = preset.defaultTarget
                        }
                    )
                }

                ConfigSectionLabel("Target", palette)
                ConfigInlineSelectorRow(
                    label = "Cycle",
                    options = listOf("33" to "33", "34" to "34", "100" to "100", "0" to "Free"),
                    selectedKey = slotTargets[activeSlot].toString(),
                    palette = palette,
                    onSelect = { slotTargets[activeSlot] = it.toIntOrNull() ?: 33 }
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
                        "ARABIC_TRANSLIT" to "EN",
                        "LABEL_ONLY" to "Label"
                    ),
                    selectedKey = scriptMode,
                    palette = palette,
                    onSelect = { scriptMode = it }
                )
            }
        }
    }
}
