import Foundation

/// A marker's full state as JavaScript sends it (see `BridgeMarker` in `src/bridge.ts`).
struct MarkerSpec: Equatable {
    var id: String
    var lat: Double
    var lng: Double
    var icon: String?
    var anchorX: Double
    var anchorY: Double
    /// Points: the icon is drawn this far right and down from the position (markers on the same spot).
    var offsetX: Double
    var offsetY: Double
    var title: String?
    var snippet: String?
    var zIndex: Int32
    var opacity: Float
    var rotation: Double
    var flat: Bool
    var draggable: Bool
    var visible: Bool

    enum ParseError: LocalizedError {
        case noId
        case noPosition(String)

        var errorDescription: String? {
            switch self {
            case .noId: return "A marker has no id"
            case let .noPosition(id): return "Marker \"\(id)\" has no position"
            }
        }
    }

    init(json: [String: Any]) throws {
        guard let id = JSON.string(json["id"]) else { throw ParseError.noId }
        guard let lat = JSON.double(json["lat"]), let lng = JSON.double(json["lng"]) else {
            throw ParseError.noPosition(id)
        }
        self.id = id
        self.lat = lat
        self.lng = lng
        icon = JSON.string(json["icon"])
        anchorX = JSON.double(json["anchorX"]) ?? 0.5
        anchorY = JSON.double(json["anchorY"]) ?? 1
        offsetX = JSON.double(json["offsetX"]) ?? 0
        offsetY = JSON.double(json["offsetY"]) ?? 0
        title = JSON.string(json["title"])
        snippet = JSON.string(json["snippet"])
        let zValue = JSON.double(json["zIndex"]) ?? 0
        zIndex = Int32(max(Double(Int32.min), min(Double(Int32.max), zValue.rounded())))
        opacity = min(1, max(0, JSON.float(json["opacity"]) ?? 1))
        rotation = JSON.double(json["rotation"]) ?? 0
        flat = JSON.bool(json["flat"]) ?? false
        draggable = JSON.bool(json["draggable"]) ?? false
        visible = JSON.bool(json["visible"]) ?? true
    }
}
