package work.webart.capacitorjs.plugins.googlemaps

import org.json.JSONObject

/** A marker's full state as JavaScript sends it (see `BridgeMarker` in `src/bridge.ts`). */
data class MarkerSpec(
    val id: String,
    val lat: Double,
    val lng: Double,
    val icon: String?,
    val anchorX: Float,
    val anchorY: Float,
    /** CSS pixels: the icon is drawn this far right and down from the position (markers on the same spot). */
    val offsetX: Float,
    val offsetY: Float,
    val title: String?,
    val snippet: String?,
    val zIndex: Float,
    val opacity: Float,
    val rotation: Float,
    val flat: Boolean,
    val draggable: Boolean,
    val visible: Boolean
) {
    companion object {
        fun from(json: JSONObject): MarkerSpec {
            val id = json.optString("id", "")
            require(id.isNotEmpty()) { "A marker has no id" }
            val lat = json.optDouble("lat", Double.NaN)
            val lng = json.optDouble("lng", Double.NaN)
            require(!lat.isNaN() && !lng.isNaN()) { "Marker \"$id\" has no position" }
            return MarkerSpec(
                id = id,
                lat = lat,
                lng = lng,
                icon = text(json, "icon"),
                anchorX = json.optDouble("anchorX", 0.5).toFloat(),
                anchorY = json.optDouble("anchorY", 1.0).toFloat(),
                offsetX = json.optDouble("offsetX", 0.0).toFloat(),
                offsetY = json.optDouble("offsetY", 0.0).toFloat(),
                title = text(json, "title"),
                snippet = text(json, "snippet"),
                zIndex = json.optDouble("zIndex", 0.0).toFloat(),
                opacity = json.optDouble("opacity", 1.0).toFloat().coerceIn(0f, 1f),
                rotation = json.optDouble("rotation", 0.0).toFloat(),
                flat = json.optBoolean("flat", false),
                draggable = json.optBoolean("draggable", false),
                visible = json.optBoolean("visible", true)
            )
        }

        private fun text(json: JSONObject, name: String): String? =
            if (json.has(name) && !json.isNull(name)) json.optString(name).takeIf { it.isNotEmpty() } else null
    }
}
