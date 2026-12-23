package com.zainaxes.tafarrus.widgets.core.theme

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Typeface
import android.os.Build
import android.text.Layout
import android.text.StaticLayout
import android.text.TextDirectionHeuristics
import android.text.TextPaint
import android.text.TextUtils
import android.util.LruCache
import androidx.annotation.ColorInt
import java.io.File
import java.util.Locale
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min

/**
 * Deterministic monochrome bitmap renderer for Urdu Nastaliq text inside RemoteViews
 * when OEM launchers strip custom font files from TextView.
 */
object NastaliqTextRenderer {
    private const val MAX_BITMAP_BYTES = 180 * 1024
    private const val MAX_CACHE_BYTES = 2 * 1024 * 1024
    private const val DEFAULT_LINE_SPACING_MULT = 1.38f

    private val bitmapCache = object : LruCache<String, Bitmap>(MAX_CACHE_BYTES) {
        override fun sizeOf(key: String, value: Bitmap): Int = value.allocationByteCount
    }

    @Volatile
    private var cachedNastaliqTypeface: Typeface? = null

    @Volatile
    private var typefaceLoaded = false

    fun resolveNastaliqTypeface(context: Context): Typeface {
        if (typefaceLoaded) {
            return cachedNastaliqTypeface ?: Typeface.DEFAULT
        }
        synchronized(this) {
            if (typefaceLoaded) {
                return cachedNastaliqTypeface ?: Typeface.DEFAULT
            }
            val candidatePaths = listOf(
                "/system/fonts/NotoNastaliqUrdu-Regular.ttf",
                "/system/fonts/NotoNaskhArabic-Regular.ttf"
            )
            val resolved = candidatePaths
                .asSequence()
                .map(::File)
                .firstOrNull { it.exists() && it.canRead() }
                ?.let { runCatching { Typeface.createFromFile(it) }.getOrNull() }
                ?: runCatching { Typeface.create("nastaliq", Typeface.NORMAL) }.getOrNull()
                ?: Typeface.DEFAULT

            cachedNastaliqTypeface = resolved
            typefaceLoaded = true
            return resolved
        }
    }

    fun render(
        context: Context,
        text: String,
        maxWidthDp: Int,
        textSizeSp: Float,
        @ColorInt inkColor: Int,
        maxLines: Int = 2,
        centered: Boolean = false
    ): Bitmap? {
        val clean = text.trim()
        if (clean.isEmpty()) return null

        val density = context.resources.displayMetrics.density.coerceAtLeast(1f)
        val scaledDensity = context.resources.displayMetrics.scaledDensity.coerceAtLeast(density)
        val widthPx = max(64, (maxWidthDp * density).toInt()).coerceAtMost(960)
        val key = "${clean.hashCode()}|$widthPx|${(textSizeSp * 10).toInt()}|$inkColor|$maxLines|$centered"

        bitmapCache.get(key)?.takeIf { !it.isRecycled }?.let { return it }

        val verticalPadPx = ceil(7f * density).toInt()
        val paint = TextPaint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply {
            color = inkColor
            textSize = textSizeSp * scaledDensity
            typeface = resolveNastaliqTypeface(context)
            textLocale = Locale.forLanguageTag("ur")
            hinting = Paint.HINTING_ON
        }

        val alignment = if (centered) Layout.Alignment.ALIGN_CENTER else Layout.Alignment.ALIGN_NORMAL
        val layout = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            StaticLayout.Builder.obtain(clean, 0, clean.length, paint, widthPx)
                .setAlignment(alignment)
                .setTextDirection(TextDirectionHeuristics.RTL)
                .setIncludePad(true)
                .setLineSpacing(0f, DEFAULT_LINE_SPACING_MULT)
                .setMaxLines(maxLines)
                .setEllipsize(TextUtils.TruncateAt.END)
                .build()
        } else {
            @Suppress("DEPRECATION")
            StaticLayout(
                clean,
                paint,
                widthPx,
                alignment,
                DEFAULT_LINE_SPACING_MULT,
                0f,
                true
            )
        }

        val rawHeight = layout.height + (verticalPadPx * 2)
        val safeWidth = widthPx.coerceAtMost(960)
        val safeHeight = rawHeight.coerceIn(1, 480)
        // Enforce Binder-safe per-bitmap memory budget (ARGB_8888 = 4 bytes/px)
        val scale = if (safeWidth * safeHeight * 4 > MAX_BITMAP_BYTES) {
            kotlin.math.sqrt(MAX_BITMAP_BYTES.toDouble() / (safeWidth * safeHeight * 4).toDouble()).toFloat()
        } else {
            1f
        }

        val targetW = max(1, (safeWidth * scale).toInt())
        val targetH = max(1, (safeHeight * scale).toInt())

        val bitmap = runCatching {
            Bitmap.createBitmap(targetW, targetH, Bitmap.Config.ARGB_8888).also { bmp ->
                val canvas = Canvas(bmp)
                if (scale < 1f) {
                    canvas.scale(scale, scale)
                }
                canvas.translate(0f, verticalPadPx.toFloat())
                layout.draw(canvas)
            }
        }.getOrNull() ?: return null

        val maxSideBytes = min(bitmap.allocationByteCount, MAX_BITMAP_BYTES)
        if (maxSideBytes > 0 && bitmap.allocationByteCount <= MAX_BITMAP_BYTES) {
            bitmapCache.put(key, bitmap)
        }
        return bitmap
    }

    fun clearCache() {
        bitmapCache.evictAll()
    }
}
