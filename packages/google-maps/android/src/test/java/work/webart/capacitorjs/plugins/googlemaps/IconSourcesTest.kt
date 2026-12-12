package work.webart.capacitorjs.plugins.googlemaps

import org.json.JSONObject
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class IconSourcesTest {
    @Test
    fun decodesBase64DataUrls() {
        val data = IconSources.decodeDataUrl("data:image/svg+xml;base64,PHN2Zy8+")
        assertEquals("<svg/>", String(data.bytes))
        assertTrue(data.isSvg)
    }

    @Test
    fun decodesPercentEncodedDataUrls() {
        val data = IconSources.decodeDataUrl("data:image/svg+xml;charset=utf-8,%3Csvg%20a%3D%221+2%22%2F%3E")
        assertEquals("<svg a=\"1+2\"/>", String(data.bytes))
        assertTrue(data.isSvg)
    }

    @Test
    fun treatsPngDataUrlsAsRaster() {
        assertFalse(IconSources.decodeDataUrl("data:image/png;base64,iVBORw0KGgo=").isSvg)
    }

    @Test(expected = IllegalArgumentException::class)
    fun rejectsMalformedDataUrls() {
        IconSources.decodeDataUrl("data:image/png;base64")
    }

    @Test
    fun recognisesSvgText() {
        assertTrue(IconSources.looksLikeSvg("﻿  <?xml version=\"1.0\"?><svg/>".toByteArray()))
        assertFalse(IconSources.looksLikeSvg(byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47)))
        assertFalse(IconSources.looksLikeSvg(ByteArray(0)))
    }

    @Test
    fun findsCapacitorFiles() {
        assertEquals("/data/user/0/app/files/pin.svg", IconSources.devicePath("_capacitor_file_/data/user/0/app/files/pin.svg"))
        assertNull(IconSources.devicePath("assets/pin.svg"))
    }

    @Test
    fun picksTheSizeToDrawAt() {
        val sized = IconSpec("svg", "<svg/>", 40.0, 20.0)
        val unsized = IconSpec("svg", "<svg/>", null, null)
        assertEquals(40.0 to 20.0, IconSources.targetSize(sized, 10.0, 10.0))
        assertEquals(24.0 to 36.0, IconSources.targetSize(unsized, 24.0, 36.0))
        assertEquals(24.0 to 24.0, IconSources.targetSize(unsized, 24.0, -1.0))
        assertEquals(32.0 to 32.0, IconSources.targetSize(unsized, null, null))
        assertEquals(3, IconSources.pixels(1.2, 2.625))
        assertEquals(IconSources.MAX_PIXELS, IconSources.pixels(5000.0, 3.0))
    }

    @Test
    fun parsesIconSpecs() {
        val spec = IconSpec.from(JSONObject("{\"kind\":\"asset\",\"source\":\"assets/a.png\",\"width\":0,\"height\":10}"))
        assertEquals("asset", spec.kind)
        assertNull(spec.width)
        assertArrayEquals(arrayOf("svg", "x"), IconSpec.from(JSONObject("{\"kind\":\"svg\",\"source\":\"x\"}")).let { arrayOf(it.kind, it.source) })
    }
}
