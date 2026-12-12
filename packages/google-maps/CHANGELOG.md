# @wawjs/capacitor-google-maps

## 9.0.0

The first version: native Google Maps on Android and iOS drawn under the WebView, with the map placed from the
element's measured layout, native scroll following and native touch routing (HTML over the map keeps its touches);
the Maps JavaScript API on the web and Electron. Markers with app ids and batch calls (`addMarkers`,
`updateMarkers` with animation, `removeMarkers`, `setMarkers`), icons from app files, URLs, data URLs, SVG markup
and pins, with SVG rendered natively (AndroidSVG, SwiftDraw) and one cached image per icon. Camera, bounds, options
and typed events.
Clustering (`setMarkerLayout({ clustering })`, computed the same way on every platform, with custom cluster icons
and `clusterClick`), and markers on the same spot spread around it on screen while keeping their real positions.
