package work.webart.capacitorjs.plugins.googlemaps

import android.annotation.SuppressLint
import android.content.Context
import android.view.MotionEvent
import android.view.View

/**
 * A transparent view over the WebView that decides, on every touch down and without asking JavaScript, whether the
 * gesture belongs to a map. When it does, the router takes the whole gesture and passes it on to that map; when it
 * does not, it declines the touch and the WebView below gets it as if the router were not there.
 */
@SuppressLint("ViewConstructor")
class TouchRouter(context: Context, private val findMap: (x: Float, y: Float) -> MapController?) : View(context) {
    private var target: MapController? = null

    init {
        importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
        isClickable = false
        isFocusable = false
    }

    @SuppressLint("ClickableViewAccessibility")
    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (event.actionMasked == MotionEvent.ACTION_DOWN) {
            target = findMap(event.x + x, event.y + y)
        }
        val map = target ?: return false
        val parentEvent = MotionEvent.obtain(event)
        parentEvent.offsetLocation(x, y)
        map.dispatchTouch(parentEvent)
        parentEvent.recycle()
        if (event.actionMasked == MotionEvent.ACTION_UP || event.actionMasked == MotionEvent.ACTION_CANCEL) {
            target = null
        }
        return true
    }
}
