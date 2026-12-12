import XCTest
@testable import LlmPlugin

final class AvailabilityTests: XCTestCase {
    func testStatuses() {
        XCTAssertEqual(Availability.status(eligible: false, enabled: true, ready: true), "device-not-eligible")
        XCTAssertEqual(Availability.status(eligible: true, enabled: false, ready: true), "not-enabled")
        XCTAssertEqual(Availability.status(eligible: true, enabled: true, ready: false), "not-ready")
        XCTAssertEqual(Availability.status(eligible: true, enabled: true, ready: true), "available")
    }
}
