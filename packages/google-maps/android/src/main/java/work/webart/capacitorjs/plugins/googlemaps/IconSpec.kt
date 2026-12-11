package work.webart.capacitorjs.plugins.googlemaps

import java.net.URLDecoder
import java.nio.charset.StandardCharsets
import java.util.Base64
import org.json.JSONObject

/** An icon image as JavaScript describes it (see `BridgeIcon` in `src/bridge.ts`). Sizes are in CSS pixels. */
data class IconSpec(val kind: String, val source: String, val width: Double?, val height: Double?) {
    companion object {
        fun from(json: JSONObject): IconSpec {
            val width = json.optDouble("width", Double.NaN)
            val height = json.optDouble("height", Double.NaN)
            val sized = !width.isNaN() && !height.isNaN() && width > 0 && height > 0
            return IconSpec(
                json.optString("kind", "url"),
                json.optString("source", ""),
                if (sized) width else null,
                if (sized) height else null
            )
        }
    }
}

/** The bytes of an image and whether they are SVG. */
class IconData(val bytes: ByteArray, val isSvg: Boolean)

object IconSources {
    private const val FILE_PREFIX = "_capacitor_file_/"

    /** Decodes a `data:` URL. Throws [IllegalArgumentException] when it is malformed. */
    fun decodeDataUrl(url: String): IconData {
        val comma = url.indexOf(',')
        require(url.startsWith("data:", ignoreCase = true) && comma > 0) { "Malformed data URL" }
        val meta = url.substring(5, comma).lowercase()
        val payload = url.substring(comma + 1)
        val bytes = if (meta.endsWith(";base64")) {
            Base64.getMimeDecoder().decode(payload)
        } else {
            URLDecoder.decode(payload.replace("+", "%2B"), StandardCharsets.UTF_8).toByteArray(StandardCharsets.UTF_8)
        }
        val isSvg = meta.startsWith("image/svg+xml") || (!meta.startsWith("image/") && looksLikeSvg(bytes))
        return IconData(bytes, isSvg)
    }

    /** Whether the bytes start, after white space and a byte order mark, with `<` (SVG or XML, never PNG or JPEG). */
    fun looksLikeSvg(bytes: ByteArray): Boolean {
        var i = 0
        if (bytes.size >= 3 && bytes[0] == 0xEF.toByte() && bytes[1] == 0xBB.toByte() && bytes[2] == 0xBF.toByte()) i = 3
        while (i < bytes.size && bytes[i].toInt().toChar().isWhitespace()) i++
        return i < bytes.size && bytes[i] == '<'.code.toByte()
    }

    /** The absolute path of a file served by Capacitor (`/_capacitor_file_/...`), or null for a web asset. */
    fun devicePath(assetPath: String): String? = if (assetPath.startsWith(FILE_PREFIX)) "/" + assetPath.substring(FILE_PREFIX.length) else null

    /**
     * The size in CSS pixels to draw an icon at: the size JavaScript asked for, else the image's own size, else 32 by
     * 32. [intrinsicWidth] and [intrinsicHeight] are null or not positive when the image does not say.
     */
    fun targetSize(spec: IconSpec, intrinsicWidth: Double?, intrinsicHeight: Double?): Pair<Double, Double> {
        if (spec.width != null && spec.height != null) return spec.width to spec.height
        val w = intrinsicWidth?.takeIf { it > 0 && it.isFinite() }
        val h = intrinsicHeight?.takeIf { it > 0 && it.isFinite() }
        return when {
            w != null && h != null -> w to h
            w != null -> w to w
            h != null -> h to h
            else -> 32.0 to 32.0
        }
    }

    /** Device pixels for a CSS size, at least 1 and at most [MAX_PIXELS] per side. */
    fun pixels(css: Double, density: Double): Int = (css * density).let { Math.round(it).toInt() }.coerceIn(1, MAX_PIXELS)

    const val MAX_PIXELS = 1024
}
