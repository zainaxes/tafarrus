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
        surface = 0xFFFAFAFA.toInt(),
        surfaceAlt = 0xFFF2F2F2.toInt(),
        inkPrimary = 0xFF0A0A0A.toInt(),
        inkSecondary = 0xFF5C5C5C.toInt(),
        inkMuted = 0xFF8A8A8A.toInt(),
        rule = 0x240A0A0A,
        progressTrack = 0x1F0A0A0A,
        progressFill = 0xFF0A0A0A.toInt(),
        surfaceDrawableRes = R.drawable.widget_surface_light,
        progressDrawableRes = R.drawable.widget_progress_light
    )

    val Dark = WidgetPalette(
        isDark = true,
        surface = 0xFF0A0A0A.toInt(),
        surfaceAlt = 0xFF111111.toInt(),
        inkPrimary = 0xFFFAFAFA.toInt(),
        inkSecondary = 0xFFA8A8A8.toInt(),
        inkMuted = 0xFF737373.toInt(),
        rule = 0x24FAFAFA,
        progressTrack = 0x1FFAFAFA,
        progressFill = 0xFFFAFAFA.toInt(),
        surfaceDrawableRes = R.drawable.widget_surface_dark,
        progressDrawableRes = R.drawable.widget_progress_dark
    )

    fun isSystemDark(context: Context): Boolean {
        val mode = context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK
        return mode == Configuration.UI_MODE_NIGHT_YES
    }
}
