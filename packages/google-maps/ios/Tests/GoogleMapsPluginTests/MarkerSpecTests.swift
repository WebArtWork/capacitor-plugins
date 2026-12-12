import XCTest
@testable import GoogleMapsPlugin

final class MarkerSpecTests: XCTestCase {
    func testDefaults() throws {
        let spec = try MarkerSpec(json: ["id": "a", "lat": 1.5, "lng": 2])
        XCTAssertEqual(spec.anchorX, 0.5)
        XCTAssertEqual(spec.anchorY, 1)
        XCTAssertEqual(spec.offsetX, 0)
        XCTAssertEqual(spec.offsetY, 0)
        XCTAssertTrue(spec.visible)
    }

    func testOffsets() throws {
        let spec = try MarkerSpec(json: ["id": "a", "lat": 0, "lng": 0, "offsetX": 14, "offsetY": -8.5])
        XCTAssertEqual(spec.offsetX, 14)
        XCTAssertEqual(spec.offsetY, -8.5)
    }

    func testNeedsAPosition() {
        XCTAssertThrowsError(try MarkerSpec(json: ["id": "a", "lat": 0]))
    }
}
