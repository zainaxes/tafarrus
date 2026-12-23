package com.zainaxes.tafarrus.widgets.sync

import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.zainaxes.tafarrus.widgets.data.model.CommunityCounterSnapshot
import com.zainaxes.tafarrus.widgets.data.model.ConsistencyLedgerSnapshot
import com.zainaxes.tafarrus.widgets.data.model.ContinueReadingSnapshot
import com.zainaxes.tafarrus.widgets.data.model.CreatorCatalogSnapshot
import com.zainaxes.tafarrus.widgets.data.model.DailyExcerptSnapshot
import com.zainaxes.tafarrus.widgets.data.model.OfflineLibrarySnapshot
import com.zainaxes.tafarrus.widgets.data.model.SavedFeedSnapshot
import com.zainaxes.tafarrus.widgets.data.model.ScheduleCardSnapshot
import com.zainaxes.tafarrus.widgets.domain.WidgetSnapshotAssembler

/**
 * Capacitor bridge allowing Taffarus web layer to push domain snapshots cleanly
 * into the native Room widget cache and trigger event-driven Glance updates.
 */
@CapacitorPlugin(name = "TaffarusWidgets")
class TaffarusWidgetBridgePlugin : Plugin() {
    @PluginMethod
    fun syncContinueReading(call: PluginCall) {
        val raw = call.getString("payloadJson", "").orEmpty()
        val snapshot = WidgetSnapshotAssembler.decodeContinueReading(raw)
        val consistencyRaw = call.getString("consistencyJson")
        val consistency = consistencyRaw?.let { WidgetSnapshotAssembler.decodeConsistencyLedger(it) }
        WidgetUpdateDispatcher.onReadingProgressSaved(context, snapshot, consistency)
        call.resolve()
    }

    @PluginMethod
    fun syncSavedFeed(call: PluginCall) {
        val raw = call.getString("payloadJson", "").orEmpty()
        val feed = WidgetSnapshotAssembler.decodeSavedFeed(raw)
        val savedExcerptsRaw = call.getString("savedExcerptsJson")
        val savedExcerpts = savedExcerptsRaw?.let { WidgetSnapshotAssembler.decodeDailyExcerpt(it) }
        WidgetUpdateDispatcher.onSavedFeedChanged(context, feed, savedExcerpts)
        call.resolve()
    }

    @PluginMethod
    fun syncOfflineLibrary(call: PluginCall) {
        val raw = call.getString("payloadJson", "").orEmpty()
        val snapshot = WidgetSnapshotAssembler.decodeOfflineLibrary(raw)
        WidgetUpdateDispatcher.onOfflineLibraryChanged(context, snapshot)
        call.resolve()
    }

    @PluginMethod
    fun syncSchedule(call: PluginCall) {
        val raw = call.getString("payloadJson", "").orEmpty()
        val snapshot = WidgetSnapshotAssembler.decodeScheduleCard(raw)
        WidgetUpdateDispatcher.onScheduleChanged(context, snapshot)
        call.resolve()
    }

    @PluginMethod
    fun syncCommunity(call: PluginCall) {
        val raw = call.getString("payloadJson", "").orEmpty()
        val snapshot = WidgetSnapshotAssembler.decodeCommunityCounter(raw)
        WidgetUpdateDispatcher.onCommunityCounterUpdated(context, snapshot)
        call.resolve()
    }

    @PluginMethod
    fun syncExcerpts(call: PluginCall) {
        val raw = call.getString("payloadJson", "").orEmpty()
        val snapshot = WidgetSnapshotAssembler.decodeDailyExcerpt(raw)
        WidgetUpdateDispatcher.onDailyExcerptPoolUpdated(context, snapshot)
        call.resolve()
    }

    @PluginMethod
    fun syncCreators(call: PluginCall) {
        val raw = call.getString("payloadJson", "").orEmpty()
        val snapshot = WidgetSnapshotAssembler.decodeCreatorCatalog(raw)
        WidgetUpdateDispatcher.onCreatorCatalogUpdated(context, snapshot)
        call.resolve()
    }

    @PluginMethod
    fun syncPlayback(call: PluginCall) {
        WidgetUpdateDispatcher.onPlaybackChanged(
            context = context,
            title = call.getString("title", "").orEmpty(),
            speaker = call.getString("speaker", "").orEmpty(),
            coverUrl = call.getString("coverUrl", "").orEmpty(),
            isPlaying = call.getBoolean("isPlaying", false) == true,
            trackId = call.getString("trackId"),
            sourceLabel = call.getString("sourceLabel", "").orEmpty(),
            positionMs = call.getLong("positionMs", 0L) ?: 0L,
            durationMs = call.getLong("durationMs", 0L) ?: 0L
        )
        call.resolve()
    }
}
