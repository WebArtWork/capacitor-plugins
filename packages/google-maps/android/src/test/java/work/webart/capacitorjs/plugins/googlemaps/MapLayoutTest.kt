package work.webart.capacitorjs.plugins.googlemaps

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class MapLayoutTest {
    private val json = JSONObject(
        """
        {"visible": true,
         "map": {"x": 0, "y": 100, "width": 400, "height": 300},
         "clip": {"x": 0, "y": 150, "width": 400, "height": 250},
         "occluders": [{"x": 300, "y": 150, "width": 100, "height": 50}]}
        """
    )

    @Test
    fun parsesTheLayout() {
        val layout = MapLayout.from(json)
        assertTrue(layout.visible)
        assertEquals(CssRect(0.0, 100.0, 400.0, 300.0), layout.map)
        assertEquals(1, layout.occluders.size)
    }

    @Test
    fun acceptsTouchesInsideTheClipOnly() {
        val layout = MapLayout.from(json)
        assertTrue(layout.accepts(10.0, 200.0))
        assertFalse("cut off by a scrolling ancestor", layout.accepts(10.0, 120.0))
        assertFalse("under HTML drawn over the map", layout.accepts(350.0, 160.0))
        assertTrue(layout.accepts(350.0, 220.0))
        assertFalse(layout.accepts(400.0, 200.0))
    }

    @Test
    fun hiddenMapsAcceptNothing() {
        assertFalse(MapLayout.from(json.put("visible", false)).accepts(10.0, 200.0))
        assertFalse(MapLayout.from(null).accepts(0.0, 0.0))
    }

    @Test
    fun convertsBetweenDocumentAndParentPixels() {
        val transform = PageTransform(density = 2.0, scrollX = 0.0, scrollY = 300.0, originX = 0.0, originY = 48.0)
        assertEquals(248.0, transform.toParentY(250.0), 0.0)
        assertEquals(250.0, transform.toDocumentY(248.0), 0.0)
        assertEquals(20.0, transform.toParentX(10.0), 0.0)
    }
}
