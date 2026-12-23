package com.zainaxes.tafarrus.widgets.engine.glance

import android.content.Context
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetManager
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
import com.zainaxes.tafarrus.widgets.core.theme.WidgetThemeResolver
import com.zainaxes.tafarrus.widgets.data.db.WidgetDatabaseProvider
import com.zainaxes.tafarrus.widgets.data.repository.CreatorWidgetRepository

/**
 * P3.3 Creator Latest Drop (4x2). Multi-instance per-creator tracker.
 */
class CreatorLatestGlanceWidget : GlanceAppWidget() {
    override val sizeMode: SizeMode = SizeMode.Exact

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val appWidgetId = GlanceAppWidgetManager(context).getAppWidgetId(id)
        val repo = CreatorWidgetRepository(WidgetDatabaseProvider.get(context))
        val binding = repo.getBinding(appWidgetId)
        val palette = WidgetThemeResolver.resolve(context, binding?.themeOverride)

        provideContent {
            val route = if (binding != null) {
                WidgetRoute.CreatorRelease(binding.creatorId, binding.latestItemId)
            } else {
                WidgetRoute.Home
            }
            val openAction = actionStartActivity(
                WidgetIntentFactory.createMainActivityIntent(context, route)
            )

            MonochromeWidgetSurface(
                palette = palette,
                modifier = GlanceModifier.fillMaxSize(),
                onClick = openAction
            ) {
                if (binding == null) {
                    Row(
                        modifier = GlanceModifier
                            .fillMaxSize()
                            .padding(16.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        SolarIcon(
                            resId = R.drawable.ic_solar_linear_bell,
                            contentDescription = "Creator",
                            tintColor = palette.inkSecondaryColor,
                            size = 18.dp
                        )
                        Spacer(modifier = GlanceModifier.width(10.dp))
                        Text(
                            text = "Select creator",
                            style = TextStyle(
                                color = ColorProvider(palette.inkPrimaryColor),
                                fontSize = 14.sp,
                                fontWeight = FontWeight.SemiBold
                            )
                        )
                    }
                } else {
                    val contentType = binding.latestItemType?.replaceFirstChar { it.uppercase() } ?: "Release"
                    val dateLabel = binding.latestPublishedAtEpochMs?.let {
                        WidgetFormatters.formatShortDate(it)
                    }.orEmpty()

                    Column(modifier = GlanceModifier.fillMaxSize()) {
                        Row(
                            modifier = GlanceModifier
                                .fillMaxWidth()
                                .padding(horizontal = 16.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = binding.creatorName,
                                style = TextStyle(
                                    color = ColorProvider(palette.inkPrimaryColor),
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold
                                ),
                                maxLines = 1,
                                modifier = GlanceModifier.defaultWeight()
                            )
                            Spacer(modifier = GlanceModifier.width(8.dp))
                            Text(
                                text = contentType,
                                style = TextStyle(
                                    color = ColorProvider(palette.inkMutedColor),
                                    fontSize = 11.sp
                                ),
                                maxLines = 1
                            )
                        }
                        HairlineRuleHorizontal(palette)
                        Column(
                            modifier = GlanceModifier
                                .fillMaxWidth()
                                .defaultWeight()
                                .padding(horizontal = 16.dp, vertical = 12.dp),
                            verticalArrangement = Alignment.CenterVertically
                        ) {
                            Text(
                                text = binding.latestTitle ?: "No recent drop",
                                style = TextStyle(
                                    color = if (binding.latestTitle != null) {
                                        ColorProvider(palette.inkPrimaryColor)
                                    } else {
                                        ColorProvider(palette.inkMutedColor)
                                    },
                                    fontSize = 15.sp,
                                    fontWeight = FontWeight.Bold
                                ),
                                maxLines = 2
                            )
                            if (dateLabel.isNotBlank()) {
                                Spacer(modifier = GlanceModifier.height(4.dp))
                                Text(
                                    text = dateLabel,
                                    style = TextStyle(
                                        color = ColorProvider(palette.inkMutedColor),
                                        fontSize = 11.sp
                                    ),
                                    maxLines = 1
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}
