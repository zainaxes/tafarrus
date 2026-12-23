package com.zainaxes.tafarrus.widgets

import com.zainaxes.tafarrus.widgets.core.haptics.HapticEvent
import com.zainaxes.tafarrus.widgets.domain.TasbihAction
import com.zainaxes.tafarrus.widgets.domain.TasbihResetState
import com.zainaxes.tafarrus.widgets.domain.TasbihSlotState
import com.zainaxes.tafarrus.widgets.domain.TasbihStateReducer
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset

class MutableClock(
    private var instantValue: Instant,
    private var zoneValue: ZoneId = ZoneOffset.UTC
) : Clock() {
    override fun getZone(): ZoneId = zoneValue
    override fun withZone(zone: ZoneId): Clock = MutableClock(instantValue, zone)
    override fun instant(): Instant = instantValue
    fun advanceMs(deltaMs: Long) {
        instantValue = instantValue.plusMillis(deltaMs)
    }
    fun setZone(zone: ZoneId) {
        zoneValue = zone
    }
}

class TasbihStateReducerTest {
    private fun baseState(
        target: Int = 33,
        count: Int = 0,
        cycles: Int = 0,
        loopEnabled: Boolean = true,
        resetState: TasbihResetState = TasbihResetState.NORMAL
    ) = TasbihSlotState(
        appWidgetId = 101,
        slotIndex = 0,
        widgetKind = "SINGLE",
        presetId = "subhanallah",
        target = target,
        count = count,
        cycles = cycles,
        loopEnabled = loopEnabled,
        hapticsEnabled = true,
        themeOverride = "SYSTEM",
        scriptMode = "ARABIC_TRANSLIT",
        resetState = resetState,
        undoCount = 0,
        undoCycles = 0,
        undoExpiresAtEpochMs = 0L,
        updatedAtEpochMs = 0L
    )

    @Test
    fun incrementAndLoopRollover() {
        val clock = MutableClock(Instant.parse("2026-12-23T10:00:00Z"))
        val reducer = TasbihStateReducer(clock)
        val res = reducer.reduce(baseState(target = 33, count = 32, loopEnabled = true), TasbihAction.Increment)
        assertEquals(0, res.state.count)
        assertEquals(1, res.state.cycles)
        assertEquals(1L, res.dailyTapDelta)
        assertEquals(1L, res.dailyCycleDelta)
        assertEquals(HapticEvent.CYCLE_COMPLETE, res.hapticEvent)
    }

    @Test
    fun nonLoopClampsAtTargetAndCountsCycleOnce() {
        val clock = MutableClock(Instant.parse("2026-12-23T10:00:00Z"))
        val reducer = TasbihStateReducer(clock)
        val crossing = reducer.reduce(baseState(target = 33, count = 32, loopEnabled = false), TasbihAction.Increment)
        assertEquals(33, crossing.state.count)
        assertEquals(1, crossing.state.cycles)
        assertEquals(1L, crossing.dailyCycleDelta)
        assertEquals(HapticEvent.CYCLE_COMPLETE, crossing.hapticEvent)

        val extra = reducer.reduce(crossing.state, TasbihAction.Increment)
        assertEquals(33, extra.state.count)
        assertEquals(1, extra.state.cycles)
        assertEquals(1L, extra.dailyTapDelta)
        assertEquals(0L, extra.dailyCycleDelta)
    }

    @Test
    fun unlimitedTargetIncrementsWithoutRollover() {
        val clock = MutableClock(Instant.parse("2026-12-23T10:00:00Z"))
        val reducer = TasbihStateReducer(clock)
        val res = reducer.reduce(baseState(target = 0, count = 999), TasbihAction.Increment)
        assertEquals(1000, res.state.count)
        assertEquals(0, res.state.cycles)
        assertEquals(HapticEvent.TAP, res.hapticEvent)
    }

    @Test
    fun safeResetConfirmAndUndoBeforeExpiry() {
        val clock = MutableClock(Instant.parse("2026-12-23T10:00:00Z"))
        val reducer = TasbihStateReducer(clock)

        val req = reducer.reduce(baseState(count = 17, cycles = 2), TasbihAction.RequestReset)
        assertEquals(TasbihResetState.CONFIRM_PENDING, req.state.resetState)
        assertEquals(17, req.state.count)

        val cancelled = reducer.reduce(req.state, TasbihAction.CancelReset)
        assertEquals(TasbihResetState.NORMAL, cancelled.state.resetState)
        assertEquals(17, cancelled.state.count)

        val confirmed = reducer.reduce(req.state, TasbihAction.ConfirmReset)
        assertEquals(TasbihResetState.UNDO_AVAILABLE, confirmed.state.resetState)
        assertEquals(0, confirmed.state.count)
        assertEquals(0, confirmed.state.cycles)
        assertTrue(confirmed.shouldScheduleUndoExpiry)

        clock.advanceMs(2_500L)
        val undone = reducer.reduce(confirmed.state, TasbihAction.UndoReset)
        assertEquals(TasbihResetState.NORMAL, undone.state.resetState)
        assertEquals(17, undone.state.count)
        assertEquals(2, undone.state.cycles)
    }

    @Test
    fun undoRejectedAfterExpiryAndSelfHealsAfterProcessDeath() {
        val clock = MutableClock(Instant.parse("2026-12-23T10:00:00Z"))
        val reducer = TasbihStateReducer(clock)

        val confirmed = reducer.reduce(baseState(count = 24, cycles = 1), TasbihAction.ConfirmReset)
        clock.advanceMs(TasbihStateReducer.UNDO_WINDOW_MS + 1L)

        val normalized = reducer.normalize(confirmed.state)
        assertEquals(TasbihResetState.NORMAL, normalized.resetState)
        assertEquals(0, normalized.undoCount)
        assertEquals(0, normalized.undoCycles)

        val rejectedUndo = reducer.reduce(confirmed.state, TasbihAction.UndoReset)
        assertEquals(TasbihResetState.NORMAL, rejectedUndo.state.resetState)
        assertEquals(0, rejectedUndo.state.count)
    }

    @Test
    fun incrementDuringConfirmClearsResetBarAndCounts() {
        val clock = MutableClock(Instant.parse("2026-12-23T10:00:00Z"))
        val reducer = TasbihStateReducer(clock)
        val pending = reducer.reduce(baseState(count = 10), TasbihAction.RequestReset)
        val next = reducer.reduce(pending.state, TasbihAction.Increment)
        assertEquals(TasbihResetState.NORMAL, next.state.resetState)
        assertEquals(11, next.state.count)
    }

    @Test
    fun dailyHistoryRespectsMidnightAndTimezoneShift() {
        val clock = MutableClock(Instant.parse("2026-12-23T23:59:59Z"), ZoneOffset.UTC)
        val reducer = TasbihStateReducer(clock)
        val before = reducer.reduce(baseState(), TasbihAction.Increment)
        assertEquals("2026-12-23", before.localDateIso)

        clock.advanceMs(2_000L)
        val after = reducer.reduce(before.state, TasbihAction.Increment)
        assertEquals("2026-12-24", after.localDateIso)

        clock.setZone(ZoneId.of("America/Los_Angeles"))
        val shifted = reducer.reduce(after.state, TasbihAction.Increment)
        assertEquals("2026-12-23", shifted.localDateIso)
    }

    @Test
    fun concurrencyStress200SimultaneousTapsLoseZeroIncrements() = runBlocking {
        val clock = MutableClock(Instant.parse("2026-12-23T12:00:00Z"))
        val reducer = TasbihStateReducer(clock)
        val mutex = Mutex()
        var state = baseState(target = 33, count = 0, cycles = 0, loopEnabled = true)
        var totalDailyTaps = 0L

        (1..200).map {
            async(Dispatchers.Default) {
                mutex.withLock {
                    val result = reducer.reduce(state, TasbihAction.Increment)
                    state = result.state
                    totalDailyTaps += result.dailyTapDelta
                }
            }
        }.awaitAll()

        assertEquals(200L, totalDailyTaps)
        assertEquals(200, state.cycles * 33 + state.count)
        assertEquals(6, state.cycles)
        assertEquals(2, state.count)
    }
}
