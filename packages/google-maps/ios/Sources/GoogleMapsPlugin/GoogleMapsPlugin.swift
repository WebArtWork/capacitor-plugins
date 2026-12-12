import Capacitor
import Foundation
import GoogleMaps
import UIKit
import WebKit

/// Native Google Maps under the WebView. Every call runs on the main thread in the order the calls arrived, and every
/// call is resolved or rejected exactly once.
@objc(GoogleMapsPlugin)
public class GoogleMapsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "GoogleMapsPlugin"
    public let jsName = "WawjsGoogleMaps"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "create", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "destroy", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setLayout", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setOptions", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setCamera", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getCamera", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "fitBounds", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getBounds", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "applyMarkers", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setEvents", returnType: CAPPluginReturnPromise)
    ]

    private var maps: [String: MapController] = [:]
    private var order: [String] = []
    private let icons = IconLoader()
    private var router: TouchRouterView?
    private var scrollObservation: NSKeyValueObservation?
    private static var apiKey: String?

    @objc func create(_ call: CAPPluginCall) {
        guard let id = JSON.string(call.getString("id")) else {
            return call.reject("The map needs an id.", "INVALID_ARGUMENT")
        }
        let options = GoogleMapsPlugin.object(call, "options") ?? [:]
        let layout = MapLayout(json: GoogleMapsPlugin.object(call, "layout"))
        let apiKey = JSON.string(call.getString("apiKey"))
        onMain(call) {
            if self.maps[id] != nil {
                return call.reject("A map with id \"\(id)\" already exists.", "MAP_EXISTS")
            }
            if GoogleMapsPlugin.apiKey == nil {
                guard let apiKey = apiKey else {
                    return call.reject("iOS needs the apiKey option.", "INVALID_ARGUMENT")
                }
                GMSServices.provideAPIKey(apiKey)
                GoogleMapsPlugin.apiKey = apiKey
            }
            guard let webView = self.bridge?.webView else {
                return call.reject("The WebView is not ready.", "CREATE_FAILED")
            }
            let controller = MapController(id: id, options: options, icons: self.icons) { [weak self] type, data in
                self?.emit(mapId: id, type: type, data: data)
            }
            do {
                try controller.apply(options: options)
            } catch {
                return call.reject("Invalid map options: \(error.localizedDescription)", "INVALID_ARGUMENT")
            }
            self.attach(webView: webView)
            // The bridge's view is the WebView itself, so the map goes inside it, behind the scroll view that draws
            // the page and above the maps created before it.
            webView.insertSubview(controller.host, belowSubview: webView.scrollView)
            self.maps[id] = controller
            self.order.append(id)
            controller.setLayout(layout, scrollView: webView.scrollView)
            call.resolve()
        }
    }

    @objc func destroy(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { return call.reject("The map needs an id.", "INVALID_ARGUMENT") }
        onMain(call) {
            self.removeMap(id)
            call.resolve()
        }
    }

    @objc func setLayout(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { return call.reject("The map needs an id.", "INVALID_ARGUMENT") }
        let layout = MapLayout(json: GoogleMapsPlugin.object(call, "layout"))
        onMain(call) {
            guard let scrollView = self.bridge?.webView?.scrollView else { return call.resolve() }
            try self.map(id).setLayout(layout, scrollView: scrollView)
            call.resolve()
        }
    }

    @objc func setOptions(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { return call.reject("The map needs an id.", "INVALID_ARGUMENT") }
        let options = GoogleMapsPlugin.object(call, "options") ?? [:]
        onMain(call) {
            try self.map(id).apply(options: options)
            call.resolve()
        }
    }

    @objc func setCamera(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { return call.reject("The map needs an id.", "INVALID_ARGUMENT") }
        let camera = GoogleMapsPlugin.object(call, "camera")
        let duration = call.getInt("duration") ?? -1
        onMain(call) {
            try self.map(id).setCamera(camera, duration: duration) { call.resolve() }
        }
    }

    @objc func getCamera(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { return call.reject("The map needs an id.", "INVALID_ARGUMENT") }
        onMain(call) {
            call.resolve(try self.map(id).cameraJson())
        }
    }

    @objc func fitBounds(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { return call.reject("The map needs an id.", "INVALID_ARGUMENT") }
        guard let bounds = MapController.bounds(GoogleMapsPlugin.object(call, "bounds")) else {
            return call.reject("Invalid bounds.", "INVALID_ARGUMENT")
        }
        let padding = call.getDouble("padding") ?? 0
        let duration = call.getInt("duration") ?? -1
        onMain(call) {
            try self.map(id).fitBounds(bounds, padding: padding, duration: duration) { call.resolve() }
        }
    }

    @objc func getBounds(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { return call.reject("The map needs an id.", "INVALID_ARGUMENT") }
        onMain(call) {
            call.resolve(try self.map(id).boundsJson())
        }
    }

    @objc func applyMarkers(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { return call.reject("The map needs an id.", "INVALID_ARGUMENT") }
        let add: [MarkerSpec]
        let update: [MarkerSpec]
        do {
            add = try GoogleMapsPlugin.markers(call.getArray("add"))
            update = try GoogleMapsPlugin.markers(call.getArray("update"))
        } catch {
            return call.reject(error.localizedDescription, "INVALID_ARGUMENT")
        }
        let remove = (call.getArray("remove") ?? []).compactMap { $0 as? String }
        let hide = (call.getArray("hide") ?? []).compactMap { $0 as? String }
        let show = (call.getArray("show") ?? []).compactMap { $0 as? String }
        let iconsJson = GoogleMapsPlugin.object(call, "icons") ?? [:]
        let duration = call.getInt("animationDuration") ?? 0
        onMain(call) {
            try self.map(id).applyMarkers(
                icons: iconsJson, add: add, update: update, remove: remove, hide: hide, show: show, duration: duration
            )
            call.resolve()
        }
    }

    @objc func setEvents(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { return call.reject("The map needs an id.", "INVALID_ARGUMENT") }
        let events = Set((call.getArray("events") ?? []).compactMap { $0 as? String })
        onMain(call) {
            try self.map(id).setEvents(events)
            call.resolve()
        }
    }

    // MARK: Helpers

    private struct MapNotFound: LocalizedError {
        let id: String
        var errorDescription: String? { "There is no map with id \"\(id)\"." }
    }

    private func map(_ id: String) throws -> MapController {
        guard let map = maps[id] else { throw MapNotFound(id: id) }
        return map
    }

    private func onMain(_ call: CAPPluginCall, _ block: @escaping () throws -> Void) {
        DispatchQueue.main.async {
            do {
                try block()
            } catch let error as MapNotFound {
                call.reject(error.localizedDescription, "MAP_NOT_FOUND")
            } catch {
                call.reject(error.localizedDescription, "FAILED", error)
            }
        }
    }

    private func emit(mapId: String, type: String, data: [String: Any]) {
        var event = data
        event["mapId"] = mapId
        event["type"] = type
        notifyListeners("mapEvent", data: event)
    }

    /// Makes the WebView transparent, adds the touch router over the page and follows its scrolling, once.
    private func attach(webView: WKWebView) {
        webView.isOpaque = false
        webView.backgroundColor = .clear
        webView.scrollView.backgroundColor = .clear
        if router == nil {
            let touchRouter = TouchRouterView(frame: webView.bounds)
            touchRouter.findMap = { [weak self, weak touchRouter] point in
                guard let self = self, let touchRouter = touchRouter else { return nil }
                return self.findMap(at: point, in: touchRouter)
            }
            webView.addSubview(touchRouter)
            router = touchRouter
        }
        if scrollObservation == nil {
            // Scrolling reports on the main thread, inside the frame that moves the page: the map moves in the same
            // frame.
            scrollObservation = webView.scrollView.observe(\.contentOffset, options: [.new]) { [weak self] scrollView, _ in
                self?.maps.values.forEach { $0.follow(scrollView: scrollView) }
            }
        }
    }

    private func detachIfUnused() {
        guard maps.isEmpty else { return }
        router?.removeFromSuperview()
        router = nil
        scrollObservation?.invalidate()
        scrollObservation = nil
    }

    /// The topmost map that accepts a touch at a point of the router.
    private func findMap(at point: CGPoint, in view: UIView) -> MapController? {
        guard let scrollView = bridge?.webView?.scrollView else { return nil }
        let content = view.convert(point, to: scrollView)
        let scale = scrollView.zoomScale
        let documentX = Double(content.x / scale)
        let documentY = Double(content.y / scale)
        for id in order.reversed() {
            if let map = maps[id], map.accepts(documentX: documentX, documentY: documentY) {
                return map
            }
        }
        return nil
    }

    private func removeMap(_ id: String) {
        maps.removeValue(forKey: id)?.destroy()
        order.removeAll { $0 == id }
        detachIfUnused()
    }

    private static func object(_ call: CAPPluginCall, _ key: String) -> [String: Any]? {
        call.getObject(key)?.mapValues { $0 as Any }
    }

    private static func markers(_ array: JSArray?) throws -> [MarkerSpec] {
        try (array ?? []).map { value in
            guard let json = value as? [String: Any] else { throw MarkerSpec.ParseError.noId }
            return try MarkerSpec(json: json)
        }
    }
}
