import CoreGraphics
import Foundation

/// A rectangle in CSS pixels, in document coordinates.
struct CssRect: Equatable {
    var x: Double
    var y: Double
    var width: Double
    var height: Double

    static let empty = CssRect(x: 0, y: 0, width: 0, height: 0)

    var isEmpty: Bool { width <= 0 || height <= 0 }

    func contains(_ pointX: Double, _ pointY: Double) -> Bool {
        pointX >= x && pointX < x + width && pointY >= y && pointY < y + height
    }

    init(x: Double, y: Double, width: Double, height: Double) {
        self.x = x
        self.y = y
        self.width = width
        self.height = height
    }

    init(json: [String: Any]?) {
        self.init(
            x: JSON.double(json?["x"]) ?? 0,
            y: JSON.double(json?["y"]) ?? 0,
            width: JSON.double(json?["width"]) ?? 0,
            height: JSON.double(json?["height"]) ?? 0
        )
    }
}

/// Where a map element is in the page, as JavaScript measured it (see `BridgeLayout` in `src/bridge.ts`). A touch at a
/// document point belongs to the map when it is inside `clip` and outside every occluder.
struct MapLayout: Equatable {
    var visible: Bool
    var map: CssRect
    var clip: CssRect
    var occluders: [CssRect]

    static let hidden = MapLayout(visible: false, map: .empty, clip: .empty, occluders: [])

    func accepts(_ pointX: Double, _ pointY: Double) -> Bool {
        guard visible, clip.contains(pointX, pointY) else { return false }
        return !occluders.contains { $0.contains(pointX, pointY) }
    }

    init(visible: Bool, map: CssRect, clip: CssRect, occluders: [CssRect]) {
        self.visible = visible
        self.map = map
        self.clip = clip
        self.occluders = occluders
    }

    init(json: [String: Any]?) {
        guard let json = json else {
            self = .hidden
            return
        }
        self.init(
            visible: json["visible"] as? Bool ?? false,
            map: CssRect(json: json["map"] as? [String: Any]),
            clip: CssRect(json: json["clip"] as? [String: Any]),
            occluders: (json["occluders"] as? [Any] ?? []).map { CssRect(json: $0 as? [String: Any]) }
        )
    }
}

/// Reads numbers and strings from the JSON the bridge delivers (numbers arrive as `NSNumber`).
enum JSON {
    static func double(_ value: Any?) -> Double? {
        guard let number = value as? NSNumber else { return nil }
        let result = number.doubleValue
        return result.isFinite ? result : nil
    }

    static func float(_ value: Any?) -> Float? {
        double(value).map { Float($0) }
    }

    static func bool(_ value: Any?) -> Bool? {
        value as? Bool
    }

    static func string(_ value: Any?) -> String? {
        guard let text = value as? String, !text.isEmpty else { return nil }
        return text
    }
}
