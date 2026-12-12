package work.webart.capacitorjs.plugins.googlemaps

import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.content.Context
import android.util.Log
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import com.google.android.gms.maps.CameraUpdate
import com.google.android.gms.maps.CameraUpdateFactory
import com.google.android.gms.maps.GoogleMap
import com.google.android.gms.maps.GoogleMapOptions
import com.google.android.gms.maps.MapView
import com.google.android.gms.maps.model.BitmapDescriptor
import com.google.android.gms.maps.model.BitmapDescriptorFactory
import com.google.android.gms.maps.model.CameraPosition
import com.google.android.gms.maps.model.LatLng
import com.google.android.gms.maps.model.LatLngBounds
import com.google.android.gms.maps.model.MapColorScheme
import com.google.android.gms.maps.model.MapStyleOptions
import com.google.android.gms.maps.model.Marker
import com.google.android.gms.maps.model.MarkerOptions
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import org.json.JSONObject

/**
 * One native map. It lives in [host], a view under the WebView placed where the map element is, and clips the map to
 * the visible part of the element. Every method runs on the main thread.
 */
class MapController(
    private val context: Context,
    val id: String,
    private val icons: IconLoader,
    private val emit: (type: String, data: JSONObject) -> Unit
) {
    private class MarkerEntry(var spec: MarkerSpec, val marker: Marker) {
        var animator: ValueAnimator? = null
        var iconPending: String? = null

        /** Inside a cluster: kept on the map but not drawn. */
        var hidden = false

        /** Size of the icon in pixels, once known; the anchor needs it to turn an offset into a fraction. */
        var iconWidth = 0
        var iconHeight = 0
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val host = FrameLayout(context)
    private lateinit var mapView: MapView
    private var map: GoogleMap? = null
    private var layout = MapLayout.HIDDEN
    private var events: Set<String> = emptySet()
    private val markers = HashMap<String, MarkerEntry>()
    private val iconSpecs = HashMap<String, IconSpec>()
    private val descriptors = HashMap<String, BitmapDescriptor>()
    private val iconSizes = HashMap<String, Pair<Int, Int>>()
    private val density = context.resources.displayMetrics.density
    private var destroyed = false

    /** The view to add under the WebView. */
    val view: View
        get() = host

    /** Creates the map view; [onReady] runs once the map can be used, or with the error that stopped it. */
    fun create(options: JSONObject, layout: MapLayout, transform: PageTransform, started: Boolean, resumed: Boolean, onReady: (Throwable?) -> Unit) {
        val camera = MapOptionsReader.camera(options.optJSONObject("camera"), CameraPosition(LatLng(0.0, 0.0), 2f, 0f, 0f))
        val googleOptions = GoogleMapOptions().camera(camera)
        options.optString("mapId").takeIf { it.isNotEmpty() }?.let { googleOptions.mapId(it) }
        MapOptionsReader.mapType(options.optString("mapType", ""))?.let { googleOptions.mapType(it) }
        mapView = MapView(context, googleOptions)
        host.clipChildren = true
        host.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
        host.addView(mapView, FrameLayout.LayoutParams(0, 0))
        setLayout(layout, transform)
        mapView.onCreate(null)
        if (started) mapView.onStart()
        if (resumed) mapView.onResume()
        mapView.getMapAsync { googleMap ->
            if (destroyed) return@getMapAsync
            try {
                map = googleMap
                googleMap.uiSettings.isMapToolbarEnabled = false
                googleMap.uiSettings.isZoomControlsEnabled = false
                googleMap.uiSettings.isIndoorLevelPickerEnabled = false
                googleMap.isIndoorEnabled = false
                applyOptions(options)
                listen(googleMap)
                onReady(null)
            } catch (error: Throwable) {
                onReady(error)
            }
        }
    }

    fun setLayout(layout: MapLayout, transform: PageTransform) {
        this.layout = layout
        host.visibility = if (layout.visible) View.VISIBLE else View.INVISIBLE
        val hostParams = host.layoutParams
        val clipWidth = Math.round(layout.clip.width * transform.density).toInt().coerceAtLeast(1)
        val clipHeight = Math.round(layout.clip.height * transform.density).toInt().coerceAtLeast(1)
        if (hostParams == null) {
            host.layoutParams = ViewGroup.LayoutParams(clipWidth, clipHeight)
        } else if (hostParams.width != clipWidth || hostParams.height != clipHeight) {
            hostParams.width = clipWidth
            hostParams.height = clipHeight
            host.layoutParams = hostParams
        }
        val mapParams = mapView.layoutParams
        val mapWidth = Math.round(layout.map.width * transform.density).toInt().coerceAtLeast(1)
        val mapHeight = Math.round(layout.map.height * transform.density).toInt().coerceAtLeast(1)
        if (mapParams.width != mapWidth || mapParams.height != mapHeight) {
            mapParams.width = mapWidth
            mapParams.height = mapHeight
            mapView.layoutParams = mapParams
        }
        mapView.translationX = ((layout.map.x - layout.clip.x) * transform.density).toFloat()
        mapView.translationY = ((layout.map.y - layout.clip.y) * transform.density).toFloat()
        follow(transform)
    }

    /** Moves the map with the WebView's own scrolling, without waiting for JavaScript. */
    fun follow(transform: PageTransform) {
        host.translationX = transform.toParentX(layout.clip.x).toFloat()
        host.translationY = transform.toParentY(layout.clip.y).toFloat()
    }

    fun accepts(documentX: Double, documentY: Double): Boolean = !destroyed && layout.accepts(documentX, documentY)

    /** Sends a touch event, in the coordinates of the host's parent, to the map. */
    fun dispatchTouch(event: MotionEvent): Boolean {
        val copy = MotionEvent.obtain(event)
        copy.offsetLocation(-(host.x + mapView.x), -(host.y + mapView.y))
        val handled = mapView.dispatchTouchEvent(copy)
        copy.recycle()
        return handled
    }

    fun setEvents(events: Set<String>) {
        this.events = events
    }

    @SuppressLint("MissingPermission")
    fun applyOptions(options: JSONObject) {
        val map = requireMap()
        MapOptionsReader.mapType(options.optString("mapType", ""))?.let { map.mapType = it }
        if (options.has("styles")) {
            val styles = options.optJSONArray("styles")
            map.setMapStyle(if (styles != null && styles.length() > 0) MapStyleOptions(styles.toString()) else null)
        }
        when (options.optString("colorScheme", "")) {
            "light" -> map.mapColorScheme = MapColorScheme.LIGHT
            "dark" -> map.mapColorScheme = MapColorScheme.DARK
            "system" -> map.mapColorScheme = MapColorScheme.FOLLOW_SYSTEM
        }
        MapOptionsReader.optFloat(options, "minZoom")?.let { map.setMinZoomPreference(it) }
        MapOptionsReader.optFloat(options, "maxZoom")?.let { map.setMaxZoomPreference(it) }
        options.optJSONObject("padding")?.let { padding ->
            val density = context.resources.displayMetrics.density
            fun px(name: String) = Math.round(padding.optDouble(name, 0.0) * density).toInt()
            map.setPadding(px("left"), px("top"), px("right"), px("bottom"))
        }
        options.optJSONObject("gestures")?.let { gestures ->
            MapOptionsReader.optBoolean(gestures, "scroll")?.let { map.uiSettings.isScrollGesturesEnabled = it }
            MapOptionsReader.optBoolean(gestures, "zoom")?.let { map.uiSettings.isZoomGesturesEnabled = it }
            MapOptionsReader.optBoolean(gestures, "rotate")?.let { map.uiSettings.isRotateGesturesEnabled = it }
            MapOptionsReader.optBoolean(gestures, "tilt")?.let { map.uiSettings.isTiltGesturesEnabled = it }
        }
        options.optJSONObject("controls")?.let { controls ->
            MapOptionsReader.optBoolean(controls, "zoom")?.let { map.uiSettings.isZoomControlsEnabled = it }
            MapOptionsReader.optBoolean(controls, "compass")?.let { map.uiSettings.isCompassEnabled = it }
            MapOptionsReader.optBoolean(controls, "myLocationButton")?.let { map.uiSettings.isMyLocationButtonEnabled = it }
        }
        MapOptionsReader.optBoolean(options, "myLocation")?.let { enabled ->
            try {
                map.isMyLocationEnabled = enabled
            } catch (error: SecurityException) {
                throw IllegalStateException("The app has no location permission", error)
            }
        }
        MapOptionsReader.optBoolean(options, "traffic")?.let { map.isTrafficEnabled = it }
        MapOptionsReader.optBoolean(options, "buildings")?.let { map.isBuildingsEnabled = it }
        MapOptionsReader.optBoolean(options, "indoor")?.let { map.isIndoorEnabled = it }
    }

    /** Moves the camera; [done] runs when it arrives or another move interrupts it. */
    fun setCamera(camera: JSONObject?, duration: Int, done: () -> Unit) {
        val map = requireMap()
        val update = CameraUpdateFactory.newCameraPosition(MapOptionsReader.camera(camera, map.cameraPosition))
        move(map, update, duration, done)
    }

    fun fitBounds(bounds: LatLngBounds, padding: Double, duration: Int, done: () -> Unit) {
        val map = requireMap()
        val density = context.resources.displayMetrics.density
        val paddingPx = Math.round(padding * density).toInt()
        val update = if (mapView.width > 0 && mapView.height > 0) {
            CameraUpdateFactory.newLatLngBounds(bounds, paddingPx)
        } else {
            // Not laid out yet: use the size the layout asked for.
            val params = mapView.layoutParams
            CameraUpdateFactory.newLatLngBounds(bounds, params.width.coerceAtLeast(1), params.height.coerceAtLeast(1), paddingPx)
        }
        move(map, update, duration, done)
    }

    fun camera(): JSONObject = MapOptionsReader.cameraJson(requireMap().cameraPosition)

    fun bounds(): JSONObject = MapOptionsReader.boundsJson(requireMap().projection.visibleRegion.latLngBounds)

    /** Applies one `applyMarkers` call. Every marker is checked before anything changes. */
    fun applyMarkers(
        iconsJson: JSONObject?,
        add: List<MarkerSpec>,
        update: List<MarkerSpec>,
        remove: List<String>,
        hide: List<String>,
        show: List<String>,
        duration: Int
    ) {
        val map = requireMap()
        iconsJson?.keys()?.forEach { key -> iconsJson.optJSONObject(key)?.let { iconSpecs[key] = IconSpec.from(it) } }
        for (id in remove) {
            markers.remove(id)?.let { entry ->
                entry.animator?.cancel()
                entry.marker.remove()
            }
        }
        for (spec in add) {
            markers[spec.id]?.let { entry ->
                // JavaScript checked the id; a leftover marker from a failed call is replaced.
                entry.animator?.cancel()
                entry.marker.remove()
            }
            val marker = map.addMarker(
                MarkerOptions()
                    .position(LatLng(spec.lat, spec.lng))
                    .visible(false)
            ) ?: continue
            marker.tag = spec.id
            val entry = MarkerEntry(spec, marker)
            markers[spec.id] = entry
            applyMarker(entry, spec, true)
        }
        for (spec in update) {
            val entry = markers[spec.id] ?: continue
            val previous = entry.spec
            val moved = previous.lat != spec.lat || previous.lng != spec.lng
            applyMarker(entry, spec, previous.icon != spec.icon)
            if (moved) moveMarker(entry, LatLng(spec.lat, spec.lng), duration)
        }
        for (id in hide) markers[id]?.let { it.hidden = true; refreshVisibility(it) }
        for (id in show) markers[id]?.let { it.hidden = false; refreshVisibility(it) }
    }

    fun onStart() = mapView.onStart()

    fun onResume() = mapView.onResume()

    fun onPause() = mapView.onPause()

    fun onStop() = mapView.onStop()

    fun destroy() {
        if (destroyed) return
        destroyed = true
        scope.cancel()
        markers.values.forEach { it.animator?.cancel() }
        markers.clear()
        map?.let { map ->
            map.setOnMapClickListener(null)
            map.setOnMapLongClickListener(null)
            map.setOnCameraMoveStartedListener(null)
            map.setOnCameraMoveListener(null)
            map.setOnCameraIdleListener(null)
            map.setOnMarkerClickListener(null)
            map.setOnMarkerDragListener(null)
            map.setOnInfoWindowClickListener(null)
            map.setOnPoiClickListener(null)
            map.setOnMyLocationButtonClickListener(null)
            map.clear()
        }
        map = null
        mapView.onPause()
        mapView.onStop()
        mapView.onDestroy()
        (host.parent as? ViewGroup)?.removeView(host)
    }

    private fun requireMap(): GoogleMap = map ?: throw IllegalStateException("The map \"$id\" is not ready or was destroyed")

    private fun move(map: GoogleMap, update: CameraUpdate, duration: Int, done: () -> Unit) {
        if (duration < 0) {
            map.moveCamera(update)
            done()
            return
        }
        val callback = object : GoogleMap.CancelableCallback {
            override fun onFinish() = done()

            override fun onCancel() = done()
        }
        if (duration == 0) map.animateCamera(update, callback) else map.animateCamera(update, duration, callback)
    }

    private fun applyMarker(entry: MarkerEntry, spec: MarkerSpec, iconChanged: Boolean) {
        val marker = entry.marker
        entry.spec = spec
        applyAnchor(entry)
        marker.title = spec.title
        marker.snippet = spec.snippet
        marker.zIndex = spec.zIndex
        marker.alpha = spec.opacity
        marker.rotation = spec.rotation
        marker.isFlat = spec.flat
        marker.isDraggable = spec.draggable
        if (iconChanged || entry.iconPending != null) {
            setIcon(entry, spec.icon)
        }
        refreshVisibility(entry)
    }

    /** A marker waiting for its icon stays hidden, so the default pin never flashes; one in a cluster too. */
    private fun refreshVisibility(entry: MarkerEntry) {
        entry.marker.isVisible = entry.spec.visible && !entry.hidden && entry.iconPending == null
    }

    /**
     * The anchor is a fraction of the icon, so an offset in pixels becomes a fraction of the icon's size: the icon is
     * drawn the offset away from the position at every zoom, and the position itself does not change.
     */
    private fun applyAnchor(entry: MarkerEntry) {
        val spec = entry.spec
        var x = spec.anchorX
        var y = spec.anchorY
        if ((spec.offsetX != 0f || spec.offsetY != 0f) && entry.iconWidth > 0 && entry.iconHeight > 0) {
            x -= spec.offsetX * density / entry.iconWidth
            y -= spec.offsetY * density / entry.iconHeight
        }
        entry.marker.setAnchor(x, y)
        // A point of the image: the offset moves the whole image, so the info window follows it unchanged.
        entry.marker.setInfoWindowAnchor(spec.anchorX, 0f)
    }

    private fun setIconSize(entry: MarkerEntry, width: Int, height: Int) {
        entry.iconWidth = width
        entry.iconHeight = height
        applyAnchor(entry)
    }

    private fun setIcon(entry: MarkerEntry, key: String?) {
        if (key == null) {
            entry.iconPending = null
            entry.marker.setIcon(null)
            defaultIconSize(entry)
            return
        }
        descriptor(key)?.let {
            entry.iconPending = null
            entry.marker.setIcon(it)
            iconSizes[key]?.let { (width, height) -> setIconSize(entry, width, height) }
            return
        }
        val spec = iconSpecs[key]
        if (spec == null) {
            entry.iconPending = null
            entry.marker.setIcon(null)
            defaultIconSize(entry)
            iconError(entry.spec.id, "Unknown icon")
            return
        }
        if (entry.iconPending == key) return
        entry.iconPending = key
        scope.launch {
            val result = runCatching { icons.load(key, spec) }
            val current = markers[entry.spec.id]
            if (current !== entry || entry.iconPending != key) return@launch
            entry.iconPending = null
            result
                .onSuccess { bitmap ->
                    val descriptor = descriptors.getOrPut(key) { BitmapDescriptorFactory.fromBitmap(bitmap) }
                    iconSizes[key] = bitmap.width to bitmap.height
                    entry.marker.setIcon(descriptor)
                    setIconSize(entry, bitmap.width, bitmap.height)
                }
                .onFailure { error ->
                    entry.marker.setIcon(null)
                    defaultIconSize(entry)
                    Log.w(TAG, "Icon of marker ${entry.spec.id} failed", error)
                    iconError(entry.spec.id, error.message ?: error.javaClass.simpleName)
                }
            refreshVisibility(entry)
        }
    }

    /** Google's default pin is about 27 by 43 density-independent pixels. */
    private fun defaultIconSize(entry: MarkerEntry) = setIconSize(entry, Math.round(27 * density), Math.round(43 * density))

    private fun descriptor(key: String): BitmapDescriptor? {
        descriptors[key]?.let { return it }
        val bitmap = icons.cached(key) ?: return null
        iconSizes[key] = bitmap.width to bitmap.height
        return BitmapDescriptorFactory.fromBitmap(bitmap).also { descriptors[key] = it }
    }

    private fun moveMarker(entry: MarkerEntry, target: LatLng, duration: Int) {
        entry.animator?.cancel()
        entry.animator = null
        if (duration <= 0) {
            entry.marker.position = target
            return
        }
        val start = entry.marker.position
        val lngDelta = ((target.longitude - start.longitude + 540) % 360) - 180
        entry.animator = ValueAnimator.ofFloat(0f, 1f).apply {
            this.duration = duration.toLong()
            addUpdateListener { animation ->
                val t = animation.animatedFraction.toDouble()
                entry.marker.position = LatLng(
                    start.latitude + (target.latitude - start.latitude) * t,
                    start.longitude + lngDelta * t
                )
            }
            start()
        }
    }

    private fun iconError(markerId: String, message: String) {
        send("iconError", JSONObject().put("markerId", markerId).put("message", message))
    }

    private fun send(type: String, data: JSONObject) {
        if (!destroyed && type in events) emit(type, data)
    }

    private fun listen(map: GoogleMap) {
        map.setOnMapClickListener { send("click", JSONObject().put("position", MapOptionsReader.latLngJson(it))) }
        map.setOnMapLongClickListener { send("longClick", JSONObject().put("position", MapOptionsReader.latLngJson(it))) }
        map.setOnCameraMoveStartedListener { reason ->
            send("cameraMoveStart", JSONObject().put("gesture", reason == GoogleMap.OnCameraMoveStartedListener.REASON_GESTURE))
        }
        map.setOnCameraMoveListener {
            if ("cameraMove" in events) send("cameraMove", JSONObject().put("camera", MapOptionsReader.cameraJson(map.cameraPosition)))
        }
        map.setOnCameraIdleListener {
            if ("cameraIdle" in events) {
                send(
                    "cameraIdle",
                    JSONObject()
                        .put("camera", MapOptionsReader.cameraJson(map.cameraPosition))
                        .put("bounds", MapOptionsReader.boundsJson(map.projection.visibleRegion.latLngBounds))
                )
            }
        }
        map.setOnMarkerClickListener { marker ->
            val id = marker.tag as? String ?: return@setOnMarkerClickListener false
            send("markerClick", JSONObject().put("markerId", id))
            // Show the info window without the default camera move to the marker, as on the web.
            if (marker.title != null || marker.snippet != null) marker.showInfoWindow()
            true
        }
        map.setOnMarkerDragListener(object : GoogleMap.OnMarkerDragListener {
            override fun onMarkerDragStart(marker: Marker) = drag("markerDragStart", marker)

            override fun onMarkerDrag(marker: Marker) = drag("markerDrag", marker)

            override fun onMarkerDragEnd(marker: Marker) {
                val id = marker.tag as? String
                markers[id]?.let { entry ->
                    // The marker stays where it was dropped.
                    entry.spec = entry.spec.copy(lat = marker.position.latitude, lng = marker.position.longitude)
                }
                drag("markerDragEnd", marker)
            }
        })
        map.setOnInfoWindowClickListener { marker ->
            (marker.tag as? String)?.let { send("infoWindowClick", JSONObject().put("markerId", it)) }
        }
        map.setOnPoiClickListener { poi ->
            send(
                "poiClick",
                JSONObject().put("position", MapOptionsReader.latLngJson(poi.latLng)).put("placeId", poi.placeId).put("name", poi.name)
            )
        }
        map.setOnMyLocationButtonClickListener {
            send("myLocationButtonClick", JSONObject())
            false
        }
    }

    private fun drag(type: String, marker: Marker) {
        val id = marker.tag as? String ?: return
        send(type, JSONObject().put("markerId", id).put("position", MapOptionsReader.latLngJson(marker.position)))
    }

    private companion object {
        const val TAG = "WawjsGoogleMaps"
    }
}
