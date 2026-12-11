import UIKit

/// A transparent view over the WebView that decides, on every touch and without asking JavaScript, whether it belongs
/// to a map. For a map it returns the map's own view from `hitTest`, so the map gets the whole gesture; otherwise it
/// returns nil and UIKit goes on to the WebView below, as if the router were not there.
final class TouchRouterView: UIView {
    var findMap: ((CGPoint) -> MapController?)?

    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = .clear
        isOpaque = false
        isAccessibilityElement = false
        autoresizingMask = [.flexibleWidth, .flexibleHeight]
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("init(coder:) is not supported")
    }

    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        guard isUserInteractionEnabled, !isHidden, let map = findMap?(point) else { return nil }
        let mapView = map.mapView
        let local = convert(point, to: mapView)
        return mapView.hitTest(local, with: event) ?? mapView
    }
}
