package work.webart.capacitorjs.plugins.googlemaps

import org.json.JSONArray
import org.json.JSONObject

/** A rectangle in CSS pixels, in document coordinates. */
data class CssRect(val x: Double, val y: Double, val width: Double, val height: Double) {
    val isEmpty: Boolean
        get() = width <= 0 || height <= 0

    fun contains(px: Double, py: Double): Boolean = px >= x && px < x + width && py >= y && py < y + height

    companion object {
        val EMPTY = CssRect(0.0, 0.0, 0.0, 0.0)

        fun from(json: JSONObject?): CssRect {
            if (json == null) return EMPTY
            return CssRect(
                json.optDouble("x", 0.0),
                json.optDouble("y", 0.0),
                json.optDouble("width", 0.0),
                json.optDouble("height", 0.0)
            )
        }
    }
}

/**
 * Where a map element is in the page, as JavaScript measured it (see `BridgeLayout` in `src/bridge.ts`). A touch at a
 * document point belongs to the map when it is inside [clip] and outside every occluder.
 */
data class MapLayout(val visible: Boolean, val map: CssRect, val clip: CssRect, val occluders: List<CssRect>) {
    fun accepts(px: Double, py: Double): Boolean {
        if (!visible || !clip.contains(px, py)) return false
        return occluders.none { it.contains(px, py) }
    }

    companion object {
        val HIDDEN = MapLayout(false, CssRect.EMPTY, CssRect.EMPTY, emptyList())

        fun from(json: JSONObject?): MapLayout {
            if (json == null) return HIDDEN
            val occluders = ArrayList<CssRect>()
            val array: JSONArray? = json.optJSONArray("occluders")
            if (array != null) {
                for (i in 0 until array.length()) {
                    occluders.add(CssRect.from(array.optJSONObject(i)))
                }
            }
            return MapLayout(
                json.optBoolean("visible", false),
                CssRect.from(json.optJSONObject("map")),
                CssRect.from(json.optJSONObject("clip")),
                occluders
            )
        }
    }
}

/**
 * Converts between document CSS pixels and the pixels of the WebView's parent. [density] is device pixels per CSS
 * pixel, [scrollX] and [scrollY] the WebView's own scroll in device pixels, [originX] and [originY] the WebView's
 * position in its parent.
 */
data class PageTransform(
    val density: Double,
    val scrollX: Double,
    val scrollY: Double,
    val originX: Double,
    val originY: Double
) {
    fun toParentX(cssX: Double): Double = originX + cssX * density - scrollX

    fun toParentY(cssY: Double): Double = originY + cssY * density - scrollY

    fun toDocumentX(parentX: Double): Double = (parentX - originX + scrollX) / density

    fun toDocumentY(parentY: Double): Double = (parentY - originY + scrollY) / density
}
