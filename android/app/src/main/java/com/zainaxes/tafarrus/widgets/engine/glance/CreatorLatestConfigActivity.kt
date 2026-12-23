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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.appwidget.GlanceAppWidgetManager
import com.zainaxes.tafarrus.widgets.core.theme.WidgetThemeResolver
import com.zainaxes.tafarrus.widgets.data.db.WidgetDatabaseProvider
import com.zainaxes.tafarrus.widgets.data.model.CreatorDirectoryEntry
import com.zainaxes.tafarrus.widgets.data.repository.CreatorWidgetRepository
import com.zainaxes.tafarrus.widgets.data.repository.WidgetSnapshotRepository
import com.zainaxes.tafarrus.widgets.engine.tasbih.ConfigChoiceRow
import com.zainaxes.tafarrus.widgets.engine.tasbih.ConfigHeader
import com.zainaxes.tafarrus.widgets.engine.tasbih.ConfigInlineSelectorRow
import com.zainaxes.tafarrus.widgets.engine.tasbih.ConfigSectionLabel
import com.zainaxes.tafarrus.widgets.sync.WidgetWorkers
import kotlinx.coroutines.launch

class CreatorLatestConfigActivity : ComponentActivity() {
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

        val db = WidgetDatabaseProvider.get(this)
        val snapshotRepo = WidgetSnapshotRepository(db)
        val creatorRepo = CreatorWidgetRepository(db)

        setContent {
            val scope = rememberCoroutineScope()
            var creators by remember { mutableStateOf<List<CreatorDirectoryEntry>>(emptyList()) }
            var selectedCreatorId by remember { mutableStateOf("") }
            var themeOverride by remember { mutableStateOf("SYSTEM") }

            LaunchedEffect(appWidgetId) {
                creators = snapshotRepo.getCreatorCatalog().creators
                val existing = creatorRepo.getBinding(appWidgetId)
                if (existing != null) {
                    selectedCreatorId = existing.creatorId
                    themeOverride = existing.themeOverride
                } else {
                    selectedCreatorId = creators.firstOrNull()?.creatorId.orEmpty()
                }
            }

            val palette = WidgetThemeResolver.resolve(this, themeOverride)

            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .background(palette.surfaceColor)
                    .safeDrawingPadding()
                    .verticalScroll(rememberScrollState())
            ) {
                ConfigHeader(
                    title = "Creator Drop",
                    palette = palette,
                    onClose = { finish() },
                    onSave = {
                        val chosen = creators.firstOrNull { it.creatorId == selectedCreatorId }
                            ?: return@ConfigHeader
                        scope.launch {
                            creatorRepo.saveBinding(appWidgetId, chosen, themeOverride)
                            WidgetWorkers.ensureCreatorWorkerScheduled(this@CreatorLatestConfigActivity)
                            runCatching {
                                val mgr = GlanceAppWidgetManager(this@CreatorLatestConfigActivity)
                                val glanceId = mgr.getGlanceIdBy(appWidgetId)
                                CreatorLatestGlanceWidget().update(this@CreatorLatestConfigActivity, glanceId)
                            }
                            setResult(Activity.RESULT_OK, resultIntent)
                            finish()
                        }
                    }
                )

                ConfigSectionLabel("Creator", palette)
                if (creators.isEmpty()) {
                    Text(
                        text = "No creators",
                        color = palette.inkMutedColor,
                        fontSize = 13.sp,
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp)
                    )
                } else {
                    creators.forEach { entry ->
                        ConfigChoiceRow(
                            label = entry.creatorName,
                            meta = entry.latestTitle,
                            selected = entry.creatorId == selectedCreatorId,
                            palette = palette,
                            onClick = { selectedCreatorId = entry.creatorId }
                        )
                    }
                }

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
