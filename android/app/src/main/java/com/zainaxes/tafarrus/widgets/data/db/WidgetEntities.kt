package com.zainaxes.tafarrus.widgets.data.db

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
import androidx.room.PrimaryKey

@Entity(tableName = "tasbih_presets")
data class TasbihPresetEntity(
    @PrimaryKey
    @ColumnInfo(name = "id")
    val id: String,
    @ColumnInfo(name = "arabic_text")
    val arabicText: String,
    @ColumnInfo(name = "urdu_text")
    val urduText: String?,
    @ColumnInfo(name = "transliteration")
    val transliteration: String?,
    @ColumnInfo(name = "english_label")
    val englishLabel: String,
    @ColumnInfo(name = "default_target")
    val defaultTarget: Int,
    @ColumnInfo(name = "is_custom")
    val isCustom: Boolean,
    @ColumnInfo(name = "sort_order")
    val sortOrder: Int,
    @ColumnInfo(name = "created_at_epoch_ms")
    val createdAtEpochMs: Long
)

@Entity(
    tableName = "tasbih_widget_bindings",
    primaryKeys = ["app_widget_id", "slot_index"],
    foreignKeys = [
        ForeignKey(
            entity = TasbihPresetEntity::class,
            parentColumns = ["id"],
            childColumns = ["preset_id"],
            onDelete = ForeignKey.RESTRICT
        )
    ],
    indices = [
        Index(value = ["app_widget_id"]),
        Index(value = ["preset_id"])
    ]
)
data class TasbihWidgetBindingEntity(
    @ColumnInfo(name = "app_widget_id")
    val appWidgetId: Int,
    @ColumnInfo(name = "slot_index")
    val slotIndex: Int,
    @ColumnInfo(name = "widget_kind")
    val widgetKind: String,
    @ColumnInfo(name = "preset_id")
    val presetId: String,
    @ColumnInfo(name = "target")
    val target: Int,
    @ColumnInfo(name = "count")
    val count: Int,
    @ColumnInfo(name = "cycles")
    val cycles: Int,
    @ColumnInfo(name = "loop_enabled")
    val loopEnabled: Boolean,
    @ColumnInfo(name = "haptics_enabled")
    val hapticsEnabled: Boolean,
    @ColumnInfo(name = "theme_override")
    val themeOverride: String,
    @ColumnInfo(name = "script_mode")
    val scriptMode: String,
    @ColumnInfo(name = "reset_state")
    val resetState: String,
    @ColumnInfo(name = "undo_count")
    val undoCount: Int,
    @ColumnInfo(name = "undo_cycles")
    val undoCycles: Int,
    @ColumnInfo(name = "undo_expires_at_epoch_ms")
    val undoExpiresAtEpochMs: Long,
    @ColumnInfo(name = "updated_at_epoch_ms")
    val updatedAtEpochMs: Long
)

@Entity(
    tableName = "tasbih_daily_history",
    primaryKeys = ["preset_id", "local_date_iso"],
    indices = [
        Index(value = ["local_date_iso"])
    ]
)
data class TasbihDailyHistoryEntity(
    @ColumnInfo(name = "preset_id")
    val presetId: String,
    @ColumnInfo(name = "local_date_iso")
    val localDateIso: String,
    @ColumnInfo(name = "total_taps")
    val totalTaps: Long,
    @ColumnInfo(name = "completed_cycles")
    val completedCycles: Long,
    @ColumnInfo(name = "updated_at_epoch_ms")
    val updatedAtEpochMs: Long
)

@Entity(tableName = "creator_widget_bindings")
data class CreatorWidgetBindingEntity(
    @PrimaryKey
    @ColumnInfo(name = "app_widget_id")
    val appWidgetId: Int,
    @ColumnInfo(name = "creator_id")
    val creatorId: String,
    @ColumnInfo(name = "creator_name")
    val creatorName: String,
    @ColumnInfo(name = "theme_override")
    val themeOverride: String,
    @ColumnInfo(name = "latest_item_id")
    val latestItemId: String?,
    @ColumnInfo(name = "latest_item_type")
    val latestItemType: String?,
    @ColumnInfo(name = "latest_title")
    val latestTitle: String?,
    @ColumnInfo(name = "latest_published_at_epoch_ms")
    val latestPublishedAtEpochMs: Long?,
    @ColumnInfo(name = "synced_at_epoch_ms")
    val syncedAtEpochMs: Long
)

@Entity(tableName = "widget_snapshot_cache")
data class WidgetSnapshotCacheEntity(
    @PrimaryKey
    @ColumnInfo(name = "widget_key")
    val widgetKey: String,
    @ColumnInfo(name = "payload_json")
    val payloadJson: String,
    @ColumnInfo(name = "updated_at_epoch_ms")
    val updatedAtEpochMs: Long
)

data class DailyTapSummary(
    @ColumnInfo(name = "local_date_iso")
    val localDateIso: String,
    @ColumnInfo(name = "total_taps")
    val totalTaps: Long
)
