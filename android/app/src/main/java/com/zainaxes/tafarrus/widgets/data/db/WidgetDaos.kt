package com.zainaxes.tafarrus.widgets.data.db

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Transaction
import androidx.room.Upsert

@Dao
interface TasbihPresetDao {
    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertPresetsIgnore(presets: List<TasbihPresetEntity>)

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertPresetIgnore(preset: TasbihPresetEntity)

    @Query("SELECT * FROM tasbih_presets ORDER BY sort_order ASC, created_at_epoch_ms ASC")
    suspend fun getAllPresets(): List<TasbihPresetEntity>

    @Query("SELECT * FROM tasbih_presets WHERE id = :id LIMIT 1")
    suspend fun getPresetById(id: String): TasbihPresetEntity?
}

@Dao
interface TasbihBindingDao {
    @Query("SELECT * FROM tasbih_widget_bindings WHERE app_widget_id = :appWidgetId ORDER BY slot_index ASC")
    suspend fun getBindingsForWidget(appWidgetId: Int): List<TasbihWidgetBindingEntity>

    @Query("SELECT * FROM tasbih_widget_bindings WHERE app_widget_id = :appWidgetId AND slot_index = :slotIndex LIMIT 1")
    suspend fun getBinding(appWidgetId: Int, slotIndex: Int): TasbihWidgetBindingEntity?

    @Query("SELECT DISTINCT app_widget_id FROM tasbih_widget_bindings WHERE widget_kind = :kind")
    suspend fun getWidgetIdsByKind(kind: String): List<Int>

    @Upsert
    suspend fun upsertBinding(binding: TasbihWidgetBindingEntity)

    @Upsert
    suspend fun upsertBindings(bindings: List<TasbihWidgetBindingEntity>)

    @Query("DELETE FROM tasbih_widget_bindings WHERE app_widget_id = :appWidgetId")
    suspend fun deleteBindingsForWidget(appWidgetId: Int)

    @Query("DELETE FROM tasbih_widget_bindings WHERE app_widget_id IN (:appWidgetIds)")
    suspend fun deleteBindingsForWidgets(appWidgetIds: List<Int>)

    @Transaction
    suspend fun remapWidgetId(oldId: Int, newId: Int) {
        val existing = getBindingsForWidget(oldId)
        if (existing.isEmpty()) return
        deleteBindingsForWidget(oldId)
        upsertBindings(existing.map { it.copy(appWidgetId = newId) })
    }
}

@Dao
interface TasbihDailyHistoryDao {
    @Query("SELECT * FROM tasbih_daily_history WHERE preset_id = :presetId AND local_date_iso = :localDateIso LIMIT 1")
    suspend fun getEntry(presetId: String, localDateIso: String): TasbihDailyHistoryEntity?

    @Upsert
    suspend fun upsertEntry(entry: TasbihDailyHistoryEntity)

    @Query("SELECT COALESCE(SUM(total_taps), 0) FROM tasbih_daily_history WHERE local_date_iso = :localDateIso")
    suspend fun getTotalTapsForDate(localDateIso: String): Long

    @Query(
        "SELECT local_date_iso, COALESCE(SUM(total_taps), 0) AS total_taps " +
            "FROM tasbih_daily_history " +
            "WHERE local_date_iso >= :fromDateIso " +
            "GROUP BY local_date_iso " +
            "ORDER BY local_date_iso DESC"
    )
    suspend fun getDailyTapSummariesSince(fromDateIso: String): List<DailyTapSummary>

    @Query("SELECT * FROM tasbih_daily_history ORDER BY local_date_iso DESC")
    suspend fun getAllHistory(): List<TasbihDailyHistoryEntity>
}

@Dao
interface CreatorWidgetDao {
    @Query("SELECT * FROM creator_widget_bindings WHERE app_widget_id = :appWidgetId LIMIT 1")
    suspend fun getBinding(appWidgetId: Int): CreatorWidgetBindingEntity?

    @Query("SELECT * FROM creator_widget_bindings ORDER BY app_widget_id ASC")
    suspend fun getAllBindings(): List<CreatorWidgetBindingEntity>

    @Upsert
    suspend fun upsertBinding(binding: CreatorWidgetBindingEntity)

    @Query("DELETE FROM creator_widget_bindings WHERE app_widget_id IN (:appWidgetIds)")
    suspend fun deleteBindingsForWidgets(appWidgetIds: List<Int>)

    @Transaction
    suspend fun remapWidgetId(oldId: Int, newId: Int) {
        val existing = getBinding(oldId) ?: return
        deleteBindingsForWidgets(listOf(oldId))
        upsertBinding(existing.copy(appWidgetId = newId))
    }
}

@Dao
interface WidgetSnapshotDao {
    @Query("SELECT * FROM widget_snapshot_cache WHERE widget_key = :widgetKey LIMIT 1")
    suspend fun getSnapshot(widgetKey: String): WidgetSnapshotCacheEntity?

    @Upsert
    suspend fun upsertSnapshot(entity: WidgetSnapshotCacheEntity)

    @Query("DELETE FROM widget_snapshot_cache WHERE widget_key = :widgetKey")
    suspend fun deleteSnapshot(widgetKey: String)
}
