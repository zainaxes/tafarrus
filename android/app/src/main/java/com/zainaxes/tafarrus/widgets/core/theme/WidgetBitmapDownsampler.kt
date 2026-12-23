package com.zainaxes.tafarrus.widgets.core.theme

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.Paint
import android.util.LruCache
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import kotlin.math.min

/**
 * Downsamples and desaturates widget thumbnails to keep cumulative RemoteViews payloads
 * well below Android's 1MB Binder transaction limit.
 */
object WidgetBitmapDownsampler {
    const val DEFAULT_MAX_PX = 160
    const val HARD_MAX_PX = 192
    private const val MAX_DOWNLOAD_BYTES = 1_500_000
    private const val CACHE_BYTES = 1_500_000

    private val cache = object : LruCache<String, Bitmap>(CACHE_BYTES) {
        override fun sizeOf(key: String, value: Bitmap): Int = value.allocationByteCount
    }

    fun loadMonochromeThumbnail(
        urlOrPath: String?,
        targetPx: Int = DEFAULT_MAX_PX
    ): Bitmap? {
        val raw = urlOrPath?.trim().orEmpty()
        if (raw.isEmpty()) return null
        val clampedPx = targetPx.coerceIn(72, HARD_MAX_PX)
        val cacheKey = "$raw|$clampedPx"

        cache.get(cacheKey)?.takeIf { !it.isRecycled }?.let { return it }

        val bytes = when {
            raw.startsWith("https://", ignoreCase = true) -> downloadHttpsBytes(raw)
            raw.startsWith("/") || raw.startsWith("file://", ignoreCase = true) -> readLocalBytes(raw)
            else -> null
        } ?: return null

        val result = decodeSquareMonochrome(bytes, clampedPx) ?: return null
        cache.put(cacheKey, result)
        return result
    }

    fun decodeSquareMonochrome(data: ByteArray, targetPx: Int = DEFAULT_MAX_PX): Bitmap? {
        val clampedPx = targetPx.coerceIn(72, HARD_MAX_PX)
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(data, 0, data.size, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null

        var sampleSize = 1
        while ((bounds.outWidth / sampleSize) > clampedPx * 2 ||
            (bounds.outHeight / sampleSize) > clampedPx * 2
        ) {
            sampleSize *= 2
        }

        val opts = BitmapFactory.Options().apply {
            inSampleSize = sampleSize
            inPreferredConfig = Bitmap.Config.RGB_565
        }
        val decoded = BitmapFactory.decodeByteArray(data, 0, data.size, opts) ?: return null
        val side = min(decoded.width, decoded.height)
        val x = (decoded.width - side) / 2
        val y = (decoded.height - side) / 2
        val square = Bitmap.createBitmap(decoded, x, y, side, side)
        if (square !== decoded) decoded.recycle()

        val scaled = if (side > clampedPx) {
            Bitmap.createScaledBitmap(square, clampedPx, clampedPx, true).also {
                if (it !== square) square.recycle()
            }
        } else {
            square
        }

        val mono = Bitmap.createBitmap(scaled.width, scaled.height, Bitmap.Config.RGB_565)
        val canvas = Canvas(mono)
        val matrix = ColorMatrix().apply { setSaturation(0f) }
        val paint = Paint(Paint.FILTER_BITMAP_FLAG).apply {
            colorFilter = ColorMatrixColorFilter(matrix)
        }
        canvas.drawBitmap(scaled, 0f, 0f, paint)
        scaled.recycle()
        return mono
    }

    private fun readLocalBytes(raw: String): ByteArray? {
        val path = if (raw.startsWith("file://", ignoreCase = true)) {
            raw.removePrefix("file://")
        } else {
            raw
        }
        val file = File(path)
        if (!file.exists() || !file.canRead() || file.length() > MAX_DOWNLOAD_BYTES) return null
        return runCatching { file.readBytes() }.getOrNull()
    }

    private fun downloadHttpsBytes(urlStr: String): ByteArray? {
        var conn: HttpURLConnection? = null
        return try {
            val url = URL(urlStr)
            if (!url.protocol.equals("https", ignoreCase = true)) return null
            conn = (url.openConnection() as HttpURLConnection).apply {
                instanceFollowRedirects = true
                connectTimeout = 5_000
                readTimeout = 5_000
                setRequestProperty("User-Agent", "TaffarusWidget/1.0")
            }
            if (conn.responseCode != HttpURLConnection.HTTP_OK) return null
            conn.inputStream.use { input -> readBounded(input, MAX_DOWNLOAD_BYTES) }
        } catch (_: Exception) {
            null
        } finally {
            conn?.disconnect()
        }
    }

    private fun readBounded(input: InputStream, limit: Int): ByteArray? {
        val out = ByteArrayOutputStream()
        val buf = ByteArray(8192)
        var total = 0
        while (true) {
            val read = input.read(buf)
            if (read <= 0) break
            total += read
            if (total > limit) return null
            out.write(buf, 0, read)
        }
        return out.toByteArray()
    }
}
