package com.zainaxes.tafarrus.widgets.data.repository

import androidx.room.withTransaction
import com.zainaxes.tafarrus.widgets.core.haptics.HapticEvent
import com.zainaxes.tafarrus.widgets.data.db.TaffarusWidgetDatabase
import com.zainaxes.tafarrus.widgets.data.db.TasbihDailyHistoryEntity
import com.zainaxes.tafarrus.widgets.data.db.TasbihPresetEntity
import com.zainaxes.tafarrus.widgets.data.db.TasbihWidgetBindingEntity
import com.zainaxes.tafarrus.widgets.domain.TasbihAction
import com.zainaxes.tafarrus.widgets.domain.TasbihResetState
import com.zainaxes.tafarrus.widgets.domain.TasbihScriptMode
import com.zainaxes.tafarrus.widgets.domain.TasbihSlotState
import com.zainaxes.tafarrus.widgets.domain.TasbihStateReducer
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.time.Clock
import java.util.concurrent.ConcurrentHashMap

data class TasbihHydratedSlot(
    val binding: TasbihWidgetBindingEntity,
    val preset: TasbihPresetEntity
)

data class TasbihMutationOutcome(
    val slots: List<TasbihHydratedSlot>,
    val hapticEvent: HapticEvent,
    val hapticsEnabled: Boolean,
    val shouldScheduleUndoExpiry: Boolean
)

class TasbihRepository(
    private val database: TaffarusWidgetDatabase,
    private val clock: Clock = Clock.systemDefaultZone(),
    private val reducer: TasbihStateReducer = TasbihStateReducer(clock)
) {
    private val widgetMutexes = ConcurrentHashMap<Int, Mutex>()

    private fun mutexFor(appWidgetId: Int): Mutex =
        widgetMutexes.computeIfAbsent(appWidgetId) { Mutex() }

    suspend fun getAllPresets(): List<TasbihPresetEntity> {
        return database.tasbihPresetDao().getAllPresets()
    }

    suspend fun insertCustomPreset(
        id: String,
        arabicText: String,
        englishLabel: String,
        urduText: String?,
        transliteration: String?,
        defaultTarget: Int
    ): TasbihPresetEntity {
        val entity = TasbihPresetEntity(
            id = id,
            arabicText = arabicText.trim(),
            urduText = urduText?.trim()?.takeIf { it.isNotEmpty() },
            transliteration = transliteration?.trim()?.takeIf { it.isNotEmpty() },
            englishLabel = englishLabel.trim(),
            defaultTarget = defaultTarget.coerceAtLeast(0),
            isCustom = true,
            sortOrder = 100,
            createdAtEpochMs = clock.millis()
        )
        database.tasbihPresetDao().insertPresetIgnore(entity)
        return entity
    }

    suspend fun getOrCreateSlots(appWidgetId: Int, widgetKind: String): List<TasbihHydratedSlot> {
        return mutexFor(appWidgetId).withLock {
            database.withTransaction {
                ensureSlotsLocked(appWidgetId, widgetKind)
            }
        }
    }

    suspend fun applyAction(
        appWidgetId: Int,
        widgetKind: String,
        slotIndex: Int?,
        action: TasbihAction
    ): TasbihMutationOutcome {
        return mutexFor(appWidgetId).withLock {
            database.withTransaction {
                val hydrated = ensureSlotsLocked(appWidgetId, widgetKind)
                val targets = if (slotIndex == null) {
                    hydrated
                } else {
                    hydrated.filter { it.binding.slotIndex == slotIndex }
                        .ifEmpty { listOf(hydrated.first()) }
                }

                var finalHaptic = HapticEvent.NONE
                var hapticsEnabled = false
                var scheduleUndo = false
                val updatedMap = hydrated.associateBy { it.binding.slotIndex }.toMutableMap()

                for (slot in targets) {
                    val result = reducer.reduce(slot.binding.toDomain(), action)
                    val updatedEntity = result.state.toEntity()
                    database.tasbihBindingDao().upsertBinding(updatedEntity)
                    updatedMap[slot.binding.slotIndex] = slot.copy(binding = updatedEntity)

                    if (result.dailyTapDelta != 0L || result.dailyCycleDelta != 0L) {
                        val existingHistory = database.tasbihDailyHistoryDao()
                            .getEntry(slot.binding.presetId, result.localDateIso)
                        val nextHistory = TasbihDailyHistoryEntity(
                            presetId = slot.binding.presetId,
                            localDateIso = result.localDateIso,
                            totalTaps = (existingHistory?.totalTaps ?: 0L) + result.dailyTapDelta,
                            completedCycles = (existingHistory?.completedCycles ?: 0L) + result.dailyCycleDelta,
                            updatedAtEpochMs = result.state.updatedAtEpochMs
                        )
                        database.tasbihDailyHistoryDao().upsertEntry(nextHistory)
                    }

                    if (result.hapticEvent != HapticEvent.NONE) {
                        finalHaptic = result.hapticEvent
                        hapticsEnabled = slot.binding.hapticsEnabled
                    }
                    if (result.shouldScheduleUndoExpiry) {
                        scheduleUndo = true
                    }
                }

                TasbihMutationOutcome(
                    slots = updatedMap.values.sortedBy { it.binding.slotIndex },
                    hapticEvent = finalHaptic,
                    hapticsEnabled = hapticsEnabled,
                    shouldScheduleUndoExpiry = scheduleUndo
                )
            }
        }
    }

    /**
     * Persists config updates while preserving live count and cycles unless the preset changed
     * and the user explicitly requested a counter reset.
     */
    suspend fun saveSingleConfig(
        appWidgetId: Int,
        presetId: String,
        target: Int,
        loopEnabled: Boolean,
        hapticsEnabled: Boolean,
        themeOverride: String,
        scriptMode: String
    ) {
        mutexFor(appWidgetId).withLock {
            database.withTransaction {
                val existing = database.tasbihBindingDao().getBinding(appWidgetId, 0)
                val now = clock.millis()
                val samePreset = existing?.presetId == presetId
                val updated = TasbihWidgetBindingEntity(
                    appWidgetId = appWidgetId,
                    slotIndex = 0,
                    widgetKind = KIND_SINGLE,
                    presetId = presetId,
                    target = target.coerceAtLeast(0),
                    count = if (samePreset) existing?.count ?: 0 else 0,
                    cycles = if (samePreset) existing?.cycles ?: 0 else 0,
                    loopEnabled = loopEnabled,
                    hapticsEnabled = hapticsEnabled,
                    themeOverride = themeOverride,
                    scriptMode = scriptMode,
                    resetState = TasbihResetState.NORMAL.storageValue,
                    undoCount = 0,
                    undoCycles = 0,
                    undoExpiresAtEpochMs = 0L,
                    updatedAtEpochMs = now
                )
                database.tasbihBindingDao().upsertBinding(updated)
            }
        }
    }

    suspend fun saveTrioConfig(
        appWidgetId: Int,
        slotPresetIds: List<String>,
        slotTargets: List<Int>,
        loopEnabled: Boolean,
        hapticsEnabled: Boolean,
        themeOverride: String,
        scriptMode: String
    ) {
        mutexFor(appWidgetId).withLock {
            database.withTransaction {
                val now = clock.millis()
                val existingBySlot = database.tasbihBindingDao()
                    .getBindingsForWidget(appWidgetId)
                    .associateBy { it.slotIndex }

                val updated = (0..2).map { index ->
                    val presetId = slotPresetIds.getOrNull(index) ?: DEFAULT_TRIO_PRESETS[index]
                    val existing = existingBySlot[index]
                    val samePreset = existing?.presetId == presetId
                    val defaultTarget = database.tasbihPresetDao().getPresetById(presetId)?.defaultTarget ?: 33
                    TasbihWidgetBindingEntity(
                        appWidgetId = appWidgetId,
                        slotIndex = index,
                        widgetKind = KIND_TRIO,
                        presetId = presetId,
                        target = (slotTargets.getOrNull(index) ?: defaultTarget).coerceAtLeast(0),
                        count = if (samePreset) existing?.count ?: 0 else 0,
                        cycles = if (samePreset) existing?.cycles ?: 0 else 0,
                        loopEnabled = loopEnabled,
                        hapticsEnabled = hapticsEnabled,
                        themeOverride = themeOverride,
                        scriptMode = scriptMode,
                        resetState = TasbihResetState.NORMAL.storageValue,
                        undoCount = 0,
                        undoCycles = 0,
                        undoExpiresAtEpochMs = 0L,
                        updatedAtEpochMs = now
                    )
                }
                database.tasbihBindingDao().upsertBindings(updated)
            }
        }
    }

    suspend fun deleteBindings(appWidgetIds: IntArray) {
        if (appWidgetIds.isEmpty()) return
        // Permanently preserve tasbih_daily_history while clearing deleted widget bindings.
        database.tasbihBindingDao().deleteBindingsForWidgets(appWidgetIds.toList())
        appWidgetIds.forEach { widgetMutexes.remove(it) }
    }

    suspend fun remapWidgetIds(oldIds: IntArray, newIds: IntArray) {
        val count = minOf(oldIds.size, newIds.size)
        for (i in 0 until count) {
            database.tasbihBindingDao().remapWidgetId(oldIds[i], newIds[i])
            widgetMutexes.remove(oldIds[i])
        }
    }

    private suspend fun ensureSlotsLocked(
        appWidgetId: Int,
        widgetKind: String
    ): List<TasbihHydratedSlot> {
        val existing = database.tasbihBindingDao().getBindingsForWidget(appWidgetId)
        val presets = database.tasbihPresetDao().getAllPresets().ifEmpty {
            TaffarusWidgetDatabase.CANONICAL_PRESETS
        }
        val presetMap = presets.associateBy { it.id }

        val bindings = if (existing.isEmpty()) {
            val now = clock.millis()
            val defaults = if (widgetKind == KIND_TRIO) {
                DEFAULT_TRIO_PRESETS.mapIndexed { idx, presetId ->
                    val preset = presetMap[presetId] ?: presets.first()
                    TasbihWidgetBindingEntity(
                        appWidgetId = appWidgetId,
                        slotIndex = idx,
                        widgetKind = KIND_TRIO,
                        presetId = preset.id,
                        target = preset.defaultTarget,
                        count = 0,
                        cycles = 0,
                        loopEnabled = true,
                        hapticsEnabled = true,
                        themeOverride = "SYSTEM",
                        scriptMode = TasbihScriptMode.ARABIC_TRANSLIT.storageValue,
                        resetState = TasbihResetState.NORMAL.storageValue,
                        undoCount = 0,
                        undoCycles = 0,
                        undoExpiresAtEpochMs = 0L,
                        updatedAtEpochMs = now
                    )
                }
            } else {
                val preset = presetMap["subhanallah"] ?: presets.first()
                listOf(
                    TasbihWidgetBindingEntity(
                        appWidgetId = appWidgetId,
                        slotIndex = 0,
                        widgetKind = KIND_SINGLE,
                        presetId = preset.id,
                        target = preset.defaultTarget,
                        count = 0,
                        cycles = 0,
                        loopEnabled = true,
                        hapticsEnabled = true,
                        themeOverride = "SYSTEM",
                        scriptMode = TasbihScriptMode.ARABIC_TRANSLIT.storageValue,
                        resetState = TasbihResetState.NORMAL.storageValue,
                        undoCount = 0,
                        undoCycles = 0,
                        undoExpiresAtEpochMs = 0L,
                        updatedAtEpochMs = now
                    )
                )
            }
            database.tasbihBindingDao().upsertBindings(defaults)
            defaults
        } else {
            existing.map { entity ->
                val normalized = reducer.normalize(entity.toDomain(), clock.millis())
                if (normalized.resetState.storageValue != entity.resetState) {
                    normalized.toEntity().also { database.tasbihBindingDao().upsertBinding(it) }
                } else {
                    entity
                }
            }
        }

        return bindings.map { binding ->
            val preset = presetMap[binding.presetId] ?: presets.first()
            TasbihHydratedSlot(binding = binding, preset = preset)
        }
    }

    private fun TasbihWidgetBindingEntity.toDomain() = TasbihSlotState(
        appWidgetId = appWidgetId,
        slotIndex = slotIndex,
        widgetKind = widgetKind,
        presetId = presetId,
        target = target,
        count = count,
        cycles = cycles,
        loopEnabled = loopEnabled,
        hapticsEnabled = hapticsEnabled,
        themeOverride = themeOverride,
        scriptMode = scriptMode,
        resetState = TasbihResetState.fromStorage(resetState),
        undoCount = undoCount,
        undoCycles = undoCycles,
        undoExpiresAtEpochMs = undoExpiresAtEpochMs,
        updatedAtEpochMs = updatedAtEpochMs
    )

    private fun TasbihSlotState.toEntity() = TasbihWidgetBindingEntity(
        appWidgetId = appWidgetId,
        slotIndex = slotIndex,
        widgetKind = widgetKind,
        presetId = presetId,
        target = target,
        count = count,
        cycles = cycles,
        loopEnabled = loopEnabled,
        hapticsEnabled = hapticsEnabled,
        themeOverride = themeOverride,
        scriptMode = scriptMode,
        resetState = resetState.storageValue,
        undoCount = undoCount,
        undoCycles = undoCycles,
        undoExpiresAtEpochMs = undoExpiresAtEpochMs,
        updatedAtEpochMs = updatedAtEpochMs
    )

    companion object {
        const val KIND_SINGLE = "SINGLE"
        const val KIND_TRIO = "TRIO"
        val DEFAULT_TRIO_PRESETS = listOf("subhanallah", "alhamdulillah", "allahu_akbar")
    }
}
