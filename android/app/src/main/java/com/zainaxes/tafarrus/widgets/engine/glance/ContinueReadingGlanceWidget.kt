package com.zainaxes.tafarrus.widgets.engine.glance

import android.content.Context
import android.graphics.Bitmap
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalSize
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.provideContent
import androidx.glance.background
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
import com.zainaxes.tafarrus.R
import com.zainaxes.tafarrus.widgets.core.routing.WidgetIntentFactory
import com.zainaxes.tafarrus.widgets.core.routing.WidgetRoute
import com.zainaxes.tafarrus.widgets.core.theme.NastaliqTextRenderer
import com.zainaxes.tafarrus.widgets.core.theme.WidgetBitmapDownsampler
import com.zainaxes.tafarrus.widgets.core.theme.WidgetPalette
import com.zainaxes.tafarrus.widgets.core.theme.WidgetThemeOverride
import com.zainaxes.tafarrus.widgets.core.theme.WidgetThemeResolver
import com.zainaxes.tafarrus.widgets.data.db.WidgetDatabaseProvider
import com.zainaxes.tafarrus.widgets.data.repository.WidgetSnapshotRepository

/**
 * P1.3 Continue Reading (2x2 compact and 4x2 wide).
 * Displays the real active cover artwork for the exact Quran, Hadith book, Fiqh, or library book
 * currently being read (downsampled safely <= 240px and cached), with clean monochrome fallback.
 */
class ContinueReadingGlanceWidget : GlanceAppWidget() {
    override val sizeMode: SizeMode = SizeMode.Exact

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val repo = WidgetSnapshotRepository(WidgetDatabaseProvider.get(context))
        val snapshot = repo.getContinueReading()
        val palette = WidgetThemeResolver.resolve(context, WidgetThemeOverride.SYSTEM)
        val hasBook = !snapshot.bookId.isNullOrBlank() && snapshot.bookTitle.isNotBlank()

        val resolvedCoverUrl = snapshot.coverUrl.ifBlank {
            defaultCoverForModule(snapshot.moduleId, snapshot.bookId)
        }
        val coverBitmap = if (hasBook && resolvedCoverUrl.isNotBlank()) {
            WidgetBitmapDownsampler.loadRoundedCoverThumbnail(resolvedCoverUrl, targetPx = 240, cornerRadiusRatio = 0.14f)
        } else {
            null
        }

        val nastaliqBitmap = if (hasBook && snapshot.isUrduNastaliq && snapshot.excerptText.isNotBlank()) {
            NastaliqTextRenderer.render(
                context = context,
                text = snapshot.excerptText,
                maxWidthDp = 190,
                textSizeSp = 13f,
                inkColor = palette.inkSecondary,
                maxLines = 2,
                centered = false
            )
        } else {
            null
        }

        provideContent {
            val isWide = LocalSize.current.width >= 230.dp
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
            } else if (snapshot.pageCurrent > 0) {
                "p. ${snapshot.pageCurrent}"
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
                            size = 22.dp
                        )
                        Spacer(modifier = GlanceModifier.height(8.dp))
                        Text(
                            text = "Start reading",
                            style = TextStyle(
                                color = ColorProvider(palette.inkPrimaryColor),
                                fontSize = 14.sp,
                                fontWeight = FontWeight.Bold
                            ),
                            maxLines = 1
                        )
                        Spacer(modifier = GlanceModifier.height(2.dp))
                        Text(
                            text = "Open Quran, Hadith, or books",
                            style = TextStyle(
                                color = ColorProvider(palette.inkMutedColor),
                                fontSize = 11.sp
                            ),
                            maxLines = 1
                        )
                    }
                } else if (isWide) {
                    Column(modifier = GlanceModifier.fillMaxSize()) {
                        Row(
                            modifier = GlanceModifier
                                .fillMaxWidth()
                                .defaultWeight()
                                .padding(horizontal = 14.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            CoverThumbnail(
                                bitmap = coverBitmap,
                                palette = palette,
                                width = 56.dp,
                                height = 74.dp,
                                contentDescription = snapshot.bookTitle
                            )
                            Spacer(modifier = GlanceModifier.width(12.dp))
                            Column(modifier = GlanceModifier.defaultWeight()) {
                                Row(
                                    modifier = GlanceModifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text(
                                        text = snapshot.moduleLabel.ifBlank { "Reading" },
                                        style = TextStyle(
                                            color = ColorProvider(palette.inkMutedColor),
                                            fontSize = 10.sp,
                                            fontWeight = FontWeight.Medium
                                        ),
                                        maxLines = 1,
                                        modifier = GlanceModifier.defaultWeight()
                                    )
                                    Text(
                                        text = statText,
                                        style = TextStyle(
                                            color = ColorProvider(palette.inkMutedColor),
                                            fontSize = 10.sp
                                        ),
                                        maxLines = 1
                                    )
                                }
                                Spacer(modifier = GlanceModifier.height(3.dp))
                                Text(
                                    text = snapshot.bookTitle,
                                    style = TextStyle(
                                        color = ColorProvider(palette.inkPrimaryColor),
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.Bold
                                    ),
                                    maxLines = 1
                                )
                                Spacer(modifier = GlanceModifier.height(4.dp))
                                if (nastaliqBitmap != null && !nastaliqBitmap.isRecycled) {
                                    Image(
                                        provider = ImageProvider(nastaliqBitmap),
                                        contentDescription = "Excerpt",
                                        contentScale = ContentScale.Fit,
                                        modifier = GlanceModifier.fillMaxWidth()
                                    )
                                } else {
                                    Text(
                                        text = snapshot.excerptText.ifBlank { "Tap to continue reading" },
                                        style = TextStyle(
                                            color = ColorProvider(palette.inkSecondaryColor),
                                            fontSize = 12.sp
                                        ),
                                        maxLines = 2
                                    )
                                }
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
                                .padding(12.dp)
                        ) {
                            Row(
                                modifier = GlanceModifier.fillMaxWidth(),
                                verticalAlignment = Alignment.Top
                            ) {
                                CoverThumbnail(
                                    bitmap = coverBitmap,
                                    palette = palette,
                                    width = 40.dp,
                                    height = 52.dp,
                                    contentDescription = snapshot.bookTitle
                                )
                                Spacer(modifier = GlanceModifier.defaultWeight())
                                Text(
                                    text = statText,
                                    style = TextStyle(
                                        color = ColorProvider(palette.inkMutedColor),
                                        fontSize = 10.sp,
                                        fontWeight = FontWeight.Medium
                                    ),
                                    maxLines = 1
                                )
                            }
                            Spacer(modifier = GlanceModifier.defaultWeight())
                            Text(
                                text = snapshot.bookTitle,
                                style = TextStyle(
                                    color = ColorProvider(palette.inkPrimaryColor),
                                    fontSize = 13.sp,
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
                                        fontSize = 10.sp
                                    ),
                                    maxLines = 1
                                )
                            }
                        }
                        DiscreteHairlineProgressBar(progress = progressFraction, palette = palette, height = 2.dp)
                    }
                }
            }
        }
    }

    @androidx.compose.runtime.Composable
    private fun CoverThumbnail(
        bitmap: Bitmap?,
        palette: WidgetPalette,
        width: Dp,
        height: Dp,
        contentDescription: String
    ) {
        if (bitmap != null && !bitmap.isRecycled) {
            Image(
                provider = ImageProvider(bitmap),
                contentDescription = contentDescription,
                contentScale = ContentScale.Crop,
                modifier = GlanceModifier.width(width).height(height)
            )
        } else {
            Box(
                modifier = GlanceModifier
                    .width(width)
                    .height(height)
                    .background(ColorProvider(palette.surfaceAltColor)),
                contentAlignment = Alignment.Center
            ) {
                SolarIcon(
                    resId = R.drawable.ic_solar_linear_book_2,
                    contentDescription = contentDescription,
                    tintColor = palette.inkSecondaryColor,
                    size = 20.dp
                )
            }
        }
    }

    private fun defaultCoverForModule(moduleId: String?, bookId: String?): String {
        val mod = moduleId?.trim()?.lowercase().orEmpty()
        val id = bookId?.trim()?.lowercase().orEmpty()
        return when (mod) {
            "quran" -> "/images/tadabbur-covers/quran-shareef.webp?v=2"
            "ahadith", "hadith" -> when {
                id.contains("bukhari") -> "/images/tadabbur-covers/sahih-bukhari.webp?v=2"
                id.contains("muslim") -> "/images/tadabbur-covers/sahih-muslim.webp?v=2"
                id.contains("dawud") || id.contains("daud") -> "/images/tadabbur-covers/sunan-abi-dawud.webp?v=2"
                id.contains("tirmidhi") -> "/images/tadabbur-covers/jami-tirmidhi.webp?v=2"
                id.contains("nasai") -> "/images/tadabbur-covers/sunan-nasai.webp?v=2"
                id.contains("majah") -> "/images/tadabbur-covers/sunan-ibn-majah.webp?v=2"
                else -> "/images/tadabbur-covers/ahadith.webp?v=2"
            }
            "fiqh" -> "/images/tadabbur-covers/fiqh-masail.webp?v=2"
            "ibadah" -> "/images/tadabbur-covers/ibadah.webp?v=2"
            "names" -> "/images/tadabbur-covers/names.webp?v=2"
            "books" -> "/images/tadabbur-covers/books.webp?v=2"
            else -> ""
        }
    }
}
