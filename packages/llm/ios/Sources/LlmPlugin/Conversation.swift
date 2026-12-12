import Foundation

/// The plugin's availability status for a Foundation Models state. Plain Swift, so it is unit tested.
enum Availability {
    static func status(eligible: Bool, enabled: Bool, ready: Bool) -> String {
        if !eligible { return "device-not-eligible" }
        if !enabled { return "not-enabled" }
        return ready ? "available" : "not-ready"
    }
}

/// One chat's settings, kept for every message of the chat.
struct ChatSettings {
    let instructions: String?
    let maxOutputTokens: Int?
    let temperature: Double?
}
