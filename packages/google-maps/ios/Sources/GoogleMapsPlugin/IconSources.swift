import Foundation

/// An icon image as JavaScript describes it (see `BridgeIcon` in `src/bridge.ts`). Sizes are in CSS pixels (points).
struct IconSpec: Equatable {
    var kind: String
    var source: String
    var width: Double?
    var height: Double?

    init(kind: String, source: String, width: Double?, height: Double?) {
        self.kind = kind
        self.source = source
        self.width = width
        self.height = height
    }

    init(json: [String: Any]) {
        let width = JSON.double(json["width"])
        let height = JSON.double(json["height"])
        let sized = (width ?? 0) > 0 && (height ?? 0) > 0
        self.init(
            kind: json["kind"] as? String ?? "url",
            source: json["source"] as? String ?? "",
            width: sized ? width : nil,
            height: sized ? height : nil
        )
    }
}

/// The bytes of an image and whether they are SVG.
struct IconData {
    var bytes: Data
    var isSvg: Bool
}

enum IconError: LocalizedError {
    case malformedDataUrl
    case badUrl
    case notAnImage
    case http(Int)
    case missingFile(String)

    var errorDescription: String? {
        switch self {
        case .malformedDataUrl: return "Malformed data URL"
        case .badUrl: return "Invalid URL"
        case .notAnImage: return "Not an image"
        case let .http(status): return "HTTP \(status)"
        case let .missingFile(path): return "No file at \(path)"
        }
    }
}

enum IconSources {
    static let maxPoints = 512.0
    private static let filePrefix = "_capacitor_file_/"

    /// Decodes a `data:` URL.
    static func decodeDataUrl(_ url: String) throws -> IconData {
        guard url.lowercased().hasPrefix("data:"), let comma = url.firstIndex(of: ",") else {
            throw IconError.malformedDataUrl
        }
        let meta = url[url.index(url.startIndex, offsetBy: 5)..<comma].lowercased()
        let payload = String(url[url.index(after: comma)...])
        let bytes: Data
        if meta.hasSuffix(";base64") {
            guard let decoded = Data(base64Encoded: payload, options: .ignoreUnknownCharacters) else {
                throw IconError.malformedDataUrl
            }
            bytes = decoded
        } else {
            guard let text = payload.removingPercentEncoding else { throw IconError.malformedDataUrl }
            bytes = Data(text.utf8)
        }
        let isSvg = meta.hasPrefix("image/svg+xml") || (!meta.hasPrefix("image/") && looksLikeSvg(bytes))
        return IconData(bytes: bytes, isSvg: isSvg)
    }

    /// Whether the bytes start, after white space and a byte order mark, with `<` (SVG or XML, never PNG or JPEG).
    static func looksLikeSvg(_ bytes: Data) -> Bool {
        var index = bytes.startIndex
        if bytes.count >= 3, bytes.prefix(3) == Data([0xEF, 0xBB, 0xBF]) {
            index = bytes.index(index, offsetBy: 3)
        }
        while index < bytes.endIndex, [0x20, 0x09, 0x0A, 0x0D].contains(bytes[index]) {
            index = bytes.index(after: index)
        }
        return index < bytes.endIndex && bytes[index] == 0x3C
    }

    /// The absolute path of a file served by Capacitor (`/_capacitor_file_/...`), or nil for a web asset.
    static func devicePath(_ assetPath: String) -> String? {
        guard assetPath.hasPrefix(filePrefix) else { return nil }
        return "/" + assetPath.dropFirst(filePrefix.count)
    }

    /// The size in points to draw an icon at: the size JavaScript asked for, else the image's own size, else 32 by 32.
    static func targetSize(_ spec: IconSpec, intrinsicWidth: Double?, intrinsicHeight: Double?) -> (Double, Double) {
        if let width = spec.width, let height = spec.height {
            return (min(width, maxPoints), min(height, maxPoints))
        }
        let width = intrinsicWidth.flatMap { $0 > 0 && $0.isFinite ? $0 : nil }
        let height = intrinsicHeight.flatMap { $0 > 0 && $0.isFinite ? $0 : nil }
        switch (width, height) {
        case let (width?, height?): return (min(width, maxPoints), min(height, maxPoints))
        case let (width?, nil): return (min(width, maxPoints), min(width, maxPoints))
        case let (nil, height?): return (min(height, maxPoints), min(height, maxPoints))
        default: return (32, 32)
        }
    }
}
