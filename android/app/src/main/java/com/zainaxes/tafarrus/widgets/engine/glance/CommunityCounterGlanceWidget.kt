package com.zainaxes.tafarrus.widgets.engine.glance

import android.content.Context
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.LocalSize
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

/**
 * P2.3 Community Counter (2x1 and 2x2). Zero status dots, zero live pips, pure typography.
 */
class CommunityCounterGlanceWidget : GlanceAppWidget() {
    override val sizeMode: SizeMode = SizeMode.Exact

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val repo = WidgetSnapshotRepository(WidgetDatabaseProvider.get(context))
        val snapshot = repo.getCommunityCounter()
        val palette = WidgetThemeResolver.resolve(context, WidgetThemeOverride.SYSTEM)
        val formattedCount = if (snapshot.count > 0L) {
            WidgetFormatters.formatGroupedCount(snapshot.count)
        } else {
            "—"
        }
        val updatedLabel = if (snapshot.updatedAtEpochMs > 0L) {
            "Updated ${WidgetFormatters.formatClockTime(snapshot.updatedAtEpochMs)}"
        } else {
            "Offline"
        }

        provideContent {
            val isTall = LocalSize.current.height >= 96.dp
            val openAction = actionStartActivity(
                WidgetIntentFactory.createMainActivityIntent(context, WidgetRoute.Community)
            )
            MonochromeWidgetSurface(
                palette = palette,
                modifier = GlanceModifier.fillMaxSize(),
                onClick = openAction
            ) {
                if (isTall) {
                    Column(
                        modifier = GlanceModifier
                            .fillMaxSize()
                            .padding(14.dp)
                    ) {
                        Row(
                            modifier = GlanceModifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            SolarIcon(
                                resId = R.drawable.ic_solar_linear_users_group_two_rounded,
                                contentDescription = "Community",
                                tintColor = palette.inkSecondaryColor,
                                size = 16.dp
                            )
                            Spacer(modifier = GlanceModifier.width(6.dp))
                            Text(
                                text = snapshot.label.ifBlank { "Active now" },
                                style = TextStyle(
                                    color = ColorProvider(palette.inkMutedColor),
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Medium
                                ),
                                maxLines = 1
                            )
                        }
                        Spacer(modifier = GlanceModifier.defaultWeight())
                        Text(
                            text = formattedCount,
                            style = TextStyle(
                                color = ColorProvider(palette.inkPrimaryColor),
                                fontSize = 30.sp,
                                fontWeight = FontWeight.Bold
                            ),
                            maxLines = 1
                        )
                        Spacer(modifier = GlanceModifier.height(10.dp))
                        HairlineRuleHorizontal(palette)
                        Spacer(modifier = GlanceModifier.height(6.dp))
                        Text(
                            text = updatedLabel,
                            style = TextStyle(
                                color = ColorProvider(palette.inkMutedColor),
                                fontSize = 10.sp
                            ),
                            maxLines = 1
                        )
                    }
                } else {
                    Row(
                        modifier = GlanceModifier
                            .fillMaxSize()
                            .padding(horizontal = 14.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = GlanceModifier.defaultWeight()) {
                            Text(
                                text = formattedCount,
                                style = TextStyle(
                                    color = ColorProvider(palette.inkPrimaryColor),
                                    fontSize = 22.sp,
                                    fontWeight = FontWeight.Bold
                                ),
                                maxLines = 1
                            )
                            Text(
                                text = snapshot.label.ifBlank { "Active now" },
                                style = TextStyle(
                                    color = ColorProvider(palette.inkMutedColor),
                                    fontSize = 10.sp
                                ),
                                maxLines = 1
                            )
                        }
                        SolarIcon(
                            resId = R.drawable.ic_solar_linear_users_group_two_rounded,
                            contentDescription = "Community",
                            tintColor = palette.inkSecondaryColor,
                            size = 18.dp
                        )
                    }
                }
            }
        }
    }
}
