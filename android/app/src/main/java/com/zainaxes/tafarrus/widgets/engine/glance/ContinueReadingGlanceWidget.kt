package com.zainaxes.tafarrus.widgets.engine.glance

import android.content.Context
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
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import com.zainaxes.tafarrus.R
import com.zainaxes.tafarrus.widgets.core.routing.WidgetIntentFactory
import com.zainaxes.tafarrus.widgets.core.routing.WidgetRoute
import com.zainaxes.tafarrus.widgets.core.theme.NastaliqTextRenderer
import com.zainaxes.tafarrus.widgets.core.theme.WidgetThemeOverride
import com.zainaxes.tafarrus.widgets.core.theme.WidgetThemeResolver
import com.zainaxes.tafarrus.widgets.data.db.WidgetDatabaseProvider
import com.zainaxes.tafarrus.widgets.data.repository.WidgetSnapshotRepository

/**
 * P1.3 Continue Reading (2x2 compact and 4x2 with excerpt preview and Urdu Nastaliq safety).
 */
class ContinueReadingGlanceWidget : GlanceAppWidget() {
    override val sizeMode: SizeMode = SizeMode.Exact

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val repo = WidgetSnapshotRepository(WidgetDatabaseProvider.get(context))
        val snapshot = repo.getContinueReading()
        val palette = WidgetThemeResolver.resolve(context, WidgetThemeOverride.SYSTEM)
        val hasBook = !snapshot.bookId.isNullOrBlank() && snapshot.bookTitle.isNotBlank()
        val nastaliqBitmap = if (hasBook && snapshot.isUrduNastaliq && snapshot.excerptText.isNotBlank()) {
            NastaliqTextRenderer.render(
                context = context,
                text = snapshot.excerptText,
                maxWidthDp = 260,
                textSizeSp = 13f,
                inkColor = palette.inkSecondary,
                maxLines = 2,
                centered = false
            )
        } else {
            null
        }

        provideContent {
            val isWide = LocalSize.current.width >= 240.dp
            val route = if (hasBook) {
                WidgetRoute.Reader(
                    bookId = snapshot.bookId!!,
                    moduleId = snapshot.moduleId,
                    offset = snapshot.scrollOffset
                )
            } else {
                WidgetRoute.ReadingCenter
            }
            val openAction = actionStartActivity(
                WidgetIntentFactory.createMainActivityIntent(context, route)
            )
            val progressFraction = when {
                snapshot.pageTotal > 0 -> snapshot.pageCurrent.toFloat() / snapshot.pageTotal.toFloat()
                else -> snapshot.progressPercent / 100f
            }.coerceIn(0f, 1f)
            val statText = if (snapshot.pageTotal > 0) {
                "p. ${snapshot.pageCurrent} of ${snapshot.pageTotal}"
            } else {
                "${snapshot.progressPercent.coerceIn(0, 100)}%"
            }

            MonochromeWidgetSurface(
                palette = palette,
                modifier = GlanceModifier.fillMaxSize(),
                onClick = openAction
            ) {
                if (!hasBook) {
                    Column(
                        modifier = GlanceModifier
                            .fillMaxSize()
                            .padding(16.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalAlignment = Alignment.Start
                    ) {
                        SolarIcon(
                            resId = R.drawable.ic_solar_linear_book_2,
                            contentDescription = "Reading",
                            tintColor = palette.inkSecondaryColor,
                            size = 20.dp
                        )
                        Spacer(modifier = GlanceModifier.height(8.dp))
                        Text(
                            text = "Start reading",
                            style = TextStyle(
                                color = ColorProvider(palette.inkPrimaryColor),
                                fontSize = 14.sp,
                                fontWeight = FontWeight.SemiBold
                            ),
                            maxLines = 1
                        )
                    }
                } else if (isWide) {
                    Column(modifier = GlanceModifier.fillMaxSize()) {
                        Row(
                            modifier = GlanceModifier
                                .fillMaxWidth()
                                .padding(horizontal = 16.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = snapshot.bookTitle,
                                style = TextStyle(
                                    color = ColorProvider(palette.inkPrimaryColor),
                                    fontSize = 14.sp,
                                    fontWeight = FontWeight.Bold
                                ),
                                maxLines = 1,
                                modifier = GlanceModifier.defaultWeight()
                            )
                            Spacer(modifier = GlanceModifier.width(12.dp))
                            Text(
                                text = statText,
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
                                .padding(horizontal = 16.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            if (nastaliqBitmap != null && !nastaliqBitmap.isRecycled) {
                                Image(
                                    provider = ImageProvider(nastaliqBitmap),
                                    contentDescription = "Excerpt",
                                    contentScale = ContentScale.Fit,
                                    modifier = GlanceModifier.fillMaxWidth()
                                )
                            } else {
                                Text(
                                    text = snapshot.excerptText.ifBlank { snapshot.moduleLabel },
                                    style = TextStyle(
                                        color = ColorProvider(palette.inkSecondaryColor),
                                        fontSize = 12.sp
                                    ),
                                    maxLines = 2
                                )
                            }
                        }
                        DiscreteHairlineProgressBar(progress = progressFraction, palette = palette, height = 2.dp)
                    }
                } else {
                    Column(modifier = GlanceModifier.fillMaxSize()) {
                        Column(
                            modifier = GlanceModifier
                                .fillMaxWidth()
                                .defaultWeight()
                                .padding(14.dp)
                        ) {
                            SolarIcon(
                                resId = R.drawable.ic_solar_linear_book_2,
                                contentDescription = "Book",
                                tintColor = palette.inkSecondaryColor,
                                size = 18.dp
                            )
                            Spacer(modifier = GlanceModifier.defaultWeight())
                            Text(
                                text = snapshot.bookTitle,
                                style = TextStyle(
                                    color = ColorProvider(palette.inkPrimaryColor),
                                    fontSize = 14.sp,
                                    fontWeight = FontWeight.Bold
                                ),
                                maxLines = 2
                            )
                            if (snapshot.moduleLabel.isNotBlank()) {
                                Spacer(modifier = GlanceModifier.height(2.dp))
                                Text(
                                    text = snapshot.moduleLabel,
                                    style = TextStyle(
                                        color = ColorProvider(palette.inkSecondaryColor),
                                        fontSize = 11.sp
                                    ),
                                    maxLines = 1
                                )
                            }
                            Spacer(modifier = GlanceModifier.height(6.dp))
                            Text(
                                text = statText,
                                style = TextStyle(
                                    color = ColorProvider(palette.inkMutedColor),
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Medium
                                ),
                                maxLines = 1
                            )
                        }
                        DiscreteHairlineProgressBar(progress = progressFraction, palette = palette, height = 2.dp)
                    }
                }
            }
        }
    }
}
