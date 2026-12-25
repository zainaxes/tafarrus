package com.zainaxes.tafarrus.widgets.core.theme

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.Rect
import android.graphics.RectF
import android.util.LruCache
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import kotlin.math.min

/**
 * Safe asynchronous bitmap loader and downsampler for Android widgets.
 * Caps outputs at <= 300px to keep RemoteViews Binder payloads safely below 1MB
 * and prevent TransactionTooLargeException crashes.
 */
object WidgetBitmapDownsampler {
    const val DEFAULT_MAX_PX = 200
    const val HARD_MAX_PX = 300
    private const val MAX_DOWNLOAD_BYTES = 2_000_000
    private const val CACHE_BYTES = 4_000_000
    private const val BASE_ORIGIN = "https://taffarus.com"

    private val cache = object : LruCache<String, Bitmap>(CACHE_BYTES) {
        override fun sizeOf(key: String, value: Bitmap): Int = value.allocationByteCount
    }

    /**
     * Resolves relative paths (e.g. /images/tadabbur-covers/sahih-bukhari.webp) and http://
     * URLs into fetchable HTTPS URLs.
     */
    @JvmStatic
    fun resolveAbsoluteUrl(raw: String?): String {
        val clean = raw?.trim().orEmpty()
        if (clean.isEmpty()) return ""
        return when {
            clean.startsWith("https://", ignoreCase = true) -> clean
            clean.startsWith("file://", ignoreCase = true) || clean.startsWith("/data/") || clean.startsWith("/storage/") -> clean
            clean.startsWith("/") -> "$BASE_ORIGIN$clean"
            clean.startsWith("http://", ignoreCase = true) -> {
                val encoded = runCatching { URLEncoder.encode(clean, Charsets.UTF_8.name()) }.getOrDefault("")
                if (encoded.isNotEmpty()) "$BASE_ORIGIN/api/img?url=$encoded" else ""
            }
            else -> ""
        }
    }

    @JvmStatic
    fun getCachedCircular(urlOrPath: String?, targetPx: Int = DEFAULT_MAX_PX): Bitmap? {
        val resolved = resolveAbsoluteUrl(urlOrPath)
        if (resolved.isEmpty()) return null
        val clampedPx = targetPx.coerceIn(72, HARD_MAX_PX)
        return cache.get("circle|$resolved|$clampedPx")?.takeIf { !it.isRecycled }
    }

    @JvmStatic
    fun loadCircularThumbnail(urlOrPath: String?, targetPx: Int = DEFAULT_MAX_PX): Bitmap? {
        val resolved = resolveAbsoluteUrl(urlOrPath)
        if (resolved.isEmpty()) return null
        val clampedPx = targetPx.coerceIn(72, HARD_MAX_PX)
        val cacheKey = "circle|$resolved|$clampedPx"
        cache.get(cacheKey)?.takeIf { !it.isRecycled }?.let { return it }

        val bytes = fetchBytes(resolved) ?: return null
        val square = decodeCenterSquare(bytes, clampedPx, Bitmap.Config.ARGB_8888) ?: return null
        val circled = cropCircle(square)
        if (circled !== square) square.recycle()
        cache.put(cacheKey, circled)
        return circled
    }

    @JvmStatic
    fun loadRoundedCoverThumbnail(
        urlOrPath: String?,
        targetPx: Int = 220,
        cornerRadiusRatio: Float = 0.12f
    ): Bitmap? {
        val resolved = resolveAbsoluteUrl(urlOrPath)
        if (resolved.isEmpty()) return null
        val clampedPx = targetPx.coerceIn(72, HARD_MAX_PX)
        val radiusKey = (cornerRadiusRatio * 100).toInt()
        val cacheKey = "round|$resolved|$clampedPx|$radiusKey"
        cache.get(cacheKey)?.takeIf { !it.isRecycled }?.let { return it }

        val bytes = fetchBytes(resolved) ?: return null
        val square = decodeCenterSquare(bytes, clampedPx, Bitmap.Config.ARGB_8888) ?: return null
        val rounded = cropRounded(square, clampedPx * cornerRadiusRatio.coerceIn(0f, 0.5f))
        if (rounded !== square) square.recycle()
        cache.put(cacheKey, rounded)
        return rounded
    }

    @JvmStatic
    fun loadMonochromeThumbnail(
        urlOrPath: String?,
        targetPx: Int = 160
    ): Bitmap? {
        val resolved = resolveAbsoluteUrl(urlOrPath)
        if (resolved.isEmpty()) return null
        val clampedPx = targetPx.coerceIn(72, HARD_MAX_PX)
        val cacheKey = "mono|$resolved|$clampedPx"
        cache.get(cacheKey)?.takeIf { !it.isRecycled }?.let { return it }

        val bytes = fetchBytes(resolved) ?: return null
        val result = decodeSquareMonochrome(bytes, clampedPx) ?: return null
        cache.put(cacheKey, result)
        return result
    }

    fun decodeSquareMonochrome(data: ByteArray, targetPx: Int = 160): Bitmap? {
        val clampedPx = targetPx.coerceIn(72, HARD_MAX_PX)
        val scaled = decodeCenterSquare(data, clampedPx, Bitmap.Config.RGB_565) ?: return null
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

    private fun decodeCenterSquare(
        data: ByteArray,
        targetPx: Int,
        config: Bitmap.Config
    ): Bitmap? {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(data, 0, data.size, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null

        var sampleSize = 1
        while ((bounds.outWidth / sampleSize) > targetPx * 2 ||
            (bounds.outHeight / sampleSize) > targetPx * 2
        ) {
            sampleSize *= 2
        }

        val opts = BitmapFactory.Options().apply {
            inSampleSize = sampleSize
            inPreferredConfig = config
        }
        val decoded = BitmapFactory.decodeByteArray(data, 0, data.size, opts) ?: return null
        val side = min(decoded.width, decoded.height)
        val x = (decoded.width - side) / 2
        val y = (decoded.height - side) / 2
        val square = Bitmap.createBitmap(decoded, x, y, side, side)
        if (square !== decoded) decoded.recycle()

        return if (side > targetPx) {
            Bitmap.createScaledBitmap(square, targetPx, targetPx, true).also {
                if (it !== square) square.recycle()
            }
        } else {
            square
        }
    }

    private fun cropCircle(src: Bitmap): Bitmap {
        val size = min(src.width, src.height)
        val out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(out)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
        val radius = size / 2f
        canvas.drawCircle(radius, radius, radius, paint)
        paint.xfermode = PorterDuffXfermode(PorterDuff.Mode.SRC_IN)
        val dst = Rect(0, 0, size, size)
        canvas.drawBitmap(src, null, dst, paint)
        return out
    }

    private fun cropRounded(src: Bitmap, radiusPx: Float): Bitmap {
        val out = Bitmap.createBitmap(src.width, src.height, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(out)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
        val rect = Rect(0, 0, src.width, src.height)
        canvas.drawRoundRect(RectF(rect), radiusPx, radiusPx, paint)
        paint.xfermode = PorterDuffXfermode(PorterDuff.Mode.SRC_IN)
        canvas.drawBitmap(src, rect, rect, paint)
        return out
    }

    private fun fetchBytes(resolved: String): ByteArray? = when {
        resolved.startsWith("https://", ignoreCase = true) -> downloadHttpsBytes(resolved)
        resolved.startsWith("/") || resolved.startsWith("file://", ignoreCase = true) -> readLocalBytes(resolved)
        else -> null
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
