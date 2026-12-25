package com.zainaxes.tafarrus.widgets.core.theme

import android.content.Context
import android.content.res.Configuration
import androidx.annotation.ColorInt
import androidx.compose.ui.graphics.Color
import com.zainaxes.tafarrus.R

enum class WidgetThemeOverride(val storageValue: String) {
    SYSTEM("SYSTEM"),
    LIGHT("LIGHT"),
    DARK("DARK");

    companion object {
        fun fromStorage(raw: String?): WidgetThemeOverride {
            return entries.firstOrNull { it.storageValue.equals(raw, ignoreCase = true) } ?: SYSTEM
        }
    }
}

data class WidgetPalette(
    val isDark: Boolean,
    @ColorInt val surface: Int,
    @ColorInt val surfaceAlt: Int,
    @ColorInt val inkPrimary: Int,
    @ColorInt val inkSecondary: Int,
    @ColorInt val inkMuted: Int,
    @ColorInt val rule: Int,
    @ColorInt val progressTrack: Int,
    @ColorInt val progressFill: Int,
    val surfaceDrawableRes: Int,
    val progressDrawableRes: Int
) {
    val surfaceColor: Color get() = Color(surface)
    val surfaceAltColor: Color get() = Color(surfaceAlt)
    val inkPrimaryColor: Color get() = Color(inkPrimary)
    val inkSecondaryColor: Color get() = Color(inkSecondary)
    val inkMutedColor: Color get() = Color(inkMuted)
    val ruleColor: Color get() = Color(rule)
    val progressTrackColor: Color get() = Color(progressTrack)
    val progressFillColor: Color get() = Color(progressFill)
}

object WidgetColors {
    val Light = WidgetPalette(
        isDark = false,
        surface = 0xFFF2F2F0.toInt(),
        surfaceAlt = 0xFFE6E6E3.toInt(),
        inkPrimary = 0xFF141416.toInt(),
        inkSecondary = 0xFF56565A.toInt(),
        inkMuted = 0xFF7E7E84.toInt(),
        rule = 0x1F141416,
        progressTrack = 0x1A141416,
        progressFill = 0xFF1C1C1F.toInt(),
        surfaceDrawableRes = R.drawable.widget_surface_light,
        progressDrawableRes = R.drawable.widget_progress_light
    )

    val Dark = WidgetPalette(
        isDark = true,
        surface = 0xFF111113.toInt(),
        surfaceAlt = 0xFF1A1A1E.toInt(),
        inkPrimary = 0xFFE6E6E6.toInt(),
        inkSecondary = 0xFFA4A4AA.toInt(),
        inkMuted = 0xFF74747A.toInt(),
        rule = 0x24E6E6E6,
        progressTrack = 0x1FE6E6E6,
        progressFill = 0xFFE6E6E6.toInt(),
        surfaceDrawableRes = R.drawable.widget_surface_dark,
        progressDrawableRes = R.drawable.widget_progress_dark
    )

    fun isSystemDark(context: Context): Boolean {
        val mode = context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK
        return mode == Configuration.UI_MODE_NIGHT_YES
    }
}
