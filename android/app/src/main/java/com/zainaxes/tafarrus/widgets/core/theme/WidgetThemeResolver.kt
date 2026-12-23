package com.zainaxes.tafarrus.widgets.core.theme

import android.content.Context

object WidgetThemeResolver {
    fun resolve(context: Context, override: WidgetThemeOverride): WidgetPalette {
        val useDark = when (override) {
            WidgetThemeOverride.LIGHT -> false
            WidgetThemeOverride.DARK -> true
            WidgetThemeOverride.SYSTEM -> WidgetColors.isSystemDark(context)
        }
        return if (useDark) WidgetColors.Dark else WidgetColors.Light
    }

    fun resolve(context: Context, overrideRaw: String?): WidgetPalette {
        return resolve(context, WidgetThemeOverride.fromStorage(overrideRaw))
    }
}
