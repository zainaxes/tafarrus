package com.zainaxes.tafarrus.widgets.engine.glance

import android.content.Context
import android.graphics.Bitmap
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalSize
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.lazy.LazyColumn
import androidx.glance.appwidget.lazy.itemsIndexed
import androidx.glance.appwidget.provideContent
import androidx.glance.layout.Alignment
import androidx.glance.layout.Column
import androidx.glance.layout.ContentScale
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import com.zainaxes.tafarrus.R
import com.zainaxes.tafarrus.widgets.core.format.WidgetFormatters
import com.zainaxes.tafarrus.widgets.core.routing.WidgetIntentFactory
import com.zainaxes.tafarrus.widgets.core.routing.WidgetRoute
import com.zainaxes.tafarrus.widgets.core.theme.WidgetBitmapDownsampler
import com.zainaxes.tafarrus.widgets.core.theme.WidgetThemeOverride
import com.zainaxes.tafarrus.widgets.core.theme.WidgetThemeResolver
import com.zainaxes.tafarrus.widgets.data.db.WidgetDatabaseProvider
import com.zainaxes.tafarrus.widgets.data.model.OfflineItem
import com.zainaxes.tafarrus.widgets.data.repository.WidgetSnapshotRepository

/**
 * P3.1 Offline Library & Downloads (4x2 top items, 4x4 full scrollable list) with real cover thumbnails.
 */
class OfflineLibraryGlanceWidget : GlanceAppWidget() {
    override val sizeMode: SizeMode = SizeMode.Exact

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val repo = WidgetSnapshotRepository(WidgetDatabaseProvider.get(context))
        val snapshot = repo.getOfflineLibrary()
        val palette = WidgetThemeResolver.resolve(context, WidgetThemeOverride.SYSTEM)
        val countDisplay = WidgetFormatters.formatGroupedCount(
            maxOf(snapshot.totalCount, snapshot.items.size).toLong()
        )
        val visibleItems = snapshot.items.take(24)
        val coverMap: Map<String, Bitmap> = buildMap {
            visibleItems.forEach { item ->
                if (item.coverUrl.isNotBlank()) {
                    WidgetBitmapDownsampler.loadRoundedCoverThumbnail(
                        item.coverUrl,
                        targetPx = 96,
                        cornerRadiusRatio = 0.16f
                    )?.let { bmp -> put(item.id, bmp) }
                }
            }
        }

        provideContent {
            val isTall = LocalSize.current.height >= 200.dp
            val openOffline = actionStartActivity(
                WidgetIntentFactory.createMainActivityIntent(context, WidgetRoute.OfflineLibrary)
            )

            MonochromeWidgetSurface(palette = palette, modifier = GlanceModifier.fillMaxSize()) {
                Column(modifier = GlanceModifier.fillMaxSize()) {
                    Row(
                        modifier = GlanceModifier
                            .fillMaxWidth()
                            .clickable(openOffline)
                            .padding(horizontal = 16.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        SolarIcon(
                            resId = R.drawable.ic_solar_linear_folder_check,
                            contentDescription = "Offline",
                            tintColor = palette.inkSecondaryColor,
                            size = 16.dp
                        )
                        Spacer(modifier = GlanceModifier.width(8.dp))
                        Text(
                            text = "Offline",
                            style = TextStyle(
                                color = ColorProvider(palette.inkPrimaryColor),
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Bold
                            ),
                            modifier = GlanceModifier.defaultWeight()
                        )
                        Text(
                            text = countDisplay,
                            style = TextStyle(
                                color = ColorProvider(palette.inkMutedColor),
                                fontSize = 11.sp
                            )
                        )
                    }
                    HairlineRuleHorizontal(palette)

                    if (visibleItems.isEmpty()) {
                        Column(
                            modifier = GlanceModifier
                                .fillMaxSize()
                                .clickable(openOffline)
                                .padding(16.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            SolarIcon(
                                resId = R.drawable.ic_solar_linear_download_minimalistic,
                                contentDescription = "Downloads",
                                tintColor = palette.inkSecondaryColor,
                                size = 20.dp
                            )
                            Spacer(modifier = GlanceModifier.height(6.dp))
                            Text(
                                text = "No downloads yet",
                                style = TextStyle(
                                    color = ColorProvider(palette.inkPrimaryColor),
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.Medium
                                )
                            )
                            Spacer(modifier = GlanceModifier.height(2.dp))
                            Text(
                                text = "Save audio or books for offline use",
                                style = TextStyle(
                                    color = ColorProvider(palette.inkMutedColor),
                                    fontSize = 11.sp
                                )
                            )
                        }
                    } else if (isTall) {
                        LazyColumn(modifier = GlanceModifier.fillMaxSize()) {
                            itemsIndexed(visibleItems) { index, item ->
                                OfflineRow(context, item, coverMap[item.id], index > 0, palette)
                            }
                        }
                    } else {
                        Column(modifier = GlanceModifier.fillMaxSize()) {
                            visibleItems.take(3).forEachIndexed { index, item ->
                                OfflineRow(context, item, coverMap[item.id], index > 0, palette)
                            }
                        }
                    }
                }
            }
        }
    }

    @androidx.compose.runtime.Composable
    private fun OfflineRow(
        context: Context,
        item: OfflineItem,
        thumb: Bitmap?,
        showRule: Boolean,
        palette: com.zainaxes.tafarrus.widgets.core.theme.WidgetPalette
    ) {
        val route = if (item.type.equals("book", ignoreCase = true) || item.type.equals("reading", ignoreCase = true)) {
            WidgetRoute.Reader(bookId = item.id)
        } else {
            WidgetRoute.AudioPlayer(trackId = item.id)
        }
        val rowAction = actionStartActivity(
            WidgetIntentFactory.createMainActivityIntent(context, route)
        )
        Column(modifier = GlanceModifier.fillMaxWidth()) {
            if (showRule) {
                HairlineRuleHorizontal(
                    palette = palette,
                    modifier = GlanceModifier.padding(horizontal = 16.dp)
                )
            }
            Row(
                modifier = GlanceModifier
                    .fillMaxWidth()
                    .clickable(rowAction)
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                if (thumb != null && !thumb.isRecycled) {
                    Image(
                        provider = ImageProvider(thumb),
                        contentDescription = item.title,
                        contentScale = ContentScale.Crop,
                        modifier = GlanceModifier.size(28.dp)
                    )
                } else {
                    SolarIcon(
                        resId = if (item.type.equals("book", ignoreCase = true) || item.type.equals("reading", ignoreCase = true)) {
                            R.drawable.ic_solar_linear_book_2
                        } else {
                            R.drawable.ic_solar_linear_headphones_round
                        },
                        contentDescription = item.type,
                        tintColor = palette.inkSecondaryColor,
                        size = 18.dp
                    )
                }
                Spacer(modifier = GlanceModifier.width(10.dp))
                Text(
                    text = item.title,
                    style = TextStyle(
                        color = ColorProvider(palette.inkPrimaryColor),
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Medium
                    ),
                    maxLines = 1,
                    modifier = GlanceModifier.defaultWeight()
                )
                if (item.meta.isNotBlank()) {
                    Spacer(modifier = GlanceModifier.width(8.dp))
                    Text(
                        text = item.meta,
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
