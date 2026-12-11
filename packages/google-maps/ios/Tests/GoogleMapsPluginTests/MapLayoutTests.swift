import XCTest
@testable import GoogleMapsPlugin

final class MapLayoutTests: XCTestCase {
    private let json: [String: Any] = [
        "visible": true,
        "map": ["x": 0, "y": 100, "width": 400, "height": 300],
        "clip": ["x": 0, "y": 150, "width": 400, "height": 250],
        "occluders": [["x": 300, "y": 150, "width": 100, "height": 50]]
    ]

    func testParsesTheLayout() {
        let layout = MapLayout(json: json)
        XCTAssertTrue(layout.visible)
        XCTAssertEqual(layout.map, CssRect(x: 0, y: 100, width: 400, height: 300))
        XCTAssertEqual(layout.occluders.count, 1)
    }

    func testAcceptsTouchesInsideTheClipOnly() {
        let layout = MapLayout(json: json)
        XCTAssertTrue(layout.accepts(10, 200))
        XCTAssertFalse(layout.accepts(10, 120), "cut off by a scrolling ancestor")
        XCTAssertFalse(layout.accepts(350, 160), "under HTML drawn over the map")
        XCTAssertTrue(layout.accepts(350, 220))
    }

    func testHiddenMapsAcceptNothing() {
        var hidden = json
        hidden["visible"] = false
        XCTAssertFalse(MapLayout(json: hidden).accepts(10, 200))
        XCTAssertFalse(MapLayout(json: nil).accepts(0, 0))
    }

    func testReadsZeroAndOneAsNumbers() throws {
        let spec = try MarkerSpec(json: ["id": "a", "lat": 0, "lng": 1, "zIndex": 1, "opacity": 0])
        XCTAssertEqual(spec.lat, 0)
        XCTAssertEqual(spec.lng, 1)
        XCTAssertEqual(spec.zIndex, 1)
        XCTAssertEqual(spec.opacity, 0)
        XCTAssertTrue(spec.visible)
    }

    func testMarkersNeedAnIdAndAPosition() {
        XCTAssertThrowsError(try MarkerSpec(json: ["lat": 0, "lng": 0]))
        XCTAssertThrowsError(try MarkerSpec(json: ["id": "a", "lat": 0]))
    }
}
