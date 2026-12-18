# @wawjs/capacitor-google-maps

## 9.0.2

### Patch Changes

- [#12](https://github.com/WebArtWork/capacitor-plugins/pull/12) [`a6681e5`](https://github.com/WebArtWork/capacitor-plugins/commit/a6681e5e45656174a1f852a8c3231483fdb82dba) Thanks [@CrackerakiUA](https://github.com/CrackerakiUA)! - The package homepage on npm now opens the plugin's page in the demo app, capacitor-app.webart.work.

## 9.0.1

### Patch Changes

- [#9](https://github.com/WebArtWork/capacitor-plugins/pull/9) [`027bb92`](https://github.com/WebArtWork/capacitor-plugins/commit/027bb9250978632d5758717334bb28b2ca5ae4b2) Thanks [@CrackerakiUA](https://github.com/CrackerakiUA)! - The `@capacitor/core` peer is now `^9.0.0` instead of `>=9.0.0`, so npm warns when an app uses a Capacitor major the plugin does not support.

- [#11](https://github.com/WebArtWork/capacitor-plugins/pull/11) [`4bb437e`](https://github.com/WebArtWork/capacitor-plugins/commit/4bb437e8cf39e04a4d27e612d1e486fec8fb4ee8) Thanks [@CrackerakiUA](https://github.com/CrackerakiUA)! - Adds `AI.md` to the package: notes for coding agents that work in an app using this plugin (what it wraps, the JS API, usage rules and traps).

## 9.0.0

The first version: native Google Maps on Android and iOS drawn under the WebView, with the map placed from the
element's measured layout, native scroll following and native touch routing (HTML over the map keeps its touches);
the Maps JavaScript API on the web and Electron. Markers with app ids and batch calls (`addMarkers`,
`updateMarkers` with animation, `removeMarkers`, `setMarkers`), icons from app files, URLs, data URLs, SVG markup
and pins, with SVG rendered natively (AndroidSVG, SwiftDraw) and one cached image per icon. Camera, bounds, options
and typed events.
Clustering (`setMarkerLayout({ clustering })`, computed the same way on every platform, with custom cluster icons
and `clusterClick`), and markers on the same spot spread around it on screen while keeping their real positions.
