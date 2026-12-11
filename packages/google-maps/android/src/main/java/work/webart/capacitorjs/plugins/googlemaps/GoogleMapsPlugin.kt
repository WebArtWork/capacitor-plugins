package work.webart.capacitorjs.plugins.googlemaps

import android.graphics.Color
import android.os.Handler
import android.os.Looper
import android.view.ViewGroup
import android.view.ViewTreeObserver
import androidx.lifecycle.Lifecycle
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.android.gms.maps.MapsInitializer
import org.json.JSONArray
import org.json.JSONObject

/**
 * Native Google Maps under the WebView. Every call is parsed on the plugin's thread and then runs on the main thread
 * in the order the calls arrived, and every call is resolved or rejected exactly once.
 */
@CapacitorPlugin(name = "WawjsGoogleMaps")
class GoogleMapsPlugin : Plugin() {
    private val main = Handler(Looper.getMainLooper())
    private val maps = LinkedHashMap<String, MapController>()
    private var icons: IconLoader? = null
    private var router: TouchRouter? = null
    private var scrollListener: ViewTreeObserver.OnScrollChangedListener? = null
    private var initialized = false

    @PluginMethod
    fun create(call: PluginCall) {
        val id = call.getString("id")
        if (id.isNullOrEmpty()) return call.reject("The map needs an id.", "INVALID_ARGUMENT")
        val options = call.getObject("options") ?: JSObject()
        val layout = MapLayout.from(call.getObject("layout"))
        onMain(call) {
            if (maps.containsKey(id)) return@onMain call.reject("A map with id \"$id\" already exists.", "MAP_EXISTS")
            if (!initialized) {
                MapsInitializer.initialize(context, MapsInitializer.Renderer.LATEST) {}
                initialized = true
            }
            val webView = bridge.webView
            val parent = webView.parent as ViewGroup
            val loader = icons ?: IconLoader(context).also { icons = it }
            val controller = MapController(context, id, loader) { type, data -> emit(id, type, data) }
            maps[id] = controller
            attach(parent)
            parent.addView(controller.view, parent.indexOfChild(webView))
            val state = activity.lifecycle.currentState
            controller.create(
                options,
                layout,
                transform(),
                state.isAtLeast(Lifecycle.State.STARTED),
                state.isAtLeast(Lifecycle.State.RESUMED)
            ) { error ->
                if (error == null) {
                    call.resolve()
                } else {
                    removeMap(id)
                    call.reject(error.message ?: "The map could not be created.", "CREATE_FAILED", Exception(error))
                }
            }
        }
    }

    @PluginMethod
    fun destroy(call: PluginCall) {
        val id = call.getString("id") ?: return call.reject("The map needs an id.", "INVALID_ARGUMENT")
        onMain(call) {
            removeMap(id)
            call.resolve()
        }
    }

    @PluginMethod
    fun setLayout(call: PluginCall) {
        val id = call.getString("id") ?: return call.reject("The map needs an id.", "INVALID_ARGUMENT")
        val layout = MapLayout.from(call.getObject("layout"))
        onMain(call) {
            map(id).setLayout(layout, transform())
            call.resolve()
        }
    }

    @PluginMethod
    fun setOptions(call: PluginCall) {
        val id = call.getString("id") ?: return call.reject("The map needs an id.", "INVALID_ARGUMENT")
        val options = call.getObject("options") ?: JSObject()
        onMain(call) {
            map(id).applyOptions(options)
            call.resolve()
        }
    }

    @PluginMethod
    fun setCamera(call: PluginCall) {
        val id = call.getString("id") ?: return call.reject("The map needs an id.", "INVALID_ARGUMENT")
        val camera = call.getObject("camera")
        val duration = call.getInt("duration", -1) ?: -1
        onMain(call) { map(id).setCamera(camera, duration) { call.resolve() } }
    }

    @PluginMethod
    fun getCamera(call: PluginCall) {
        val id = call.getString("id") ?: return call.reject("The map needs an id.", "INVALID_ARGUMENT")
        onMain(call) { call.resolve(JSObject.fromJSONObject(map(id).camera())) }
    }

    @PluginMethod
    fun fitBounds(call: PluginCall) {
        val id = call.getString("id") ?: return call.reject("The map needs an id.", "INVALID_ARGUMENT")
        val bounds = MapOptionsReader.bounds(call.getObject("bounds")) ?: return call.reject("Invalid bounds.", "INVALID_ARGUMENT")
        val padding = call.getDouble("padding") ?: 0.0
        val duration = call.getInt("duration", -1) ?: -1
        onMain(call) { map(id).fitBounds(bounds, padding, duration) { call.resolve() } }
    }

    @PluginMethod
    fun getBounds(call: PluginCall) {
        val id = call.getString("id") ?: return call.reject("The map needs an id.", "INVALID_ARGUMENT")
        onMain(call) { call.resolve(JSObject.fromJSONObject(map(id).bounds())) }
    }

    @PluginMethod
    fun applyMarkers(call: PluginCall) {
        val id = call.getString("id") ?: return call.reject("The map needs an id.", "INVALID_ARGUMENT")
        val add: List<MarkerSpec>
        val update: List<MarkerSpec>
        val remove: List<String>
        val hide: List<String>
        val show: List<String>
        try {
            add = markerSpecs(call.data.optJSONArray("add"))
            update = markerSpecs(call.data.optJSONArray("update"))
            remove = strings(call.data.optJSONArray("remove"))
            hide = strings(call.data.optJSONArray("hide"))
            show = strings(call.data.optJSONArray("show"))
        } catch (error: IllegalArgumentException) {
            return call.reject(error.message, "INVALID_ARGUMENT")
        }
        val icons = call.getObject("icons")
        val duration = call.getInt("animationDuration", 0) ?: 0
        onMain(call) {
            map(id).applyMarkers(icons, add, update, remove, hide, show, duration)
            call.resolve()
        }
    }

    @PluginMethod
    fun setEvents(call: PluginCall) {
        val id = call.getString("id") ?: return call.reject("The map needs an id.", "INVALID_ARGUMENT")
        val events = strings(call.data.optJSONArray("events")).toSet()
        onMain(call) {
            map(id).setEvents(events)
            call.resolve()
        }
    }

    override fun handleOnStart() {
        maps.values.forEach { it.onStart() }
    }

    override fun handleOnResume() {
        maps.values.forEach { it.onResume() }
    }

    override fun handleOnPause() {
        maps.values.forEach { it.onPause() }
    }

    override fun handleOnStop() {
        maps.values.forEach { it.onStop() }
    }

    override fun handleOnDestroy() {
        main.post {
            maps.keys.toList().forEach { removeMap(it) }
            icons?.clear()
            icons = null
        }
    }

    private fun onMain(call: PluginCall, block: () -> Unit) {
        main.post {
            try {
                block()
            } catch (error: MapNotFound) {
                call.reject(error.message, "MAP_NOT_FOUND")
            } catch (error: Exception) {
                call.reject(error.message ?: error.javaClass.simpleName, "FAILED", error)
            }
        }
    }

    private class MapNotFound(id: String) : Exception("There is no map with id \"$id\".")

    private fun map(id: String): MapController = maps[id] ?: throw MapNotFound(id)

    private fun emit(mapId: String, type: String, data: JSONObject) {
        val event = JSObject.fromJSONObject(data)
        event.put("mapId", mapId)
        event.put("type", type)
        notifyListeners("mapEvent", event)
    }

    private fun transform(): PageTransform {
        val webView = bridge.webView
        return PageTransform(
            context.resources.displayMetrics.density.toDouble(),
            webView.scrollX.toDouble(),
            webView.scrollY.toDouble(),
            webView.left.toDouble(),
            webView.top.toDouble()
        )
    }

    /** Adds the touch router over the WebView and follows the WebView's scrolling, once. */
    private fun attach(parent: ViewGroup) {
        // The map is drawn under the WebView, so the WebView itself must not paint a background.
        bridge.webView.setBackgroundColor(Color.TRANSPARENT)
        if (router == null) {
            val touchRouter = TouchRouter(context) { x, y -> findMap(x, y) }
            parent.addView(touchRouter, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
            router = touchRouter
        }
        if (scrollListener == null) {
            val listener = ViewTreeObserver.OnScrollChangedListener {
                val transform = transform()
                maps.values.forEach { it.follow(transform) }
            }
            bridge.webView.viewTreeObserver.addOnScrollChangedListener(listener)
            scrollListener = listener
        }
    }

    private fun detachIfUnused() {
        if (maps.isNotEmpty()) return
        router?.let { (it.parent as? ViewGroup)?.removeView(it) }
        router = null
        scrollListener?.let { bridge.webView.viewTreeObserver.removeOnScrollChangedListener(it) }
        scrollListener = null
    }

    /** The topmost map that accepts a touch at a point in the WebView parent's pixels. */
    private fun findMap(x: Float, y: Float): MapController? {
        val transform = transform()
        val documentX = transform.toDocumentX(x.toDouble())
        val documentY = transform.toDocumentY(y.toDouble())
        return maps.values.reversed().firstOrNull { it.accepts(documentX, documentY) }
    }

    private fun removeMap(id: String) {
        maps.remove(id)?.destroy()
        detachIfUnused()
    }

    private fun markerSpecs(array: JSONArray?): List<MarkerSpec> {
        if (array == null) return emptyList()
        return (0 until array.length()).map { i ->
            MarkerSpec.from(array.optJSONObject(i) ?: throw IllegalArgumentException("A marker is not an object"))
        }
    }

    private fun strings(array: JSONArray?): List<String> {
        if (array == null) return emptyList()
        return (0 until array.length()).mapNotNull { array.optString(it).takeIf { s -> s.isNotEmpty() } }
    }
}
