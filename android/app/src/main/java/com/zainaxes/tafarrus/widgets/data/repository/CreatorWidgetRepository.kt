package com.zainaxes.tafarrus.widgets.data.repository

import com.zainaxes.tafarrus.widgets.data.db.CreatorWidgetBindingEntity
import com.zainaxes.tafarrus.widgets.data.db.TaffarusWidgetDatabase
import com.zainaxes.tafarrus.widgets.data.model.CreatorDirectoryEntry
import java.time.Clock

class CreatorWidgetRepository(
    private val database: TaffarusWidgetDatabase,
    private val clock: Clock = Clock.systemDefaultZone()
) {
    private val dao get() = database.creatorWidgetDao()

    suspend fun getBinding(appWidgetId: Int): CreatorWidgetBindingEntity? = dao.getBinding(appWidgetId)

    suspend fun getAllBindings(): List<CreatorWidgetBindingEntity> = dao.getAllBindings()

    suspend fun saveBinding(
        appWidgetId: Int,
        entry: CreatorDirectoryEntry,
        themeOverride: String
    ) {
        dao.upsertBinding(
            CreatorWidgetBindingEntity(
                appWidgetId = appWidgetId,
                creatorId = entry.creatorId,
                creatorName = entry.creatorName,
                themeOverride = themeOverride,
                latestItemId = entry.latestItemId,
                latestItemType = entry.latestItemType,
                latestTitle = entry.latestTitle,
                latestPublishedAtEpochMs = entry.latestPublishedAtEpochMs,
                syncedAtEpochMs = clock.millis()
            )
        )
    }

    suspend fun updateLatestFromCatalog(entries: List<CreatorDirectoryEntry>) {
        if (entries.isEmpty()) return
        val byCreator = entries.associateBy { it.creatorId }
        val now = clock.millis()
        for (binding in dao.getAllBindings()) {
            val match = byCreator[binding.creatorId] ?: continue
            dao.upsertBinding(
                binding.copy(
                    creatorName = match.creatorName,
                    latestItemId = match.latestItemId,
                    latestItemType = match.latestItemType,
                    latestTitle = match.latestTitle,
                    latestPublishedAtEpochMs = match.latestPublishedAtEpochMs,
                    syncedAtEpochMs = now
                )
            )
        }
    }

    suspend fun deleteBindings(appWidgetIds: IntArray) {
        if (appWidgetIds.isEmpty()) return
        dao.deleteBindingsForWidgets(appWidgetIds.toList())
    }

    suspend fun remapWidgetIds(oldIds: IntArray, newIds: IntArray) {
        val count = minOf(oldIds.size, newIds.size)
        for (i in 0 until count) {
            dao.remapWidgetId(oldIds[i], newIds[i])
        }
    }
}
