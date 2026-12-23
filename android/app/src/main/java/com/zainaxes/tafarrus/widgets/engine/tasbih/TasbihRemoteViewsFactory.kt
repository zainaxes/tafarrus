package com.zainaxes.tafarrus.widgets.engine.tasbih

import android.appwidget.AppWidgetManager
import android.content.Context
import android.os.Bundle
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import com.zainaxes.tafarrus.R
import com.zainaxes.tafarrus.widgets.core.format.WidgetFormatters
import com.zainaxes.tafarrus.widgets.core.theme.NastaliqTextRenderer
import com.zainaxes.tafarrus.widgets.core.theme.WidgetThemeResolver
import com.zainaxes.tafarrus.widgets.data.repository.TasbihHydratedSlot
import com.zainaxes.tafarrus.widgets.domain.TasbihResetState
import com.zainaxes.tafarrus.widgets.domain.TasbihScriptMode

enum class TasbihSizeBucket {
    COMPACT_2X1,
    FOCUS_2X2,
    GUIDED_4X2
}

object TasbihRemoteViewsFactory {
    fun resolveSingleBucket(options: Bundle?): TasbihSizeBucket {
        val minW = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 140) ?: 140
        val minH = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 110) ?: 110
        return when {
            minH < 90 -> TasbihSizeBucket.COMPACT_2X1
            minW >= 240 -> TasbihSizeBucket.GUIDED_4X2
            else -> TasbihSizeBucket.FOCUS_2X2
        }
    }

    fun buildSingle(
        context: Context,
        appWidgetId: Int,
        slot: TasbihHydratedSlot,
        options: Bundle?
    ): RemoteViews {
        val bucket = resolveSingleBucket(options)
        val palette = WidgetThemeResolver.resolve(context, slot.binding.themeOverride)
        val scriptMode = TasbihScriptMode.fromStorage(slot.binding.scriptMode)
        val resetState = TasbihResetState.fromStorage(slot.binding.resetState)
        val primaryPhrase = resolvePrimaryPhrase(slot, scriptMode)
        val secondaryLine = resolveSecondaryLine(slot, scriptMode)
        val progressMax = slot.binding.target.takeIf { it > 0 } ?: 100
        val progressValue = if (slot.binding.target > 0) {
            slot.binding.count.coerceIn(0, slot.binding.target)
        } else {
            slot.binding.count % 100
        }

        val layoutRes = when (bucket) {
            TasbihSizeBucket.COMPACT_2X1 -> R.layout.widget_tasbih_single_2x1
            TasbihSizeBucket.FOCUS_2X2 -> R.layout.widget_tasbih_single_2x2
            TasbihSizeBucket.GUIDED_4X2 -> R.layout.widget_tasbih_single_4x2
        }
        val rv = RemoteViews(context.packageName, layoutRes)

        rv.setInt(R.id.tasbih_root, "setBackgroundResource", palette.surfaceDrawableRes)
        bindProgressPair(
            rv,
            R.id.tasbih_progress_light,
            R.id.tasbih_progress_dark,
            palette.isDark,
            progressMax,
            progressValue
        )

        rv.setTextViewText(R.id.tasbih_count, slot.binding.count.toString())
        rv.setTextColor(R.id.tasbih_count, palette.inkPrimary)

        val targetSuffix = WidgetFormatters.formatTargetSuffix(slot.binding.target)
        rv.setTextViewText(R.id.tasbih_target, targetSuffix)
        rv.setTextColor(R.id.tasbih_target, palette.inkMuted)

        val phraseText = if (scriptMode == TasbihScriptMode.LABEL_ONLY) {
            slot.preset.englishLabel
        } else {
            primaryPhrase
        }
        rv.setTextViewText(R.id.tasbih_phrase, phraseText)
        rv.setTextColor(R.id.tasbih_phrase, palette.inkPrimary)

        // Increment tap zone covers full body outside corner icons
        rv.setOnClickPendingIntent(
            R.id.tasbih_tap_zone,
            TasbihActionContract.actionPendingIntent(
                context,
                TasbihSingleWidgetProvider::class.java,
                appWidgetId,
                0,
                TasbihActionContract.ACTION_INCREMENT,
                1
            )
        )

        if (bucket != TasbihSizeBucket.COMPACT_2X1) {
            bindCycleText(rv, slot.binding.cycles, palette.inkMuted)
            bindCornerIcons(context, rv, TasbihSingleWidgetProvider::class.java, TasbihConfigActivity::class.java, appWidgetId, 0, palette.inkSecondary)
            bindSecondaryLine(context, rv, secondaryLine, scriptMode, palette.inkSecondary, if (bucket == TasbihSizeBucket.GUIDED_4X2) 136 else 120)
            if (bucket == TasbihSizeBucket.GUIDED_4X2) {
                rv.setInt(R.id.tasbih_divider_v, "setBackgroundColor", palette.rule)
            }
            bindResetBar(context, rv, TasbihSingleWidgetProvider::class.java, appWidgetId, 0, resetState, palette.inkPrimary, palette.inkSecondary, palette.rule)
        } else if (resetState != TasbihResetState.NORMAL) {
            // Compact strip uses a clean compact state line without boxes
            val stateText = if (resetState == TasbihResetState.CONFIRM_PENDING) "Confirm?" else "Undo"
            rv.setTextViewText(R.id.tasbih_target, stateText)
            rv.setTextColor(R.id.tasbih_target, palette.inkPrimary)
        }

        return rv
    }

    fun buildTrio(
        context: Context,
        appWidgetId: Int,
        slots: List<TasbihHydratedSlot>
    ): RemoteViews {
        val first = slots.firstOrNull()
        val palette = WidgetThemeResolver.resolve(context, first?.binding?.themeOverride)
        val scriptMode = TasbihScriptMode.fromStorage(first?.binding?.scriptMode)
        val anyConfirm = slots.any {
            TasbihResetState.fromStorage(it.binding.resetState) == TasbihResetState.CONFIRM_PENDING
        }
        val anyUndo = !anyConfirm && slots.any {
            TasbihResetState.fromStorage(it.binding.resetState) == TasbihResetState.UNDO_AVAILABLE
        }
        val barState = when {
            anyConfirm -> TasbihResetState.CONFIRM_PENDING
            anyUndo -> TasbihResetState.UNDO_AVAILABLE
            else -> TasbihResetState.NORMAL
        }

        val rv = RemoteViews(context.packageName, R.layout.widget_tasbih_trio_4x2)
        rv.setInt(R.id.tasbih_trio_root, "setBackgroundResource", palette.surfaceDrawableRes)
        rv.setInt(R.id.tasbih_trio_rule_1, "setBackgroundColor", palette.rule)
        rv.setInt(R.id.tasbih_trio_rule_2, "setBackgroundColor", palette.rule)

        rv.setImageViewResource(R.id.tasbih_btn_reset, R.drawable.ic_solar_linear_restart)
        rv.setInt(R.id.tasbih_btn_reset, "setColorFilter", palette.inkSecondary)
        rv.setImageViewResource(R.id.tasbih_btn_settings, R.drawable.ic_solar_linear_settings)
        rv.setInt(R.id.tasbih_btn_settings, "setColorFilter", palette.inkSecondary)

        rv.setOnClickPendingIntent(
            R.id.tasbih_btn_reset,
            TasbihActionContract.actionPendingIntent(
                context,
                TasbihTrioWidgetProvider::class.java,
                appWidgetId,
                TasbihActionContract.SLOT_ALL,
                TasbihActionContract.ACTION_REQUEST_RESET,
                10
            )
        )
        rv.setOnClickPendingIntent(
            R.id.tasbih_btn_settings,
            TasbihActionContract.configPendingIntent(
                context,
                TasbihTrioConfigActivity::class.java,
                appWidgetId,
                20
            )
        )

        val rowIds = listOf(
            Triple(R.id.trio_row_0, R.id.trio_phrase_0, R.id.trio_count_0),
            Triple(R.id.trio_row_1, R.id.trio_phrase_1, R.id.trio_count_1),
            Triple(R.id.trio_row_2, R.id.trio_phrase_2, R.id.trio_count_2)
        )
        val targetIds = listOf(R.id.trio_target_0, R.id.trio_target_1, R.id.trio_target_2)
        val progressPairs = listOf(
            R.id.trio_progress_0_light to R.id.trio_progress_0_dark,
            R.id.trio_progress_1_light to R.id.trio_progress_1_dark,
            R.id.trio_progress_2_light to R.id.trio_progress_2_dark
        )

        for (i in 0..2) {
            val slot = slots.getOrNull(i) ?: continue
            val (rowId, phraseId, countId) = rowIds[i]
            val targetId = targetIds[i]
            val (lightProgId, darkProgId) = progressPairs[i]

            val label = when (scriptMode) {
                TasbihScriptMode.LABEL_ONLY -> slot.preset.englishLabel
                TasbihScriptMode.ARABIC_ONLY -> slot.preset.arabicText
                TasbihScriptMode.ARABIC_URDU -> slot.preset.arabicText
                TasbihScriptMode.ARABIC_TRANSLIT -> slot.preset.transliteration ?: slot.preset.englishLabel
            }
            rv.setTextViewText(phraseId, label)
            rv.setTextColor(phraseId, palette.inkPrimary)

            rv.setTextViewText(countId, slot.binding.count.toString())
            rv.setTextColor(countId, palette.inkPrimary)

            rv.setTextViewText(targetId, WidgetFormatters.formatTargetSuffix(slot.binding.target))
            rv.setTextColor(targetId, palette.inkMuted)

            val max = slot.binding.target.takeIf { it > 0 } ?: 100
            val prog = if (slot.binding.target > 0) {
                slot.binding.count.coerceIn(0, slot.binding.target)
            } else {
                slot.binding.count % 100
            }
            bindProgressPair(rv, lightProgId, darkProgId, palette.isDark, max, prog)

            rv.setOnClickPendingIntent(
                rowId,
                TasbihActionContract.actionPendingIntent(
                    context,
                    TasbihTrioWidgetProvider::class.java,
                    appWidgetId,
                    i,
                    TasbihActionContract.ACTION_INCREMENT,
                    30 + i
                )
            )
        }

        bindResetBar(
            context,
            rv,
            TasbihTrioWidgetProvider::class.java,
            appWidgetId,
            TasbihActionContract.SLOT_ALL,
            barState,
            palette.inkPrimary,
            palette.inkSecondary,
            palette.rule
        )
        return rv
    }

    private fun bindProgressPair(
        rv: RemoteViews,
        lightId: Int,
        darkId: Int,
        isDark: Boolean,
        max: Int,
        progress: Int
    ) {
        val activeId = if (isDark) darkId else lightId
        val inactiveId = if (isDark) lightId else darkId
        rv.setViewVisibility(activeId, View.VISIBLE)
        rv.setViewVisibility(inactiveId, View.GONE)
        rv.setProgressBar(activeId, max, progress, false)
    }

    private fun bindCycleText(rv: RemoteViews, cycles: Int, inkMuted: Int) {
        if (cycles > 0) {
            rv.setViewVisibility(R.id.tasbih_cycles, View.VISIBLE)
            rv.setTextViewText(R.id.tasbih_cycles, "×$cycles")
            rv.setTextColor(R.id.tasbih_cycles, inkMuted)
        } else {
            rv.setViewVisibility(R.id.tasbih_cycles, View.GONE)
        }
    }

    private fun bindCornerIcons(
        context: Context,
        rv: RemoteViews,
        receiverClass: Class<*>,
        configClass: Class<*>,
        appWidgetId: Int,
        slotIndex: Int,
        inkSecondary: Int
    ) {
        rv.setImageViewResource(R.id.tasbih_btn_reset, R.drawable.ic_solar_linear_restart)
        rv.setInt(R.id.tasbih_btn_reset, "setColorFilter", inkSecondary)
        rv.setOnClickPendingIntent(
            R.id.tasbih_btn_reset,
            TasbihActionContract.actionPendingIntent(
                context,
                receiverClass,
                appWidgetId,
                slotIndex,
                TasbihActionContract.ACTION_REQUEST_RESET,
                2
            )
        )

        rv.setImageViewResource(R.id.tasbih_btn_settings, R.drawable.ic_solar_linear_settings)
        rv.setInt(R.id.tasbih_btn_settings, "setColorFilter", inkSecondary)
        rv.setOnClickPendingIntent(
            R.id.tasbih_btn_settings,
            TasbihActionContract.configPendingIntent(context, configClass, appWidgetId, 3)
        )
    }

    private fun bindSecondaryLine(
        context: Context,
        rv: RemoteViews,
        secondaryText: String?,
        scriptMode: TasbihScriptMode,
        inkSecondary: Int,
        maxWidthDp: Int
    ) {
        if (secondaryText.isNullOrBlank()) {
            rv.setViewVisibility(R.id.tasbih_sub_text, View.GONE)
            rv.setViewVisibility(R.id.tasbih_sub_nastaliq, View.GONE)
            return
        }
        if (scriptMode == TasbihScriptMode.ARABIC_URDU) {
            val bmp = NastaliqTextRenderer.render(
                context = context,
                text = secondaryText,
                maxWidthDp = maxWidthDp,
                textSizeSp = 11.5f,
                inkColor = inkSecondary,
                maxLines = 1,
                centered = true
            )
            if (bmp != null) {
                rv.setViewVisibility(R.id.tasbih_sub_text, View.GONE)
                rv.setViewVisibility(R.id.tasbih_sub_nastaliq, View.VISIBLE)
                rv.setImageViewBitmap(R.id.tasbih_sub_nastaliq, bmp)
                return
            }
        }
        rv.setViewVisibility(R.id.tasbih_sub_nastaliq, View.GONE)
        rv.setViewVisibility(R.id.tasbih_sub_text, View.VISIBLE)
        rv.setTextViewText(R.id.tasbih_sub_text, secondaryText)
        rv.setTextColor(R.id.tasbih_sub_text, inkSecondary)
        rv.setTextViewTextSize(R.id.tasbih_sub_text, TypedValue.COMPLEX_UNIT_SP, 11f)
    }

    private fun bindResetBar(
        context: Context,
        rv: RemoteViews,
        receiverClass: Class<*>,
        appWidgetId: Int,
        slotIndex: Int,
        state: TasbihResetState,
        inkPrimary: Int,
        inkSecondary: Int,
        ruleColor: Int
    ) {
        if (state == TasbihResetState.NORMAL) {
            rv.setViewVisibility(R.id.tasbih_reset_bar, View.GONE)
            return
        }
        rv.setViewVisibility(R.id.tasbih_reset_bar, View.VISIBLE)
        rv.setInt(R.id.tasbih_reset_rule_top, "setBackgroundColor", ruleColor)
        rv.setInt(R.id.tasbih_reset_divider_v, "setBackgroundColor", ruleColor)

        if (state == TasbihResetState.CONFIRM_PENDING) {
            rv.setTextViewText(R.id.tasbih_reset_left, "Confirm Reset")
            rv.setTextColor(R.id.tasbih_reset_left, inkPrimary)
            rv.setOnClickPendingIntent(
                R.id.tasbih_reset_left,
                TasbihActionContract.actionPendingIntent(
                    context,
                    receiverClass,
                    appWidgetId,
                    slotIndex,
                    TasbihActionContract.ACTION_CONFIRM_RESET,
                    4
                )
            )
            rv.setTextViewText(R.id.tasbih_reset_right, "Cancel")
            rv.setTextColor(R.id.tasbih_reset_right, inkSecondary)
            rv.setOnClickPendingIntent(
                R.id.tasbih_reset_right,
                TasbihActionContract.actionPendingIntent(
                    context,
                    receiverClass,
                    appWidgetId,
                    slotIndex,
                    TasbihActionContract.ACTION_CANCEL_RESET,
                    5
                )
            )
        } else {
            rv.setTextViewText(R.id.tasbih_reset_left, "Reset")
            rv.setTextColor(R.id.tasbih_reset_left, inkSecondary)
            rv.setOnClickPendingIntent(
                R.id.tasbih_reset_left,
                TasbihActionContract.actionPendingIntent(
                    context,
                    receiverClass,
                    appWidgetId,
                    slotIndex,
                    TasbihActionContract.ACTION_CANCEL_RESET,
                    6
                )
            )
            rv.setTextViewText(R.id.tasbih_reset_right, "Undo")
            rv.setTextColor(R.id.tasbih_reset_right, inkPrimary)
            rv.setOnClickPendingIntent(
                R.id.tasbih_reset_right,
                TasbihActionContract.actionPendingIntent(
                    context,
                    receiverClass,
                    appWidgetId,
                    slotIndex,
                    TasbihActionContract.ACTION_UNDO_RESET,
                    7
                )
            )
        }
    }

    private fun resolvePrimaryPhrase(slot: TasbihHydratedSlot, scriptMode: TasbihScriptMode): String {
        return when (scriptMode) {
            TasbihScriptMode.LABEL_ONLY -> slot.preset.englishLabel
            TasbihScriptMode.ARABIC_ONLY,
            TasbihScriptMode.ARABIC_URDU,
            TasbihScriptMode.ARABIC_TRANSLIT -> slot.preset.arabicText
        }
    }

    private fun resolveSecondaryLine(slot: TasbihHydratedSlot, scriptMode: TasbihScriptMode): String? {
        return when (scriptMode) {
            TasbihScriptMode.ARABIC_ONLY, TasbihScriptMode.LABEL_ONLY -> null
            TasbihScriptMode.ARABIC_URDU -> slot.preset.urduText
            TasbihScriptMode.ARABIC_TRANSLIT -> slot.preset.transliteration ?: slot.preset.englishLabel
        }
    }
}
