package com.zainaxes.tafarrus.widgets.engine.glance

import android.content.Context
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.LocalSize
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.provideContent
import androidx.glance.layout.Alignment
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxHeight
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import com.zainaxes.tafarrus.R
import com.zainaxes.tafarrus.widgets.core.routing.WidgetIntentFactory
import com.zainaxes.tafarrus.widgets.core.routing.WidgetRoute
import com.zainaxes.tafarrus.widgets.core.theme.WidgetThemeOverride
import com.zainaxes.tafarrus.widgets.core.theme.WidgetThemeResolver

private data class DockItem(
    val label: String,
    val iconRes: Int,
    val route: WidgetRoute
)

/**
 * P1.5 Quick Launch Dock (4x1 five unboxed Solar actions or 2x2 four primary actions).
 * Every shortcut emits a distinct Intent.data URI (taffarus://feature/<path>) and unique requestCode.
 */
class QuickLaunchGlanceWidget : GlanceAppWidget() {
    override val sizeMode: SizeMode = SizeMode.Exact

    private val compactItems = listOf(
        DockItem("Quran", R.drawable.ic_widget_quran, WidgetRoute.Quran),
        DockItem("Hadith", R.drawable.ic_solar_linear_book_2, WidgetRoute.Hadith),
        DockItem("Search", R.drawable.ic_solar_linear_magnifer, WidgetRoute.Search(focus = true)),
        DockItem("Library", R.drawable.ic_solar_linear_bookmark, WidgetRoute.SavedLibrary)
    )

    private val wideItems = listOf(
        DockItem("Quran", R.drawable.ic_widget_quran, WidgetRoute.Quran),
        DockItem("Hadith", R.drawable.ic_solar_linear_book_2, WidgetRoute.Hadith),
        DockItem("Search", R.drawable.ic_solar_linear_magnifer, WidgetRoute.Search(focus = true)),
        DockItem("Clips", R.drawable.ic_solar_linear_video_frame_play_vertical, WidgetRoute.ClipsFeed()),
        DockItem("Library", R.drawable.ic_solar_linear_bookmark, WidgetRoute.SavedLibrary)
    )

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val palette = WidgetThemeResolver.resolve(context, WidgetThemeOverride.SYSTEM)

        provideContent {
            val size = LocalSize.current
            val isWide = size.width >= 210.dp
            val showLabels = size.height >= 52.dp

            MonochromeWidgetSurface(palette = palette, modifier = GlanceModifier.fillMaxSize()) {
                if (isWide) {
                    Row(
                        modifier = GlanceModifier
                            .fillMaxSize()
                            .padding(horizontal = 4.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        wideItems.forEachIndexed { index, item ->
                            if (index > 0) {
                                HairlineRuleVertical(
                                    palette = palette,
                                    modifier = GlanceModifier.padding(vertical = 12.dp)
                                )
                            }
                            DockCell(
                                context = context,
                                item = item,
                                palette = palette,
                                showLabel = showLabels,
                                modifier = GlanceModifier.defaultWeight().fillMaxHeight()
                            )
                        }
                    }
                } else {
                    Column(modifier = GlanceModifier.fillMaxSize()) {
                        Row(modifier = GlanceModifier.defaultWeight()) {
                            DockCell(
                                context = context,
                                item = compactItems[0],
                                palette = palette,
                                showLabel = showLabels,
                                modifier = GlanceModifier.defaultWeight().fillMaxHeight()
                            )
                            HairlineRuleVertical(palette)
                            DockCell(
                                context = context,
                                item = compactItems[1],
                                palette = palette,
                                showLabel = showLabels,
                                modifier = GlanceModifier.defaultWeight().fillMaxHeight()
                            )
                        }
                        HairlineRuleHorizontal(palette)
                        Row(modifier = GlanceModifier.defaultWeight()) {
                            DockCell(
                                context = context,
                                item = compactItems[2],
                                palette = palette,
                                showLabel = showLabels,
                                modifier = GlanceModifier.defaultWeight().fillMaxHeight()
                            )
                            HairlineRuleVertical(palette)
                            DockCell(
                                context = context,
                                item = compactItems[3],
                                palette = palette,
                                showLabel = showLabels,
                                modifier = GlanceModifier.defaultWeight().fillMaxHeight()
                            )
                        }
                    }
                }
            }
        }
    }

    @androidx.compose.runtime.Composable
    private fun DockCell(
        context: Context,
        item: DockItem,
        palette: com.zainaxes.tafarrus.widgets.core.theme.WidgetPalette,
        showLabel: Boolean,
        modifier: GlanceModifier
    ) {
        // Unique Intent.data URI + identifier per shortcut avoids Android PendingIntent reuse
        val action = actionStartActivity(
            WidgetIntentFactory.createMainActivityIntent(context, item.route)
        )
        Column(
            modifier = modifier.clickable(action),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalAlignment = Alignment.CenterVertically
        ) {
            SolarIcon(
                resId = item.iconRes,
                contentDescription = item.label,
                tintColor = palette.inkPrimaryColor,
                size = 20.dp
            )
            if (showLabel) {
                Spacer(modifier = GlanceModifier.height(4.dp))
                Text(
                    text = item.label,
                    style = TextStyle(
                        color = ColorProvider(palette.inkMutedColor),
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Medium
                    ),
                    maxLines = 1
                )
            }
        }
    }
}
