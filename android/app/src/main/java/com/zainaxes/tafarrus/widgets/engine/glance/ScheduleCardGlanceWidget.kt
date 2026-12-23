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
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import com.zainaxes.tafarrus.R
import com.zainaxes.tafarrus.widgets.core.format.WidgetFormatters
import com.zainaxes.tafarrus.widgets.core.routing.WidgetIntentFactory
import com.zainaxes.tafarrus.widgets.core.routing.WidgetRoute
import com.zainaxes.tafarrus.widgets.core.theme.WidgetThemeOverride
import com.zainaxes.tafarrus.widgets.core.theme.WidgetThemeResolver
import com.zainaxes.tafarrus.widgets.data.db.WidgetDatabaseProvider
import com.zainaxes.tafarrus.widgets.data.repository.WidgetSnapshotRepository
import com.zainaxes.tafarrus.widgets.domain.ScheduleWindowResolver

/**
 * P2.1 Schedule-Aware Smart Card (4x2). Mirrors active time window silently on home screen.
 */
class ScheduleCardGlanceWidget : GlanceAppWidget() {
    override val sizeMode: SizeMode = SizeMode.Exact

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val repo = WidgetSnapshotRepository(WidgetDatabaseProvider.get(context))
        val snapshot = repo.getScheduleCard()
        val resolved = ScheduleWindowResolver().resolve(snapshot.blocks)
        val palette = WidgetThemeResolver.resolve(context, WidgetThemeOverride.SYSTEM)
        val block = resolved.activeBlock

        val route = when (block?.routeType) {
            "audio_player" -> WidgetRoute.AudioPlayer(block.targetId)
            "tasbih_tool" -> WidgetRoute.TasbihTool
            "reading_center" -> WidgetRoute.ReadingCenter
            "reader" -> if (!block.targetId.isNullOrBlank()) WidgetRoute.Reader(block.targetId) else WidgetRoute.ReadingCenter
            else -> WidgetRoute.Schedule
        }

        provideContent {
            val openAction = actionStartActivity(
                WidgetIntentFactory.createMainActivityIntent(context, route)
            )
            MonochromeWidgetSurface(
                palette = palette,
                modifier = GlanceModifier.fillMaxSize(),
                onClick = openAction
            ) {
                if (block == null) {
                    Row(
                        modifier = GlanceModifier
                            .fillMaxSize()
                            .padding(16.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        SolarIcon(
                            resId = R.drawable.ic_solar_linear_clock_circle,
                            contentDescription = "Schedule",
                            tintColor = palette.inkSecondaryColor,
                            size = 20.dp
                        )
                        Spacer(modifier = GlanceModifier.width(12.dp))
                        Text(
                            text = "Set schedule",
                            style = TextStyle(
                                color = ColorProvider(palette.inkPrimaryColor),
                                fontSize = 14.sp,
                                fontWeight = FontWeight.SemiBold
                            ),
                            maxLines = 1
                        )
                    }
                } else {
                    Column(modifier = GlanceModifier.fillMaxSize()) {
                        Row(
                            modifier = GlanceModifier
                                .fillMaxWidth()
                                .padding(horizontal = 16.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = if (resolved.isUpcoming) "Next · ${block.windowLabel}" else block.windowLabel,
                                style = TextStyle(
                                    color = ColorProvider(palette.inkMutedColor),
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Medium
                                ),
                                maxLines = 1,
                                modifier = GlanceModifier.defaultWeight()
                            )
                            Spacer(modifier = GlanceModifier.width(8.dp))
                            Text(
                                text = WidgetFormatters.formatWindowRange(
                                    block.startMinuteOfDay,
                                    block.endMinuteOfDay
                                ),
                                style = TextStyle(
                                    color = ColorProvider(palette.inkMutedColor),
                                    fontSize = 11.sp
                                ),
                                maxLines = 1
                            )
                        }
                        HairlineRuleHorizontal(palette)
                        Row(
                            modifier = GlanceModifier
                                .fillMaxWidth()
                                .defaultWeight()
                                .padding(horizontal = 16.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = GlanceModifier.defaultWeight()) {
                                Text(
                                    text = block.title,
                                    style = TextStyle(
                                        color = ColorProvider(palette.inkPrimaryColor),
                                        fontSize = 15.sp,
                                        fontWeight = FontWeight.Bold
                                    ),
                                    maxLines = 2
                                )
                                if (block.subLabel.isNotBlank()) {
                                    Spacer(modifier = GlanceModifier.height(2.dp))
                                    Text(
                                        text = block.subLabel,
                                        style = TextStyle(
                                            color = ColorProvider(palette.inkSecondaryColor),
                                            fontSize = 11.sp
                                        ),
                                        maxLines = 1
                                    )
                                }
                            }
                            Spacer(modifier = GlanceModifier.width(12.dp))
                            Text(
                                text = block.actionLabel,
                                style = TextStyle(
                                    color = ColorProvider(palette.inkPrimaryColor),
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold
                                ),
                                maxLines = 1
                            )
                        }
                        DiscreteHairlineProgressBar(
                            progress = resolved.progressFraction,
                            palette = palette,
                            height = 2.dp
                        )
                    }
                }
            }
        }
    }
}
