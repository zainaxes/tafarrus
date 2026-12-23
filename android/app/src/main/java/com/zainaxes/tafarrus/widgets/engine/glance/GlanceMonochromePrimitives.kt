package com.zainaxes.tafarrus.widgets.engine.glance

import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.glance.ColorFilter
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.action.Action
import androidx.glance.action.clickable
import androidx.glance.background
import androidx.glance.layout.Box
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxHeight
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.unit.ColorProvider
import com.zainaxes.tafarrus.widgets.core.theme.WidgetPalette

@Composable
fun MonochromeWidgetSurface(
    palette: WidgetPalette,
    modifier: GlanceModifier = GlanceModifier,
    onClick: Action? = null,
    content: @Composable () -> Unit
) {
    val clickableMod = if (onClick != null) modifier.clickable(onClick) else modifier
    Box(
        modifier = clickableMod
            .background(ImageProvider(palette.surfaceDrawableRes))
    ) {
        content()
    }
}

@Composable
fun HairlineRuleHorizontal(palette: WidgetPalette, modifier: GlanceModifier = GlanceModifier) {
    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(1.dp)
            .background(ColorProvider(palette.ruleColor))
    ) {}
}

@Composable
fun HairlineRuleVertical(palette: WidgetPalette, modifier: GlanceModifier = GlanceModifier) {
    Box(
        modifier = modifier
            .width(1.dp)
            .fillMaxHeight()
            .background(ColorProvider(palette.ruleColor))
    ) {}
}

/**
 * Flat square-ended hairline progress rule (1.5dp to 2dp). Never rounded pill tracks.
 */
@Composable
fun HairlineProgressBar(
    progress: Float,
    palette: WidgetPalette,
    height: Dp = 2.dp,
    modifier: GlanceModifier = GlanceModifier
) {
    val clamped = progress.coerceIn(0f, 1f)
    val fillSteps = (clamped * 100f).toInt().coerceIn(0, 100)
    val trackSteps = 100 - fillSteps

    Row(
        modifier = modifier
            .fillMaxWidth()
            .height(height)
            .background(ColorProvider(palette.progressTrackColor))
    ) {
        if (fillSteps > 0) {
            Box(
                modifier = GlanceModifier
                    .defaultWeight()
                    .fillMaxHeight()
                    .background(ColorProvider(palette.progressFillColor))
            ) {}
        }
        if (trackSteps > 0) {
            Spacer(
                modifier = GlanceModifier
                    .defaultWeight()
                    .fillMaxHeight()
            )
        }
    }
}

/**
 * Integer-bucketed flat progress bar (Glance lacks weighted floats; uses 12 crisp discrete steps).
 */
@Composable
fun DiscreteHairlineProgressBar(
    progress: Float,
    palette: WidgetPalette,
    height: Dp = 2.dp,
    modifier: GlanceModifier = GlanceModifier
) {
    val buckets = 12
    val filled = kotlin.math.round(progress.coerceIn(0f, 1f) * buckets).toInt().coerceIn(0, buckets)
    Row(
        modifier = modifier
            .fillMaxWidth()
            .height(height)
            .background(ColorProvider(palette.progressTrackColor))
    ) {
        for (i in 0 until buckets) {
            Box(
                modifier = GlanceModifier
                    .defaultWeight()
                    .fillMaxHeight()
                    .background(
                        ColorProvider(
                            if (i < filled) palette.progressFillColor else palette.progressTrackColor
                        )
                    )
            ) {}
        }
    }
}

@Composable
fun SolarIcon(
    resId: Int,
    contentDescription: String,
    tintColor: androidx.compose.ui.graphics.Color,
    size: Dp = 20.dp,
    modifier: GlanceModifier = GlanceModifier
) {
    Image(
        provider = ImageProvider(resId),
        contentDescription = contentDescription,
        colorFilter = ColorFilter.tint(ColorProvider(tintColor)),
        modifier = modifier.size(size)
    )
}

@Composable
fun SolarIconButton(
    resId: Int,
    contentDescription: String,
    tintColor: androidx.compose.ui.graphics.Color,
    onClick: Action,
    iconSize: Dp = 20.dp,
    hitPadding: Dp = 6.dp
) {
    Box(
        modifier = GlanceModifier
            .clickable(onClick)
            .padding(hitPadding)
    ) {
        SolarIcon(
            resId = resId,
            contentDescription = contentDescription,
            tintColor = tintColor,
            size = iconSize
        )
    }
}
