package work.webart.capacitorjs.plugins.googlemaps

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.util.LruCache
import com.caverock.androidsvg.RenderOptions
import com.caverock.androidsvg.SVG
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.cancel
import kotlinx.coroutines.withContext

/**
 * Loads and renders marker icons off the main thread, once per icon key, and keeps the bitmaps in a memory-bounded
 * cache shared by every map. Requests for a key that is already loading wait for the same work.
 */
class IconLoader(private val context: Context) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val loading = HashMap<String, Deferred<Bitmap>>()
    private val cache = object : LruCache<String, Bitmap>(cacheBytes()) {
        override fun sizeOf(key: String, value: Bitmap): Int = value.allocationByteCount
    }

    /** The bitmap of [key] if it is in memory. Main thread only. */
    fun cached(key: String): Bitmap? = cache.get(key)

    /** Loads [key], or waits for the load already running. Main thread only; throws when the image cannot be used. */
    suspend fun load(key: String, spec: IconSpec): Bitmap {
        cache.get(key)?.let { return it }
        val running = loading[key] ?: scope.async {
            try {
                val bitmap = withContext(Dispatchers.IO) { render(spec) }
                cache.put(key, bitmap)
                bitmap
            } finally {
                loading.remove(key)
            }
        }.also { loading[key] = it }
        return running.await()
    }

    fun clear() {
        scope.cancel()
        loading.clear()
        cache.evictAll()
    }

    private fun render(spec: IconSpec): Bitmap {
        val data = read(spec)
        val density = context.resources.displayMetrics.density.toDouble()
        return if (data.isSvg) renderSvg(String(data.bytes, Charsets.UTF_8), spec, density) else renderRaster(data.bytes, spec, density)
    }

    private fun read(spec: IconSpec): IconData =
        when (spec.kind) {
            "svg" -> IconData(spec.source.toByteArray(Charsets.UTF_8), true)
            "asset" -> {
                val path = IconSources.devicePath(spec.source)
                val bytes = if (path != null) {
                    File(path).readBytes()
                } else {
                    context.assets.open("public/" + spec.source).use { it.readBytes() }
                }
                IconData(bytes, spec.source.endsWith(".svg", ignoreCase = true) || IconSources.looksLikeSvg(bytes))
            }
            else -> {
                if (spec.source.startsWith("data:", ignoreCase = true)) {
                    IconSources.decodeDataUrl(spec.source)
                } else {
                    download(spec.source)
                }
            }
        }

    private fun download(url: String): IconData {
        val connection = URL(url).openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = TIMEOUT_MS
            connection.readTimeout = TIMEOUT_MS
            connection.instanceFollowRedirects = true
            val status = connection.responseCode
            if (status !in 200..299) throw IllegalStateException("HTTP $status")
            val bytes = connection.inputStream.use { it.readBytes() }
            val type = connection.contentType?.lowercase() ?: ""
            val isSvg = type.startsWith("image/svg+xml") ||
                (!type.startsWith("image/") && (url.substringBefore('?').endsWith(".svg", true) || IconSources.looksLikeSvg(bytes)))
            return IconData(bytes, isSvg)
        } finally {
            connection.disconnect()
        }
    }

    private fun renderSvg(text: String, spec: IconSpec, density: Double): Bitmap {
        val svg = SVG.getFromString(text)
        val box = svg.documentViewBox
        val docWidth = svg.documentWidth.toDouble().takeIf { it > 0 }
        val docHeight = svg.documentHeight.toDouble().takeIf { it > 0 }
        val (cssWidth, cssHeight) = IconSources.targetSize(
            spec,
            docWidth ?: box?.width()?.toDouble(),
            docHeight ?: box?.height()?.toDouble()
        )
        if (box == null && docWidth != null && docHeight != null) {
            // Without a viewBox the drawing does not scale to the bitmap.
            svg.setDocumentViewBox(0f, 0f, docWidth.toFloat(), docHeight.toFloat())
        }
        val width = IconSources.pixels(cssWidth, density)
        val height = IconSources.pixels(cssHeight, density)
        val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        svg.renderToCanvas(Canvas(bitmap), RenderOptions().viewPort(0f, 0f, width.toFloat(), height.toFloat()))
        return bitmap
    }

    private fun renderRaster(bytes: ByteArray, spec: IconSpec, density: Double): Bitmap {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw IllegalArgumentException("Not an image")
        // Without a size, one image pixel is one CSS pixel, as on the web.
        val (cssWidth, cssHeight) = IconSources.targetSize(spec, bounds.outWidth.toDouble(), bounds.outHeight.toDouble())
        val width = IconSources.pixels(cssWidth, density)
        val height = IconSources.pixels(cssHeight, density)
        var sample = 1
        while (bounds.outWidth / (sample * 2) >= width && bounds.outHeight / (sample * 2) >= height) sample *= 2
        val decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample })
            ?: throw IllegalArgumentException("Not an image")
        if (decoded.width == width && decoded.height == height) return decoded
        val scaled = Bitmap.createScaledBitmap(decoded, width, height, true)
        if (scaled !== decoded) decoded.recycle()
        return scaled
    }

    private companion object {
        const val TIMEOUT_MS = 15_000

        fun cacheBytes(): Int = (Runtime.getRuntime().maxMemory() / 8).coerceAtMost(64L * 1024 * 1024).toInt()
    }
}
