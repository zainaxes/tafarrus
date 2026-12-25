package com.zainaxes.tafarrus.widgets.engine.glance

import android.content.Context
import android.graphics.Bitmap
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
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
import com.zainaxes.tafarrus.widgets.data.repository.WidgetSnapshotRepository

/**
 * P2.2 Universal Saved Feed (4x4 scrollable list). Displays real rounded cover thumbnails
 * safely downsampled to keep RemoteViews Binder payloads small.
 */
class SavedFeedGlanceWidget : GlanceAppWidget() {
    override val sizeMode: SizeMode = SizeMode.Exact

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val repo = WidgetSnapshotRepository(WidgetDatabaseProvider.get(context))
        val snapshot = repo.getSavedFeed()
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
            val openLibrary = actionStartActivity(
                WidgetIntentFactory.createMainActivityIntent(context, WidgetRoute.SavedLibrary)
            )
            MonochromeWidgetSurface(palette = palette, modifier = GlanceModifier.fillMaxSize()) {
                Column(modifier = GlanceModifier.fillMaxSize()) {
                    Row(
                        modifier = GlanceModifier
                            .fillMaxWidth()
                            .clickable(openLibrary)
                            .padding(horizontal = 16.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "Saved",
                            style = TextStyle(
                                color = ColorProvider(palette.inkPrimaryColor),
                                fontSize = 14.sp,
                                fontWeight = FontWeight.Bold
                            ),
                            modifier = GlanceModifier.defaultWeight()
                        )
                        Text(
                            text = countDisplay,
                            style = TextStyle(
                                color = ColorProvider(palette.inkMutedColor),
                                fontSize = 12.sp
                            )
                        )
                    }
                    HairlineRuleHorizontal(palette)

                    if (visibleItems.isEmpty()) {
                        Column(
                            modifier = GlanceModifier
                                .fillMaxSize()
                                .clickable(openLibrary)
                                .padding(16.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            SolarIcon(
                                resId = R.drawable.ic_solar_linear_bookmark,
                                contentDescription = "Saved",
                                tintColor = palette.inkSecondaryColor,
                                size = 20.dp
                            )
                            Spacer(modifier = GlanceModifier.height(6.dp))
                            Text(
                                text = "Nothing saved yet",
                                style = TextStyle(
                                    color = ColorProvider(palette.inkPrimaryColor),
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.Medium
                                )
                            )
                            Spacer(modifier = GlanceModifier.height(2.dp))
                            Text(
                                text = "Tap to browse library",
                                style = TextStyle(
                                    color = ColorProvider(palette.inkMutedColor),
                                    fontSize = 11.sp
                                )
                            )
                        }
                    } else {
                        LazyColumn(
                            modifier = GlanceModifier.fillMaxSize()
                        ) {
                            itemsIndexed(visibleItems) { index, item ->
                                val itemAction = actionStartActivity(
                                    WidgetIntentFactory.createMainActivityIntent(
                                        context,
                                        WidgetRoute.SavedItem(item.id, item.type)
                                    )
                                )
                                val thumb = coverMap[item.id]
                                Column(modifier = GlanceModifier.fillMaxWidth()) {
                                    if (index > 0) {
                                        HairlineRuleHorizontal(
                                            palette = palette,
                                            modifier = GlanceModifier.padding(horizontal = 16.dp)
                                        )
                                    }
                                    Row(
                                        modifier = GlanceModifier
                                            .fillMaxWidth()
                                            .clickable(itemAction)
                                            .padding(horizontal = 16.dp, vertical = 10.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        if (thumb != null && !thumb.isRecycled) {
                                            Image(
                                                provider = ImageProvider(thumb),
                                                contentDescription = item.title,
                                                contentScale = ContentScale.Crop,
                                                modifier = GlanceModifier.size(32.dp)
                                            )
                                        } else {
                                            SolarIcon(
                                                resId = typeIconRes(item.type),
                                                contentDescription = item.type,
                                                tintColor = palette.inkSecondaryColor,
                                                size = 20.dp
                                            )
                                        }
                                        Spacer(modifier = GlanceModifier.width(12.dp))
                                        Column(modifier = GlanceModifier.defaultWeight()) {
                                            Text(
                                                text = item.title,
                                                style = TextStyle(
                                                    color = ColorProvider(palette.inkPrimaryColor),
                                                    fontSize = 13.sp,
                                                    fontWeight = FontWeight.Medium
                                                ),
                                                maxLines = 1
                                            )
                                            if (item.meta.isNotBlank()) {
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
                        }
                    }
                }
            }
        }
    }

    private fun typeIconRes(type: String): Int = when (type.lowercase()) {
        "audio", "track" -> R.drawable.ic_solar_linear_headphones_round
        "video", "clip" -> R.drawable.ic_solar_linear_video_frame_play_vertical
        "book", "reading" -> R.drawable.ic_solar_linear_book_2
        else -> R.drawable.ic_solar_linear_document_text
    }
}
