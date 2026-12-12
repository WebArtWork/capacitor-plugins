import XCTest
@testable import GoogleMapsPlugin

final class IconSourcesTests: XCTestCase {
    func testDecodesBase64DataUrls() throws {
        let data = try IconSources.decodeDataUrl("data:image/svg+xml;base64,PHN2Zy8+")
        XCTAssertEqual(String(decoding: data.bytes, as: UTF8.self), "<svg/>")
        XCTAssertTrue(data.isSvg)
    }

    func testDecodesPercentEncodedDataUrls() throws {
        let data = try IconSources.decodeDataUrl("data:image/svg+xml;charset=utf-8,%3Csvg%20a%3D%221+2%22%2F%3E")
        XCTAssertEqual(String(decoding: data.bytes, as: UTF8.self), "<svg a=\"1+2\"/>")
    }

    func testTreatsPngAsRaster() throws {
        XCTAssertFalse(try IconSources.decodeDataUrl("data:image/png;base64,iVBORw0KGgo=").isSvg)
        XCTAssertThrowsError(try IconSources.decodeDataUrl("data:image/png;base64"))
    }

    func testRecognisesSvgText() {
        XCTAssertTrue(IconSources.looksLikeSvg(Data("\u{FEFF}  <svg/>".utf8)))
        XCTAssertFalse(IconSources.looksLikeSvg(Data([0x89, 0x50, 0x4E, 0x47])))
        XCTAssertFalse(IconSources.looksLikeSvg(Data()))
    }

    func testFindsCapacitorFiles() {
        XCTAssertEqual(IconSources.devicePath("_capacitor_file_/var/mobile/pin.svg"), "/var/mobile/pin.svg")
        XCTAssertNil(IconSources.devicePath("assets/pin.svg"))
    }

    func testPicksTheSizeToDrawAt() {
        let sized = IconSpec(kind: "svg", source: "", width: 40, height: 20)
        let unsized = IconSpec(kind: "svg", source: "", width: nil, height: nil)
        XCTAssertTrue(IconSources.targetSize(sized, intrinsicWidth: 10, intrinsicHeight: 10) == (40, 20))
        XCTAssertTrue(IconSources.targetSize(unsized, intrinsicWidth: 24, intrinsicHeight: 36) == (24, 36))
        XCTAssertTrue(IconSources.targetSize(unsized, intrinsicWidth: 24, intrinsicHeight: -1) == (24, 24))
        XCTAssertTrue(IconSources.targetSize(unsized, intrinsicWidth: nil, intrinsicHeight: nil) == (32, 32))
    }

    func testIconSpecDropsAHalfSize() {
        let spec = IconSpec(json: ["kind": "asset", "source": "a.png", "width": 0, "height": 10])
        XCTAssertNil(spec.width)
        XCTAssertEqual(spec.kind, "asset")
    }
}
