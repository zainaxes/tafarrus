package com.zainaxes.tafarrus.widgets.engine.glance

import android.content.Context
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalSize
import androidx.glance.action.ActionParameters
import androidx.glance.action.actionParametersOf
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetManager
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
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextAlign
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import com.zainaxes.tafarrus.R
import com.zainaxes.tafarrus.widgets.core.routing.WidgetIntentFactory
import com.zainaxes.tafarrus.widgets.core.routing.WidgetRoute
import com.zainaxes.tafarrus.widgets.core.theme.NastaliqTextRenderer
import com.zainaxes.tafarrus.widgets.core.theme.WidgetThemeResolver
import com.zainaxes.tafarrus.widgets.data.db.WidgetDatabaseProvider
import com.zainaxes.tafarrus.widgets.data.prefs.ExcerptSourceMode
import com.zainaxes.tafarrus.widgets.data.prefs.WidgetPreferencesStore
import com.zainaxes.tafarrus.widgets.data.repository.WidgetSnapshotRepository
import com.zainaxes.tafarrus.widgets.domain.WidgetSnapshotAssembler

private val PARAM_EXCERPT_WIDGET_ID = ActionParameters.Key<Int>("excerpt_widget_id")

/**
 * P1.4 Daily Excerpt Card (4x2 and 4x4 pure typographic canvas with cycle button).
 */
class DailyExcerptGlanceWidget : GlanceAppWidget() {
    override val sizeMode: SizeMode = SizeMode.Exact

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val appWidgetId = GlanceAppWidgetManager(context).getAppWidgetId(id)
        val prefs = WidgetPreferencesStore(context)
        val themeOverride = prefs.getThemeOverride(appWidgetId)
        val sourceMode = prefs.getExcerptSource(appWidgetId)
        val offset = prefs.getExcerptOffset(appWidgetId)

        val repo = WidgetSnapshotRepository(WidgetDatabaseProvider.get(context))
        val pool = if (sourceMode == ExcerptSourceMode.SAVED) {
            repo.getSavedExcerptPool().items.ifEmpty { repo.getDailyExcerpt().items }
        } else {
            repo.getDailyExcerpt().items
        }.ifEmpty { WidgetSnapshotAssembler.DEFAULT_EXCERPTS }

        val activeItem = pool[(offset + repo.getDailyExcerpt().activeIndex) % pool.size]
        val palette = WidgetThemeResolver.resolve(context, themeOverride)
        val nastaliqBitmap = if (activeItem.script.equals("UR", ignoreCase = true)) {
            NastaliqTextRenderer.render(
                context = context,
                text = activeItem.text,
                maxWidthDp = 264,
                textSizeSp = 15f,
                inkColor = palette.inkPrimary,
                maxLines = 4,
                centered = true
            )
        } else {
            null
        }

        val route = when (activeItem.deepLinkType) {
            "saved_item" -> if (!activeItem.targetId.isNullOrBlank()) {
                WidgetRoute.SavedItem(activeItem.targetId, "excerpt")
            } else {
                WidgetRoute.SavedLibrary
            }
            "reader" -> if (!activeItem.targetId.isNullOrBlank()) {
                WidgetRoute.Reader(activeItem.targetId)
            } else {
                WidgetRoute.ReadingCenter
            }
            else -> WidgetRoute.ReadingCenter
        }

        provideContent {
            val isTall = LocalSize.current.height >= 200.dp
            val openAction = actionStartActivity(
                WidgetIntentFactory.createMainActivityIntent(context, route)
            )
            val cycleAction = actionRunCallback<CycleExcerptCallback>(
                actionParametersOf(PARAM_EXCERPT_WIDGET_ID to appWidgetId)
            )

            MonochromeWidgetSurface(
                palette = palette,
                modifier = GlanceModifier.fillMaxSize(),
                onClick = openAction
            ) {
                Column(
                    modifier = GlanceModifier
                        .fillMaxSize()
                        .padding(horizontal = 16.dp, vertical = 14.dp),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Row(
                        modifier = GlanceModifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = if (sourceMode == ExcerptSourceMode.SAVED) "SAVED" else "EXCERPT",
                            style = TextStyle(
                                color = ColorProvider(palette.inkMutedColor),
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Medium
                            ),
                            modifier = GlanceModifier.defaultWeight()
                        )
                        SolarIconButton(
                            resId = R.drawable.ic_solar_linear_restart,
                            contentDescription = "Next excerpt",
                            tintColor = palette.inkSecondaryColor,
                            iconSize = 16.dp,
                            hitPadding = 4.dp,
                            onClick = cycleAction
                        )
                    }

                    Spacer(modifier = GlanceModifier.defaultWeight())

                    if (nastaliqBitmap != null && !nastaliqBitmap.isRecycled) {
                        Image(
                            provider = ImageProvider(nastaliqBitmap),
                            contentDescription = activeItem.sourceTitle,
                            contentScale = ContentScale.Fit,
                            modifier = GlanceModifier.fillMaxWidth()
                        )
                    } else {
                        Text(
                            text = activeItem.text,
                            style = TextStyle(
                                color = ColorProvider(palette.inkPrimaryColor),
                                fontSize = if (isTall) 18.sp else 14.sp,
                                fontWeight = FontWeight.Normal,
                                textAlign = TextAlign.Center
                            ),
                            maxLines = if (isTall) 7 else 3
                        )
                    }

                    Spacer(modifier = GlanceModifier.height(10.dp))
                    Box(modifier = GlanceModifier.width(24.dp)) {
                        HairlineRuleHorizontal(palette)
                    }
                    Spacer(modifier = GlanceModifier.height(8.dp))

                    Text(
                        text = listOf(activeItem.sourceTitle, activeItem.author)
                            .filter { it.isNotBlank() }
                            .joinToString(" · "),
                        style = TextStyle(
                            color = ColorProvider(palette.inkMutedColor),
                            fontSize = 11.sp,
                            textAlign = TextAlign.Center
                        ),
                        maxLines = 1
                    )

                    Spacer(modifier = GlanceModifier.defaultWeight())
                }
            }
        }
    }
}

class CycleExcerptCallback : ActionCallback {
    constructor()

    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) {
        val widgetId = parameters[PARAM_EXCERPT_WIDGET_ID] ?: return
        WidgetPreferencesStore(context).advanceExcerptOffset(widgetId)
        DailyExcerptGlanceWidget().update(context, glanceId)
    }
}
