package com.zainaxes.tafarrus.widgets.data.prefs

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map

private val Context.widgetPrefsDataStore: DataStore<Preferences> by preferencesDataStore(
    name = "taffarus_widget_prefs"
)

enum class ExcerptSourceMode(val storageValue: String) {
    CURATED("CURATED"),
    SAVED("SAVED");

    companion object {
        fun fromStorage(raw: String?): ExcerptSourceMode {
            return entries.firstOrNull { it.storageValue.equals(raw, ignoreCase = true) } ?: CURATED
        }
    }
}

class WidgetPreferencesStore(private val context: Context) {
    private val appContext = context.applicationContext

    private fun themeKey(widgetId: Int) = stringPreferencesKey("theme_$widgetId")
    private fun excerptSourceKey(widgetId: Int) = stringPreferencesKey("excerpt_source_$widgetId")
    private fun excerptOffsetKey(widgetId: Int) = stringPreferencesKey("excerpt_offset_$widgetId")

    suspend fun getThemeOverride(appWidgetId: Int): String {
        return appContext.widgetPrefsDataStore.data
            .map { it[themeKey(appWidgetId)] ?: "SYSTEM" }
            .first()
    }

    suspend fun setThemeOverride(appWidgetId: Int, themeOverride: String) {
        appContext.widgetPrefsDataStore.edit { prefs ->
            prefs[themeKey(appWidgetId)] = themeOverride
        }
    }

    suspend fun getExcerptSource(appWidgetId: Int): ExcerptSourceMode {
        val raw = appContext.widgetPrefsDataStore.data
            .map { it[excerptSourceKey(appWidgetId)] }
            .first()
        return ExcerptSourceMode.fromStorage(raw)
    }

    suspend fun setExcerptSource(appWidgetId: Int, source: ExcerptSourceMode) {
        appContext.widgetPrefsDataStore.edit { prefs ->
            prefs[excerptSourceKey(appWidgetId)] = source.storageValue
        }
    }

    suspend fun getExcerptOffset(appWidgetId: Int): Int {
        val raw = appContext.widgetPrefsDataStore.data
            .map { it[excerptOffsetKey(appWidgetId)] }
            .first()
        return raw?.toIntOrNull()?.coerceAtLeast(0) ?: 0
    }

    suspend fun advanceExcerptOffset(appWidgetId: Int): Int {
        var next = 0
        appContext.widgetPrefsDataStore.edit { prefs ->
            val current = prefs[excerptOffsetKey(appWidgetId)]?.toIntOrNull()?.coerceAtLeast(0) ?: 0
            next = current + 1
            prefs[excerptOffsetKey(appWidgetId)] = next.toString()
        }
        return next
    }

    suspend fun clearWidgetKeys(appWidgetIds: IntArray) {
        if (appWidgetIds.isEmpty()) return
        appContext.widgetPrefsDataStore.edit { prefs ->
            for (id in appWidgetIds) {
                prefs.remove(themeKey(id))
                prefs.remove(excerptSourceKey(id))
                prefs.remove(excerptOffsetKey(id))
            }
        }
    }

    suspend fun remapWidgetIds(oldIds: IntArray, newIds: IntArray) {
        val count = minOf(oldIds.size, newIds.size)
        if (count == 0) return
        appContext.widgetPrefsDataStore.edit { prefs ->
            for (i in 0 until count) {
                val oldId = oldIds[i]
                val newId = newIds[i]
                prefs[themeKey(oldId)]?.let {
                    prefs[themeKey(newId)] = it
                    prefs.remove(themeKey(oldId))
                }
                prefs[excerptSourceKey(oldId)]?.let {
                    prefs[excerptSourceKey(newId)] = it
                    prefs.remove(excerptSourceKey(oldId))
                }
                prefs[excerptOffsetKey(oldId)]?.let {
                    prefs[excerptOffsetKey(newId)] = it
                    prefs.remove(excerptOffsetKey(oldId))
                }
            }
        }
    }
}
