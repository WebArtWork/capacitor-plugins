import Foundation
import SwiftDraw
import UIKit

/// Loads and renders marker icons off the main thread, once per icon key, and keeps the images in a memory-bounded
/// cache shared by every map. Requests for a key that is already loading wait for the same work. Call it on the main
/// thread; completions run on the main thread.
final class IconLoader {
    private let cache = NSCache<NSString, UIImage>()
    private var waiting: [String: [(Result<UIImage, Error>) -> Void]] = [:]
    private let queue = DispatchQueue(label: "work.webart.googlemaps.icons", qos: .userInitiated, attributes: .concurrent)
    private let session: URLSession = {
        let configuration = URLSessionConfiguration.default
        configuration.timeoutIntervalForRequest = 15
        return URLSession(configuration: configuration)
    }()

    init() {
        cache.totalCostLimit = 64 * 1024 * 1024
    }

    func cached(_ key: String) -> UIImage? {
        cache.object(forKey: key as NSString)
    }

    func load(_ key: String, spec: IconSpec, scale: CGFloat, completion: @escaping (Result<UIImage, Error>) -> Void) {
        if let image = cached(key) {
            completion(.success(image))
            return
        }
        if waiting[key] != nil {
            waiting[key]?.append(completion)
            return
        }
        waiting[key] = [completion]
        read(spec) { [weak self] readResult in
            guard let self = self else { return }
            self.queue.async {
                let result: Result<UIImage, Error> = readResult.flatMap { data in
                    Result { try self.render(data, spec: spec, scale: scale) }
                }
                DispatchQueue.main.async {
                    if case let .success(image) = result {
                        let cost = Int(image.size.width * image.scale * image.size.height * image.scale * 4)
                        self.cache.setObject(image, forKey: key as NSString, cost: cost)
                    }
                    let callbacks = self.waiting.removeValue(forKey: key) ?? []
                    callbacks.forEach { $0(result) }
                }
            }
        }
    }

    func clear() {
        cache.removeAllObjects()
    }

    /// Reads the bytes of an icon; `done` runs on any thread.
    private func read(_ spec: IconSpec, done: @escaping (Result<IconData, Error>) -> Void) {
        switch spec.kind {
        case "svg":
            done(.success(IconData(bytes: Data(spec.source.utf8), isSvg: true)))
        case "asset":
            queue.async {
                let url: URL
                if let path = IconSources.devicePath(spec.source) {
                    url = URL(fileURLWithPath: path)
                } else {
                    url = Bundle.main.bundleURL.appendingPathComponent("public").appendingPathComponent(spec.source)
                }
                guard let bytes = try? Data(contentsOf: url) else {
                    done(.failure(IconError.missingFile(url.path)))
                    return
                }
                let isSvg = spec.source.lowercased().hasSuffix(".svg") || IconSources.looksLikeSvg(bytes)
                done(.success(IconData(bytes: bytes, isSvg: isSvg)))
            }
        default:
            if spec.source.lowercased().hasPrefix("data:") {
                queue.async { done(Result { try IconSources.decodeDataUrl(spec.source) }) }
                return
            }
            guard let url = URL(string: spec.source) else {
                done(.failure(IconError.badUrl))
                return
            }
            session.dataTask(with: url) { bytes, response, error in
                if let error = error {
                    done(.failure(error))
                    return
                }
                guard let bytes = bytes, let http = response as? HTTPURLResponse else {
                    done(.failure(IconError.notAnImage))
                    return
                }
                guard (200..<300).contains(http.statusCode) else {
                    done(.failure(IconError.http(http.statusCode)))
                    return
                }
                let type = (http.value(forHTTPHeaderField: "Content-Type") ?? "").lowercased()
                let isSvg = type.hasPrefix("image/svg+xml")
                    || (!type.hasPrefix("image/") && (url.pathExtension.lowercased() == "svg" || IconSources.looksLikeSvg(bytes)))
                done(.success(IconData(bytes: bytes, isSvg: isSvg)))
            }.resume()
        }
    }

    private func render(_ data: IconData, spec: IconSpec, scale: CGFloat) throws -> UIImage {
        if data.isSvg {
            guard let svg = SVG(data: data.bytes) else { throw IconError.notAnImage }
            let (width, height) = IconSources.targetSize(
                spec,
                intrinsicWidth: Double(svg.size.width),
                intrinsicHeight: Double(svg.size.height)
            )
            // Rendered natively at the size it is shown, at the screen's scale: sharp on every screen.
            return svg.rasterize(size: CGSize(width: width, height: height), scale: scale)
        }
        // One image pixel is one point when the app gives no size, as one pixel is one CSS pixel on the web.
        guard let image = UIImage(data: data.bytes, scale: 1) else { throw IconError.notAnImage }
        let (width, height) = IconSources.targetSize(
            spec,
            intrinsicWidth: Double(image.size.width),
            intrinsicHeight: Double(image.size.height)
        )
        let size = CGSize(width: width, height: height)
        let format = UIGraphicsImageRendererFormat()
        format.scale = scale
        format.opaque = false
        return UIGraphicsImageRenderer(size: size, format: format).image { _ in
            image.draw(in: CGRect(origin: .zero, size: size))
        }
    }
}
