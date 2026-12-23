package com.zainaxes.tafarrus.widgets.engine.glance

import android.content.Context
import android.content.Intent
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalSize
import androidx.glance.action.ActionParameters
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.action.ActionCallback
import androidx.glance.appwidget.action.actionRunCallback
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.provideContent
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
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
import com.zainaxes.tafarrus.LawaihMediaActionReceiver
import com.zainaxes.tafarrus.LawaihMediaService
import com.zainaxes.tafarrus.R
import com.zainaxes.tafarrus.widgets.core.routing.WidgetIntentFactory
import com.zainaxes.tafarrus.widgets.core.routing.WidgetRoute
import com.zainaxes.tafarrus.widgets.core.theme.WidgetBitmapDownsampler
import com.zainaxes.tafarrus.widgets.core.theme.WidgetThemeOverride
import com.zainaxes.tafarrus.widgets.core.theme.WidgetThemeResolver
import com.zainaxes.tafarrus.widgets.data.db.WidgetDatabaseProvider
import com.zainaxes.tafarrus.widgets.data.repository.WidgetSnapshotRepository

/**
 * P1.2 Now Playing & Quick Resume (4x1 compact strip and 4x2 expanded deck).
 */
class NowPlayingGlanceWidget : GlanceAppWidget() {
    override val sizeMode: SizeMode = SizeMode.Exact

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val repo = WidgetSnapshotRepository(WidgetDatabaseProvider.get(context))
        val snapshot = repo.getNowPlaying()
        val palette = WidgetThemeResolver.resolve(context, WidgetThemeOverride.SYSTEM)
        val art = if (snapshot.coverUrl.isNotBlank()) {
            WidgetBitmapDownsampler.loadMonochromeThumbnail(snapshot.coverUrl, 160)
        } else {
            null
        }

        provideContent {
            val size: DpSize = LocalSize.current
            val isExpanded = size.height >= 96.dp
            val hasMedia = snapshot.title.isNotBlank()
            val openAction = actionStartActivity(
                WidgetIntentFactory.createMainActivityIntent(
                    context,
                    WidgetRoute.AudioPlayer(snapshot.trackId)
                )
            )
            val progress = if (snapshot.durationMs > 0L) {
                (snapshot.positionMs.toFloat() / snapshot.durationMs.toFloat()).coerceIn(0f, 1f)
            } else {
                0f
            }

            MonochromeWidgetSurface(palette = palette, modifier = GlanceModifier.fillMaxSize()) {
                if (!hasMedia) {
                    Row(
                        modifier = GlanceModifier
                            .fillMaxSize()
                            .clickable(openAction)
                            .padding(horizontal = 16.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        SolarIcon(
                            resId = R.drawable.ic_solar_linear_headphones_round,
                            contentDescription = "Audio",
                            tintColor = palette.inkSecondaryColor,
                            size = 20.dp
                        )
                        Spacer(modifier = GlanceModifier.width(12.dp))
                        Text(
                            text = "No recent audio",
                            style = TextStyle(
                                color = ColorProvider(palette.inkSecondaryColor),
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Medium
                            ),
                            maxLines = 1
                        )
                    }
                } else if (isExpanded) {
                    Column(modifier = GlanceModifier.fillMaxSize()) {
                        Row(
                            modifier = GlanceModifier
                                .fillMaxWidth()
                                .defaultWeight()
                                .clickable(openAction)
                                .padding(horizontal = 16.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            ArtworkView(art, palette, 56.dp)
                            Spacer(modifier = GlanceModifier.width(12.dp))
                            Column(modifier = GlanceModifier.defaultWeight()) {
                                Text(
                                    text = if (snapshot.isPlaying) "Playing" else "Resume",
                                    style = TextStyle(
                                        color = ColorProvider(palette.inkMutedColor),
                                        fontSize = 10.sp,
                                        fontWeight = FontWeight.Medium
                                    ),
                                    maxLines = 1
                                )
                                Spacer(modifier = GlanceModifier.height(2.dp))
                                Text(
                                    text = snapshot.title,
                                    style = TextStyle(
                                        color = ColorProvider(palette.inkPrimaryColor),
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.Bold
                                    ),
                                    maxLines = 2
                                )
                                Spacer(modifier = GlanceModifier.height(2.dp))
                                Text(
                                    text = listOf(snapshot.speaker, snapshot.sourceLabel)
                                        .filter { it.isNotBlank() }
                                        .joinToString(" · "),
                                    style = TextStyle(
                                        color = ColorProvider(palette.inkSecondaryColor),
                                        fontSize = 11.sp
                                    ),
                                    maxLines = 1
                                )
                            }
                        }

                        HairlineRuleHorizontal(palette)

                        Row(
                            modifier = GlanceModifier
                                .fillMaxWidth()
                                .height(44.dp)
                                .padding(horizontal = 24.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Box(
                                modifier = GlanceModifier.defaultWeight(),
                                contentAlignment = Alignment.Center
                            ) {
                                SolarIconButton(
                                    resId = R.drawable.ic_solar_linear_rewind_15_back,
                                    contentDescription = "Back 15s",
                                    tintColor = palette.inkSecondaryColor,
                                    onClick = actionRunCallback<MediaPrev15Callback>()
                                )
                            }
                            Box(
                                modifier = GlanceModifier.defaultWeight(),
                                contentAlignment = Alignment.Center
                            ) {
                                SolarIconButton(
                                    resId = if (snapshot.isPlaying) R.drawable.ic_solar_bold_pause else R.drawable.ic_solar_linear_play,
                                    contentDescription = if (snapshot.isPlaying) "Pause" else "Play",
                                    tintColor = palette.inkPrimaryColor,
                                    iconSize = 22.dp,
                                    onClick = actionRunCallback<MediaPlayPauseCallback>()
                                )
                            }
                            Box(
                                modifier = GlanceModifier.defaultWeight(),
                                contentAlignment = Alignment.Center
                            ) {
                                SolarIconButton(
                                    resId = R.drawable.ic_solar_linear_rewind_15_forward,
                                    contentDescription = "Forward 15s",
                                    tintColor = palette.inkSecondaryColor,
                                    onClick = actionRunCallback<MediaForward15Callback>()
                                )
                            }
                        }

                        DiscreteHairlineProgressBar(progress = progress, palette = palette, height = 2.dp)
                    }
                } else {
                    Column(modifier = GlanceModifier.fillMaxSize()) {
                        Row(
                            modifier = GlanceModifier
                                .fillMaxWidth()
                                .defaultWeight()
                                .padding(horizontal = 12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Row(
                                modifier = GlanceModifier
                                    .defaultWeight()
                                    .clickable(openAction),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                ArtworkView(art, palette, 40.dp)
                                Spacer(modifier = GlanceModifier.width(10.dp))
                                Column(modifier = GlanceModifier.defaultWeight()) {
                                    Text(
                                        text = snapshot.title,
                                        style = TextStyle(
                                            color = ColorProvider(palette.inkPrimaryColor),
                                            fontSize = 13.sp,
                                            fontWeight = FontWeight.Bold
                                        ),
                                        maxLines = 1
                                    )
                                    Text(
                                        text = if (snapshot.isPlaying) {
                                            snapshot.speaker.ifBlank { "Taffarus" }
                                        } else {
                                            "Resume · ${snapshot.speaker.ifBlank { "Taffarus" }}"
                                        },
                                        style = TextStyle(
                                            color = ColorProvider(palette.inkSecondaryColor),
                                            fontSize = 11.sp
                                        ),
                                        maxLines = 1
                                    )
                                }
                            }
                            Spacer(modifier = GlanceModifier.width(8.dp))
                            SolarIconButton(
                                resId = if (snapshot.isPlaying) R.drawable.ic_solar_bold_pause else R.drawable.ic_solar_linear_play,
                                contentDescription = if (snapshot.isPlaying) "Pause" else "Play",
                                tintColor = palette.inkPrimaryColor,
                                onClick = actionRunCallback<MediaPlayPauseCallback>()
                            )
                            SolarIconButton(
                                resId = R.drawable.ic_solar_linear_rewind_15_forward,
                                contentDescription = "Forward 15s",
                                tintColor = palette.inkSecondaryColor,
                                onClick = actionRunCallback<MediaForward15Callback>()
                            )
                        }
                        DiscreteHairlineProgressBar(progress = progress, palette = palette, height = 2.dp)
                    }
                }
            }
        }
    }

    @androidx.compose.runtime.Composable
    private fun ArtworkView(
        art: android.graphics.Bitmap?,
        palette: com.zainaxes.tafarrus.widgets.core.theme.WidgetPalette,
        size: androidx.compose.ui.unit.Dp
    ) {
        if (art != null && !art.isRecycled) {
            Image(
                provider = ImageProvider(art),
                contentDescription = "Cover",
                contentScale = ContentScale.Crop,
                modifier = GlanceModifier.size(size)
            )
        } else {
            Box(
                modifier = GlanceModifier.size(size),
                contentAlignment = Alignment.Center
            ) {
                SolarIcon(
                    resId = R.drawable.ic_solar_linear_headphones_round,
                    contentDescription = "Audio",
                    tintColor = palette.inkSecondaryColor,
                    size = 20.dp
                )
            }
        }
    }
}

class MediaPlayPauseCallback : ActionCallback {
    constructor()

    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) {
        val intent = Intent(context, LawaihMediaActionReceiver::class.java).apply {
            action = LawaihMediaService.ACTION_PLAY_PAUSE
            `package` = context.packageName
        }
        context.sendBroadcast(intent)
    }
}

class MediaPrev15Callback : ActionCallback {
    constructor()

    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) {
        val intent = Intent(context, LawaihMediaActionReceiver::class.java).apply {
            action = LawaihMediaService.ACTION_PREV
            `package` = context.packageName
        }
        context.sendBroadcast(intent)
    }
}

class MediaForward15Callback : ActionCallback {
    constructor()

    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) {
        val intent = Intent(context, LawaihMediaActionReceiver::class.java).apply {
            action = LawaihMediaService.ACTION_NEXT
            `package` = context.packageName
        }
        context.sendBroadcast(intent)
    }
}
