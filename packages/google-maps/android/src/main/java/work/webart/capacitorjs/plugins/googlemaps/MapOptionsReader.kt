package work.webart.capacitorjs.plugins.googlemaps

import com.google.android.gms.maps.GoogleMap
import com.google.android.gms.maps.model.CameraPosition
import com.google.android.gms.maps.model.LatLng
import com.google.android.gms.maps.model.LatLngBounds
import org.json.JSONArray
import org.json.JSONObject

/** Reads the JSON of `MapOptions`, `CameraPosition` and friends (see `src/definitions.ts`). */
object MapOptionsReader {
    fun latLng(json: JSONObject?): LatLng? {
        if (json == null || !json.has("lat") || !json.has("lng")) return null
        val lat = json.optDouble("lat", Double.NaN)
        val lng = json.optDouble("lng", Double.NaN)
        return if (lat.isNaN() || lng.isNaN()) null else LatLng(lat, lng)
    }

    fun bounds(json: JSONObject?): LatLngBounds? {
        val southwest = latLng(json?.optJSONObject("southwest")) ?: return null
        val northeast = latLng(json?.optJSONObject("northeast")) ?: return null
        return LatLngBounds(southwest, northeast)
    }

    /** A camera position from [json], with every missing field taken from [current]. */
    fun camera(json: JSONObject?, current: CameraPosition): CameraPosition {
        if (json == null) return current
        return CameraPosition.Builder(current)
            .apply {
                latLng(json.optJSONObject("target"))?.let { target(it) }
                optFloat(json, "zoom")?.let { zoom(it) }
                optFloat(json, "bearing")?.let { bearing(it) }
                optFloat(json, "tilt")?.let { tilt(it.coerceIn(0f, 90f)) }
            }
            .build()
    }

    fun mapType(value: String?): Int? =
        when (value) {
            "normal" -> GoogleMap.MAP_TYPE_NORMAL
            "satellite" -> GoogleMap.MAP_TYPE_SATELLITE
            "hybrid" -> GoogleMap.MAP_TYPE_HYBRID
            "terrain" -> GoogleMap.MAP_TYPE_TERRAIN
            "none" -> GoogleMap.MAP_TYPE_NONE
            else -> null
        }

    fun styles(array: JSONArray?): String? = array?.toString()

    fun optFloat(json: JSONObject?, name: String): Float? {
        if (json == null || !json.has(name) || json.isNull(name)) return null
        val value = json.optDouble(name, Double.NaN)
        return if (value.isNaN()) null else value.toFloat()
    }

    fun optBoolean(json: JSONObject?, name: String): Boolean? {
        if (json == null || !json.has(name) || json.isNull(name)) return null
        return json.optBoolean(name)
    }

    fun cameraJson(position: CameraPosition): JSONObject =
        JSONObject()
            .put("target", latLngJson(position.target))
            .put("zoom", position.zoom.toDouble())
            .put("bearing", position.bearing.toDouble())
            .put("tilt", position.tilt.toDouble())

    fun latLngJson(latLng: LatLng): JSONObject = JSONObject().put("lat", latLng.latitude).put("lng", latLng.longitude)

    fun boundsJson(bounds: LatLngBounds): JSONObject =
        JSONObject().put("southwest", latLngJson(bounds.southwest)).put("northeast", latLngJson(bounds.northeast))
}
