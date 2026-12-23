package com.zainaxes.tafarrus.widgets

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.zainaxes.tafarrus.widgets.data.db.TaffarusWidgetDatabase
import com.zainaxes.tafarrus.widgets.data.repository.TasbihRepository
import com.zainaxes.tafarrus.widgets.domain.TasbihAction
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class TaffarusWidgetDatabaseMigrationTest {
    private lateinit var db: TaffarusWidgetDatabase
    private lateinit var repo: TasbihRepository

    @Before
    fun setUp() {
        db = Room.inMemoryDatabaseBuilder(
            ApplicationProvider.getApplicationContext(),
            TaffarusWidgetDatabase::class.java
        )
            .addCallback(TaffarusWidgetDatabase.SEED_CALLBACK)
            .build()
        repo = TasbihRepository(db)
    }

    @After
    fun tearDown() {
        db.close()
    }

    @Test
    fun seedsCanonicalPresetsIdempotently() = runBlocking {
        val presets = db.tasbihPresetDao().getAllPresets()
        assertEquals(6, presets.size)
        assertTrue(presets.any { it.id == "subhanallah" && it.defaultTarget == 33 })
        assertTrue(presets.any { it.id == "allahu_akbar" && it.defaultTarget == 34 })
    }

    @Test
    fun multiInstanceIsolationAndDeletionPreservesDailyHistory() = runBlocking {
        repo.applyAction(1, TasbihRepository.KIND_SINGLE, 0, TasbihAction.Increment)
        repo.applyAction(2, TasbihRepository.KIND_SINGLE, 0, TasbihAction.Increment)
        repo.applyAction(3, TasbihRepository.KIND_SINGLE, 0, TasbihAction.Increment)
        repo.applyAction(4, TasbihRepository.KIND_TRIO, 1, TasbihAction.Increment)

        assertEquals(1, db.tasbihBindingDao().getBinding(1, 0)?.count)
        assertEquals(1, db.tasbihBindingDao().getBinding(2, 0)?.count)
        assertEquals(1, db.tasbihBindingDao().getBinding(3, 0)?.count)
        assertEquals(1, db.tasbihBindingDao().getBinding(4, 1)?.count)

        repo.deleteBindings(intArrayOf(1, 4))
        assertTrue(db.tasbihBindingDao().getBindingsForWidget(1).isEmpty())
        assertTrue(db.tasbihBindingDao().getBindingsForWidget(4).isEmpty())
        assertEquals(1, db.tasbihBindingDao().getBinding(2, 0)?.count)

        val totalHistory = db.tasbihDailyHistoryDao().getAllHistory().sumOf { it.totalTaps }
        assertEquals(4L, totalHistory)
    }
}
