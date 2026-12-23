package com.zainaxes.tafarrus.widgets.core.haptics

import android.content.Context
import android.os.Build
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager

enum class HapticEvent {
    NONE,
    TAP,
    CYCLE_COMPLETE
}

/**
 * OEM-safe haptic feedback engine for home screen widgets.
 * Fails silently under background vibration restrictions (ColorOS, MIUI, OneUI, battery saver).
 */
class WidgetHapticEngine(private val context: Context) {
    private val vibrator: Vibrator? by lazy { resolveVibrator(context.applicationContext) }

    fun trigger(event: HapticEvent, enabled: Boolean) {
        if (!enabled || event == HapticEvent.NONE) return
        val vib = vibrator ?: return
        runCatching {
            if (!vib.hasVibrator()) return@runCatching
            val effect = createEffect(event)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                val attrs = VibrationAttributes.Builder()
                    .setUsage(VibrationAttributes.USAGE_TOUCH)
                    .build()
                vib.vibrate(effect, attrs)
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vib.vibrate(effect)
            } else {
                @Suppress("DEPRECATION")
                when (event) {
                    HapticEvent.TAP -> vib.vibrate(12L)
                    HapticEvent.CYCLE_COMPLETE -> vib.vibrate(longArrayOf(0L, 22L, 35L, 32L), -1)
                    HapticEvent.NONE -> Unit
                }
            }
        }
    }

    private fun createEffect(event: HapticEvent): VibrationEffect {
        return when (event) {
            HapticEvent.TAP -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    VibrationEffect.createPredefined(VibrationEffect.EFFECT_CLICK)
                } else {
                    VibrationEffect.createOneShot(12L, VibrationEffect.DEFAULT_AMPLITUDE)
                }
            }
            HapticEvent.CYCLE_COMPLETE -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    VibrationEffect.createPredefined(VibrationEffect.EFFECT_DOUBLE_CLICK)
                } else {
                    VibrationEffect.createWaveform(longArrayOf(0L, 22L, 35L, 32L), -1)
                }
            }
            HapticEvent.NONE -> VibrationEffect.createOneShot(1L, 1)
        }
    }

    private fun resolveVibrator(appContext: Context): Vibrator? {
        return runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val mgr = appContext.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
                mgr?.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                appContext.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            }
        }.getOrNull()
    }
}
