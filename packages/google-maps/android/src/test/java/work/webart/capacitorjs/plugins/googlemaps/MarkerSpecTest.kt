package work.webart.capacitorjs.plugins.googlemaps

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class MarkerSpecTest {
    @Test
    fun readsDefaults() {
        val spec = MarkerSpec.from(JSONObject("{\"id\":\"a\",\"lat\":1.5,\"lng\":2}"))
        assertEquals("a", spec.id)
        assertEquals(0.5f, spec.anchorX)
        assertEquals(1f, spec.anchorY)
        assertEquals(1f, spec.opacity)
        assertTrue(spec.visible)
        assertNull(spec.icon)
        assertNull(spec.title)
    }

    @Test
    fun readsOffsets() {
        val plain = MarkerSpec.from(JSONObject("{\"id\":\"a\",\"lat\":0,\"lng\":0}"))
        assertEquals(0f, plain.offsetX)
        assertEquals(0f, plain.offsetY)
        val spread = MarkerSpec.from(JSONObject("{\"id\":\"a\",\"lat\":0,\"lng\":0,\"offsetX\":14,\"offsetY\":-8.5}"))
        assertEquals(14f, spread.offsetX)
        assertEquals(-8.5f, spread.offsetY)
    }

    @Test
    fun clampsOpacity() {
        assertEquals(0f, MarkerSpec.from(JSONObject("{\"id\":\"a\",\"lat\":0,\"lng\":0,\"opacity\":-3}")).opacity)
    }

    @Test(expected = IllegalArgumentException::class)
    fun needsAnId() {
        MarkerSpec.from(JSONObject("{\"lat\":0,\"lng\":0}"))
    }

    @Test(expected = IllegalArgumentException::class)
    fun needsAPosition() {
        MarkerSpec.from(JSONObject("{\"id\":\"a\",\"lat\":0}"))
    }
}
