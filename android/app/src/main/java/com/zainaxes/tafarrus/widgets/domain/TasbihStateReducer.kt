package com.zainaxes.tafarrus.widgets.domain

import com.zainaxes.tafarrus.widgets.core.haptics.HapticEvent
import java.time.Clock
import java.time.LocalDate

enum class TasbihResetState(val storageValue: String) {
    NORMAL("NORMAL"),
    CONFIRM_PENDING("CONFIRM_PENDING"),
    UNDO_AVAILABLE("UNDO_AVAILABLE");

    companion object {
        fun fromStorage(raw: String?): TasbihResetState {
            return entries.firstOrNull { it.storageValue.equals(raw, ignoreCase = true) } ?: NORMAL
        }
    }
}

enum class TasbihScriptMode(val storageValue: String) {
    ARABIC_ONLY("ARABIC_ONLY"),
    ARABIC_URDU("ARABIC_URDU"),
    ARABIC_TRANSLIT("ARABIC_TRANSLIT"),
    LABEL_ONLY("LABEL_ONLY");

    companion object {
        fun fromStorage(raw: String?): TasbihScriptMode {
            return entries.firstOrNull { it.storageValue.equals(raw, ignoreCase = true) } ?: ARABIC_TRANSLIT
        }
    }
}

data class TasbihSlotState(
    val appWidgetId: Int,
    val slotIndex: Int,
    val widgetKind: String,
    val presetId: String,
    val target: Int,
    val count: Int,
    val cycles: Int,
    val loopEnabled: Boolean,
    val hapticsEnabled: Boolean,
    val themeOverride: String,
    val scriptMode: String,
    val resetState: TasbihResetState,
    val undoCount: Int,
    val undoCycles: Int,
    val undoExpiresAtEpochMs: Long,
    val updatedAtEpochMs: Long
)

sealed interface TasbihAction {
    data object Increment : TasbihAction
    data object RequestReset : TasbihAction
    data object CancelReset : TasbihAction
    data object ConfirmReset : TasbihAction
    data object UndoReset : TasbihAction
    data object NormalizeExpiry : TasbihAction
}

data class TasbihReductionResult(
    val state: TasbihSlotState,
    val hapticEvent: HapticEvent = HapticEvent.NONE,
    val dailyTapDelta: Long = 0L,
    val dailyCycleDelta: Long = 0L,
    val localDateIso: String = "",
    val shouldScheduleUndoExpiry: Boolean = false
)

/**
 * Pure Kotlin state machine for Interactive Tasbih single and trio counters.
 */
class TasbihStateReducer(
    private val clock: Clock = Clock.systemDefaultZone()
) {
    fun normalize(state: TasbihSlotState, nowEpochMs: Long = clock.millis()): TasbihSlotState {
        return if (state.resetState == TasbihResetState.UNDO_AVAILABLE && nowEpochMs >= state.undoExpiresAtEpochMs) {
            state.copy(
                resetState = TasbihResetState.NORMAL,
                undoCount = 0,
                undoCycles = 0,
                undoExpiresAtEpochMs = 0L
            )
        } else {
            state
        }
    }

    fun reduce(current: TasbihSlotState, action: TasbihAction): TasbihReductionResult {
        val now = clock.millis()
        val dateIso = LocalDate.now(clock).toString()
        val base = normalize(current, now)

        return when (action) {
            TasbihAction.NormalizeExpiry -> {
                TasbihReductionResult(state = base, localDateIso = dateIso)
            }

            TasbihAction.Increment -> {
                val cleared = if (base.resetState != TasbihResetState.NORMAL) {
                    base.copy(
                        resetState = TasbihResetState.NORMAL,
                        undoCount = 0,
                        undoCycles = 0,
                        undoExpiresAtEpochMs = 0L
                    )
                } else {
                    base
                }

                val target = cleared.target.coerceAtLeast(0)
                val prevCount = cleared.count.coerceAtLeast(0)
                val rawNext = prevCount + 1

                if (target > 0 && rawNext >= target) {
                    if (cleared.loopEnabled) {
                        TasbihReductionResult(
                            state = cleared.copy(
                                count = 0,
                                cycles = cleared.cycles + 1,
                                updatedAtEpochMs = now
                            ),
                            hapticEvent = HapticEvent.CYCLE_COMPLETE,
                            dailyTapDelta = 1L,
                            dailyCycleDelta = 1L,
                            localDateIso = dateIso
                        )
                    } else {
                        val justCrossed = prevCount < target
                        TasbihReductionResult(
                            state = cleared.copy(
                                count = target,
                                cycles = if (justCrossed) cleared.cycles + 1 else cleared.cycles,
                                updatedAtEpochMs = now
                            ),
                            hapticEvent = if (justCrossed) HapticEvent.CYCLE_COMPLETE else HapticEvent.TAP,
                            dailyTapDelta = 1L,
                            dailyCycleDelta = if (justCrossed) 1L else 0L,
                            localDateIso = dateIso
                        )
                    }
                } else {
                    TasbihReductionResult(
                        state = cleared.copy(
                            count = rawNext,
                            updatedAtEpochMs = now
                        ),
                        hapticEvent = HapticEvent.TAP,
                        dailyTapDelta = 1L,
                        dailyCycleDelta = 0L,
                        localDateIso = dateIso
                    )
                }
            }

            TasbihAction.RequestReset -> {
                TasbihReductionResult(
                    state = base.copy(
                        resetState = TasbihResetState.CONFIRM_PENDING,
                        updatedAtEpochMs = now
                    ),
                    localDateIso = dateIso
                )
            }

            TasbihAction.CancelReset -> {
                TasbihReductionResult(
                    state = base.copy(
                        resetState = TasbihResetState.NORMAL,
                        undoCount = 0,
                        undoCycles = 0,
                        undoExpiresAtEpochMs = 0L,
                        updatedAtEpochMs = now
                    ),
                    localDateIso = dateIso
                )
            }

            TasbihAction.ConfirmReset -> {
                TasbihReductionResult(
                    state = base.copy(
                        undoCount = base.count,
                        undoCycles = base.cycles,
                        count = 0,
                        cycles = 0,
                        resetState = TasbihResetState.UNDO_AVAILABLE,
                        undoExpiresAtEpochMs = now + UNDO_WINDOW_MS,
                        updatedAtEpochMs = now
                    ),
                    localDateIso = dateIso,
                    shouldScheduleUndoExpiry = true
                )
            }

            TasbihAction.UndoReset -> {
                if (base.resetState == TasbihResetState.UNDO_AVAILABLE && now < base.undoExpiresAtEpochMs) {
                    TasbihReductionResult(
                        state = base.copy(
                            count = base.undoCount,
                            cycles = base.undoCycles,
                            resetState = TasbihResetState.NORMAL,
                            undoCount = 0,
                            undoCycles = 0,
                            undoExpiresAtEpochMs = 0L,
                            updatedAtEpochMs = now
                        ),
                        localDateIso = dateIso
                    )
                } else {
                    TasbihReductionResult(state = base, localDateIso = dateIso)
                }
            }
        }
    }

    companion object {
        const val UNDO_WINDOW_MS = 5_000L
    }
}
