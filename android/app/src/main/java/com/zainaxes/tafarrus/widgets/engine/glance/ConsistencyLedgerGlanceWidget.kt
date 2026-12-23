package com.zainaxes.tafarrus.widgets.engine.glance

import android.content.Context
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.provideContent
import androidx.glance.layout.Alignment
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import com.zainaxes.tafarrus.widgets.core.format.WidgetFormatters
import com.zainaxes.tafarrus.widgets.core.routing.WidgetIntentFactory
import com.zainaxes.tafarrus.widgets.core.routing.WidgetRoute
import com.zainaxes.tafarrus.widgets.core.theme.WidgetThemeOverride
import com.zainaxes.tafarrus.widgets.core.theme.WidgetThemeResolver
import com.zainaxes.tafarrus.widgets.data.db.WidgetDatabaseProvider
import com.zainaxes.tafarrus.widgets.data.repository.WidgetSnapshotRepository

/**
 * P3.2 Daily Consistency Ledger (4x2). Three equal columns separated by two 1dp vertical rules.
 */
class ConsistencyLedgerGlanceWidget : GlanceAppWidget() {
    override val sizeMode: SizeMode = SizeMode.Exact

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val repo = WidgetSnapshotRepository(WidgetDatabaseProvider.get(context))
        val summary = repo.getConsistencySummary()
        val palette = WidgetThemeResolver.resolve(context, WidgetThemeOverride.SYSTEM)

        provideContent {
            val openSummary = actionStartActivity(
                WidgetIntentFactory.createMainActivityIntent(context, WidgetRoute.ConsistencySummary)
            )
            MonochromeWidgetSurface(
                palette = palette,
                modifier = GlanceModifier.fillMaxSize(),
                onClick = openSummary
            ) {
                Row(
                    modifier = GlanceModifier
                        .fillMaxSize()
                        .padding(vertical = 16.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    LedgerColumn(
                        label = "Reading",
                        value = WidgetFormatters.formatMinutesCompact(summary.readingMinutesToday),
                        progress = summary.readingProgress,
                        palette = palette,
                        modifier = GlanceModifier.defaultWeight()
                    )
                    HairlineRuleVertical(palette)
                    LedgerColumn(
                        label = "Dhikr",
                        value = WidgetFormatters.formatGroupedCount(summary.dhikrTapsToday),
                        progress = summary.dhikrProgress,
                        palette = palette,
                        modifier = GlanceModifier.defaultWeight()
                    )
                    HairlineRuleVertical(palette)
                    LedgerColumn(
                        label = "Streak",
                        value = "${summary.streakDays}d",
                        progress = null,
                        palette = palette,
                        modifier = GlanceModifier.defaultWeight()
                    )
                }
            }
        }
    }

    @androidx.compose.runtime.Composable
    private fun LedgerColumn(
        label: String,
        value: String,
        progress: Float?,
        palette: com.zainaxes.tafarrus.widgets.core.theme.WidgetPalette,
        modifier: GlanceModifier
    ) {
        Column(
            modifier = modifier.padding(horizontal = 14.dp),
            horizontalAlignment = Alignment.Start,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = label,
                style = TextStyle(
                    color = ColorProvider(palette.inkMutedColor),
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Medium
                ),
                maxLines = 1
            )
            Spacer(modifier = GlanceModifier.height(6.dp))
            Text(
                text = value,
                style = TextStyle(
                    color = ColorProvider(palette.inkPrimaryColor),
                    fontSize = 24.sp,
                    fontWeight = FontWeight.Bold
                ),
                maxLines = 1
            )
            if (progress != null) {
                Spacer(modifier = GlanceModifier.height(8.dp))
                DiscreteHairlineProgressBar(progress = progress, palette = palette, height = 2.dp)
            }
        }
    }
}
