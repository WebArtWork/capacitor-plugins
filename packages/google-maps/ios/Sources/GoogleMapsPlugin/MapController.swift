import GoogleMaps
import UIKit

/// One native map. It lives in `host`, a view under the WebView placed where the map element is, which clips the map
/// to the visible part of the element. Use it on the main thread only.
final class MapController: NSObject, GMSMapViewDelegate {
    private final class MarkerEntry {
        var spec: MarkerSpec
        let marker: GMSMarker
        var iconPending: String?
        /// Inside a cluster: kept, but off the map.
        var hidden = false

        init(spec: MarkerSpec, marker: GMSMarker) {
            self.spec = spec
            self.marker = marker
        }
    }

    let id: String
    let host = UIView()
    let mapView: GMSMapView
    private let icons: IconLoader
    private let emit: (String, [String: Any]) -> Void
    private var layout = MapLayout.hidden
    private var events = Set<String>()
    private var markers: [String: MarkerEntry] = [:]
    private var iconSpecs: [String: IconSpec] = [:]
    private var destroyed = false

    init(id: String, options: [String: Any], icons: IconLoader, emit: @escaping (String, [String: Any]) -> Void) {
        self.id = id
        self.icons = icons
        self.emit = emit
        let mapOptions = GMSMapViewOptions()
        mapOptions.camera = MapController.camera(
            from: options["camera"] as? [String: Any],
            current: GMSCameraPosition(latitude: 0, longitude: 0, zoom: 2)
        )
        if let mapId = JSON.string(options["mapId"]) {
            mapOptions.mapID = GMSMapID(identifier: mapId)
        }
        mapView = GMSMapView(options: mapOptions)
        super.init()
        host.clipsToBounds = true
        host.backgroundColor = .clear
        host.isUserInteractionEnabled = true
        host.accessibilityElementsHidden = true
        host.addSubview(mapView)
        mapView.delegate = self
        mapView.settings.indoorPicker = false
        mapView.isIndoorEnabled = false
    }

    // MARK: Layout

    /// Places the map from the layout JavaScript measured. `scrollView` is the WebView's scroll view, whose content
    /// coordinates are document coordinates times its zoom scale.
    func setLayout(_ layout: MapLayout, scrollView: UIScrollView) {
        self.layout = layout
        host.isHidden = !layout.visible
        let scale = scrollView.zoomScale
        host.bounds = CGRect(x: 0, y: 0, width: layout.clip.width * scale, height: layout.clip.height * scale)
        mapView.frame = CGRect(
            x: (layout.map.x - layout.clip.x) * scale,
            y: (layout.map.y - layout.clip.y) * scale,
            width: layout.map.width * scale,
            height: layout.map.height * scale
        )
        follow(scrollView: scrollView)
    }

    /// Moves the map with the WebView's own scrolling, without waiting for JavaScript.
    func follow(scrollView: UIScrollView) {
        guard let parent = host.superview else { return }
        let scale = scrollView.zoomScale
        let origin = scrollView.convert(CGPoint(x: layout.clip.x * scale, y: layout.clip.y * scale), to: parent)
        host.frame.origin = origin
    }

    func accepts(documentX: Double, documentY: Double) -> Bool {
        !destroyed && layout.accepts(documentX, documentY)
    }

    func setEvents(_ events: Set<String>) {
        self.events = events
    }

    // MARK: Options and camera

    func apply(options: [String: Any]) throws {
        if let type = MapController.mapType(options["mapType"] as? String) {
            mapView.mapType = type
        }
        if options.keys.contains("styles") {
            try applyStyles(options["styles"])
        }
        applyColorScheme(options["colorScheme"] as? String)
        applyZoomLimits(min: JSON.float(options["minZoom"]), max: JSON.float(options["maxZoom"]))
        if let padding = options["padding"] as? [String: Any] {
            mapView.padding = UIEdgeInsets(
                top: JSON.double(padding["top"]) ?? 0,
                left: JSON.double(padding["left"]) ?? 0,
                bottom: JSON.double(padding["bottom"]) ?? 0,
                right: JSON.double(padding["right"]) ?? 0
            )
        }
        if let gestures = options["gestures"] as? [String: Any] {
            applyGestures(gestures)
        }
        if let controls = options["controls"] as? [String: Any] {
            applyControls(controls)
        }
        applyLayers(options)
    }

    private func applyStyles(_ value: Any?) throws {
        guard let styles = value as? [Any], !styles.isEmpty else {
            mapView.mapStyle = nil
            return
        }
        let data = try JSONSerialization.data(withJSONObject: styles)
        mapView.mapStyle = try GMSMapStyle(jsonString: String(bytes: data, encoding: .utf8) ?? "[]")
    }

    private func applyColorScheme(_ scheme: String?) {
        switch scheme {
        case "light": mapView.overrideUserInterfaceStyle = .light
        case "dark": mapView.overrideUserInterfaceStyle = .dark
        case "system": mapView.overrideUserInterfaceStyle = .unspecified
        default: break
        }
    }

    private func applyZoomLimits(min minZoom: Float?, max maxZoom: Float?) {
        if minZoom != nil || maxZoom != nil {
            mapView.setMinZoom(minZoom ?? mapView.minZoom, maxZoom: maxZoom ?? mapView.maxZoom)
        }
    }

    private func applyGestures(_ gestures: [String: Any]) {
        if let value = JSON.bool(gestures["scroll"]) { mapView.settings.scrollGestures = value }
        if let value = JSON.bool(gestures["zoom"]) { mapView.settings.zoomGestures = value }
        if let value = JSON.bool(gestures["rotate"]) { mapView.settings.rotateGestures = value }
        if let value = JSON.bool(gestures["tilt"]) { mapView.settings.tiltGestures = value }
    }

    private func applyControls(_ controls: [String: Any]) {
        if let value = JSON.bool(controls["compass"]) { mapView.settings.compassButton = value }
        if let value = JSON.bool(controls["myLocationButton"]) { mapView.settings.myLocationButton = value }
    }

    private func applyLayers(_ options: [String: Any]) {
        if let value = JSON.bool(options["myLocation"]) { mapView.isMyLocationEnabled = value }
        if let value = JSON.bool(options["traffic"]) { mapView.isTrafficEnabled = value }
        if let value = JSON.bool(options["buildings"]) { mapView.isBuildingsEnabled = value }
        if let value = JSON.bool(options["indoor"]) { mapView.isIndoorEnabled = value }
    }

    /// Moves the camera; `done` runs when it arrives or another move interrupts it.
    func setCamera(_ camera: [String: Any]?, duration: Int, done: @escaping () -> Void) {
        let position = MapController.camera(from: camera, current: mapView.camera)
        move(GMSCameraUpdate.setCamera(position), duration: duration, done: done)
    }

    func fitBounds(_ bounds: GMSCoordinateBounds, padding: Double, duration: Int, done: @escaping () -> Void) {
        move(GMSCameraUpdate.fit(bounds, withPadding: padding), duration: duration, done: done)
    }

    func cameraJson() -> [String: Any] {
        MapController.json(camera: mapView.camera)
    }

    func boundsJson() -> [String: Any] {
        MapController.json(bounds: GMSCoordinateBounds(region: mapView.projection.visibleRegion()))
    }

    // MARK: Markers

    /// Applies one `applyMarkers` call.
    func applyMarkers(
        icons iconsJson: [String: Any],
        add: [MarkerSpec],
        update: [MarkerSpec],
        remove: [String],
        hide: [String],
        show: [String],
        duration: Int
    ) {
        for (key, value) in iconsJson {
            if let json = value as? [String: Any] {
                iconSpecs[key] = IconSpec(json: json)
            }
        }
        for id in remove {
            if let entry = markers.removeValue(forKey: id) {
                entry.marker.map = nil
            }
        }
        for spec in add {
            markers.removeValue(forKey: spec.id)?.marker.map = nil
            let marker = GMSMarker(position: CLLocationCoordinate2D(latitude: spec.lat, longitude: spec.lng))
            marker.userData = spec.id
            let entry = MarkerEntry(spec: spec, marker: marker)
            markers[spec.id] = entry
            applyMarker(entry, spec: spec, iconChanged: true)
        }
        for spec in update {
            guard let entry = markers[spec.id] else { continue }
            let previous = entry.spec
            applyMarker(entry, spec: spec, iconChanged: previous.icon != spec.icon)
            if previous.lat != spec.lat || previous.lng != spec.lng {
                let target = CLLocationCoordinate2D(latitude: spec.lat, longitude: spec.lng)
                if duration > 0 {
                    CATransaction.begin()
                    CATransaction.setAnimationDuration(Double(duration) / 1000)
                    entry.marker.position = target
                    CATransaction.commit()
                } else {
                    entry.marker.position = target
                }
            }
        }
        for id in hide {
            guard let entry = markers[id] else { continue }
            entry.hidden = true
            refreshVisibility(entry)
        }
        for id in show {
            guard let entry = markers[id] else { continue }
            entry.hidden = false
            refreshVisibility(entry)
        }
    }

    func destroy() {
        guard !destroyed else { return }
        destroyed = true
        mapView.delegate = nil
        mapView.clear()
        markers.removeAll()
        host.removeFromSuperview()
    }

    private func applyMarker(_ entry: MarkerEntry, spec: MarkerSpec, iconChanged: Bool) {
        let marker = entry.marker
        entry.spec = spec
        // A point of the image: the offset moves the whole image, so the info window follows it unchanged.
        marker.infoWindowAnchor = CGPoint(x: spec.anchorX, y: 0)
        marker.title = spec.title
        marker.snippet = spec.snippet
        marker.zIndex = spec.zIndex
        marker.opacity = spec.opacity
        marker.rotation = spec.rotation
        marker.isFlat = spec.flat
        marker.isDraggable = spec.draggable
        if iconChanged || entry.iconPending != nil {
            setIcon(entry, key: spec.icon)
        }
        applyAnchor(entry)
        refreshVisibility(entry)
    }

    /// A marker waiting for its icon stays off the map, so the default pin never flashes; one in a cluster too.
    private func refreshVisibility(_ entry: MarkerEntry) {
        let shown = entry.spec.visible && !entry.hidden && entry.iconPending == nil
        entry.marker.map = shown ? mapView : nil
    }

    /// The anchor is a fraction of the icon, so an offset in points becomes a fraction of the icon's size: the icon is
    /// drawn the offset away from the position at every zoom, and the position itself does not change.
    private func applyAnchor(_ entry: MarkerEntry) {
        let spec = entry.spec
        var x = spec.anchorX
        var y = spec.anchorY
        if spec.offsetX != 0 || spec.offsetY != 0 {
            let size = entry.marker.icon?.size ?? MapController.defaultPinSize
            if size.width > 0 && size.height > 0 {
                x -= spec.offsetX / Double(size.width)
                y -= spec.offsetY / Double(size.height)
            }
        }
        entry.marker.groundAnchor = CGPoint(x: x, y: y)
    }

    private static let defaultPinSize = GMSMarker.markerImage(with: nil).size

    private func setIcon(_ entry: MarkerEntry, key: String?) {
        guard let key = key else {
            entry.iconPending = nil
            entry.marker.icon = nil
            return
        }
        if let image = icons.cached(key) {
            entry.iconPending = nil
            entry.marker.icon = image
            return
        }
        guard let spec = iconSpecs[key] else {
            entry.iconPending = nil
            entry.marker.icon = nil
            iconError(markerId: entry.spec.id, message: "Unknown icon")
            return
        }
        if entry.iconPending == key { return }
        entry.iconPending = key
        let scale = mapView.window?.screen.scale ?? UIScreen.main.scale
        icons.load(key, spec: spec, scale: scale) { [weak self, weak entry] result in
            guard let self = self, let entry = entry, !self.destroyed,
                  self.markers[entry.spec.id] === entry, entry.iconPending == key else { return }
            entry.iconPending = nil
            switch result {
            case let .success(image):
                entry.marker.icon = image
            case let .failure(error):
                entry.marker.icon = nil
                self.iconError(markerId: entry.spec.id, message: error.localizedDescription)
            }
            self.applyAnchor(entry)
            self.refreshVisibility(entry)
        }
    }

    private func iconError(markerId: String, message: String) {
        send("iconError", ["markerId": markerId, "message": message])
    }

    private func move(_ update: GMSCameraUpdate, duration: Int, done: @escaping () -> Void) {
        if duration < 0 {
            mapView.moveCamera(update)
            done()
            return
        }
        CATransaction.begin()
        if duration > 0 {
            CATransaction.setAnimationDuration(Double(duration) / 1000)
        }
        CATransaction.setCompletionBlock(done)
        mapView.animate(with: update)
        CATransaction.commit()
    }

    private func send(_ type: String, _ data: [String: Any]) {
        if !destroyed && events.contains(type) {
            emit(type, data)
        }
    }

    // MARK: GMSMapViewDelegate

    func mapView(_ mapView: GMSMapView, didTapAt coordinate: CLLocationCoordinate2D) {
        send("click", ["position": MapController.json(coordinate)])
    }

    func mapView(_ mapView: GMSMapView, didLongPressAt coordinate: CLLocationCoordinate2D) {
        send("longClick", ["position": MapController.json(coordinate)])
    }

    func mapView(_ mapView: GMSMapView, willMove gesture: Bool) {
        send("cameraMoveStart", ["gesture": gesture])
    }

    func mapView(_ mapView: GMSMapView, didChange position: GMSCameraPosition) {
        if events.contains("cameraMove") {
            send("cameraMove", ["camera": MapController.json(camera: position)])
        }
    }

    func mapView(_ mapView: GMSMapView, idleAt position: GMSCameraPosition) {
        if events.contains("cameraIdle") {
            send("cameraIdle", ["camera": MapController.json(camera: position), "bounds": boundsJson()])
        }
    }

    func mapView(_ mapView: GMSMapView, didTap marker: GMSMarker) -> Bool {
        guard let id = marker.userData as? String else { return false }
        send("markerClick", ["markerId": id])
        // Show the info window without the default camera move to the marker, as on the web.
        if marker.title != nil || marker.snippet != nil {
            mapView.selectedMarker = marker
        }
        return true
    }

    func mapView(_ mapView: GMSMapView, didBeginDragging marker: GMSMarker) {
        drag("markerDragStart", marker)
    }

    func mapView(_ mapView: GMSMapView, didDrag marker: GMSMarker) {
        drag("markerDrag", marker)
    }

    func mapView(_ mapView: GMSMapView, didEndDragging marker: GMSMarker) {
        if let id = marker.userData as? String, let entry = markers[id] {
            // The marker stays where it was dropped.
            entry.spec.lat = marker.position.latitude
            entry.spec.lng = marker.position.longitude
        }
        drag("markerDragEnd", marker)
    }

    func mapView(_ mapView: GMSMapView, didTapInfoWindowOf marker: GMSMarker) {
        if let id = marker.userData as? String {
            send("infoWindowClick", ["markerId": id])
        }
    }

    func mapView(_ mapView: GMSMapView, didTapPOIWithPlaceID placeID: String, name: String, location: CLLocationCoordinate2D) {
        send("poiClick", ["position": MapController.json(location), "placeId": placeID, "name": name])
    }

    func didTapMyLocationButton(for mapView: GMSMapView) -> Bool {
        send("myLocationButtonClick", [:])
        return false
    }

    private func drag(_ type: String, _ marker: GMSMarker) {
        guard let id = marker.userData as? String else { return }
        send(type, ["markerId": id, "position": MapController.json(marker.position)])
    }

    // MARK: JSON

    static func coordinate(_ json: [String: Any]?) -> CLLocationCoordinate2D? {
        guard let lat = JSON.double(json?["lat"]), let lng = JSON.double(json?["lng"]) else { return nil }
        return CLLocationCoordinate2D(latitude: lat, longitude: lng)
    }

    static func bounds(_ json: [String: Any]?) -> GMSCoordinateBounds? {
        guard let southwest = coordinate(json?["southwest"] as? [String: Any]),
              let northeast = coordinate(json?["northeast"] as? [String: Any]) else { return nil }
        return GMSCoordinateBounds(coordinate: southwest, coordinate: northeast)
    }

    static func camera(from json: [String: Any]?, current: GMSCameraPosition) -> GMSCameraPosition {
        guard let json = json else { return current }
        let target = coordinate(json["target"] as? [String: Any]) ?? current.target
        let zoom = JSON.float(json["zoom"]) ?? current.zoom
        let bearing = JSON.double(json["bearing"]) ?? current.bearing
        let tilt = min(90, max(0, JSON.double(json["tilt"]) ?? current.viewingAngle))
        return GMSCameraPosition(target: target, zoom: zoom, bearing: bearing, viewingAngle: tilt)
    }

    static func mapType(_ value: String?) -> GMSMapViewType? {
        switch value {
        case "normal": return .normal
        case "satellite": return .satellite
        case "hybrid": return .hybrid
        case "terrain": return .terrain
        case "none": return GMSMapViewType.none
        default: return nil
        }
    }

    static func json(_ coordinate: CLLocationCoordinate2D) -> [String: Any] {
        ["lat": coordinate.latitude, "lng": coordinate.longitude]
    }

    static func json(camera: GMSCameraPosition) -> [String: Any] {
        [
            "target": json(camera.target),
            "zoom": Double(camera.zoom),
            "bearing": camera.bearing,
            "tilt": camera.viewingAngle
        ]
    }

    static func json(bounds: GMSCoordinateBounds) -> [String: Any] {
        ["southwest": json(bounds.southWest), "northeast": json(bounds.northEast)]
    }
}
