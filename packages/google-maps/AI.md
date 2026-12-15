# AI usage guide for @wawjs/capacitor-google-maps

Context for Codex, Claude Code, Cursor and other coding agents in a Capacitor 9 app that depends on
`@wawjs/capacitor-google-maps`.

## Agent instructions

Copy these notes into the project's `AGENTS.md` or `CLAUDE.md`:

```md
- This Capacitor 9 app uses `@wawjs/capacitor-google-maps` for maps on Android, iOS, the web and Electron.
  Import `GoogleMap` from `@wawjs/capacitor-google-maps`; do not mix it with `@capacitor/google-maps`.
- Call it only through one feature service (for example `MapService`), never from pages or components directly.
  The service owns `GoogleMap.create(...)`, the map instance and `destroy()`.
- `GoogleMap.create({ id, element, apiKey, options })` needs an element with a size. On Android and iOS the map
  is a native view under the WebView: the element and its ancestors must be transparent (the plugin does this by
  default with `transparentAncestors`). Call `map.destroy()` when the page leaves.
- Marker ids are chosen by the app. All marker methods take lists. To show new data use
  `setMarkers(list)` (adds, updates and removes in one call), not a loop of single calls.
- Icons are one `icon` field: `{ url }`, `{ svg }` or `{ pin }`, with `size` (CSS pixels) and `anchor`.
- Clustering is `setMarkerLayout({ clustering: ... })`. Markers on the same spot are spread by default.
- Events use `map.on(name, handler)`, which returns a listener with `remove()`. Only events with a listener are
  sent from the native side.
- After a layout change the plugin cannot see (a CSS transform animation), call `map.refreshLayout()`.
- Keys: restrict each key to its platform. Web and Electron need a Map ID for SVG and pin icons (`mapId`; the
  default `DEMO_MAP_ID` is for development only). Never commit a production key into a public repository.
- The package major is the Capacitor major (`9.x.y`).
```

## What it wraps

- Android: the native Google Maps SDK (`MapView` under the WebView). iOS: the Google Maps SDK 10 (`GMSMapView`
  behind the page). Web and Electron: the Maps JavaScript API with advanced markers (Electron through
  `@capawesome/capacitor-electron`).
- The plugin measures the map element in JavaScript and places the native map there; the native side decides
  by itself whether a touch belongs to the map or to HTML drawn over it.

## JS API

- `GoogleMap.create<T>({ id, element, apiKey, mapId?, options?, markerLayout? })` returns a map.
- Map: `setOptions`, `setCamera`, `getCamera`, `fitBounds`, `getBounds`, `addMarkers`, `updateMarkers`,
  `removeMarkers`, `setMarkers`, `clearMarkers`, `getMarker`, `getMarkers`, `setMarkerLayout`, `on`,
  `refreshLayout`, `destroy`. The marker `data` field stays in JavaScript and comes back with marker events.

## Traps

- `addMarkers` rejects, and adds nothing, when an id already exists. Use `setMarkers` for sync.
- `getMarker` and `getMarkers` read the JavaScript copy; a dragged marker keeps its new position there.
- An icon that fails to load shows the default pin and sends `iconError`.
- JSON `styles` do not apply on the web when a Map ID is used: style the map in the Google Cloud console.
- In Electron the Content Security Policy must allow `maps.googleapis.com` and `maps.gstatic.com`.
- Elements under about 16 CSS pixels drawn over the map need the `data-map-overlay` attribute to catch touches.
- Location (`myLocation`) needs the platform permission granted first (for example with
  `@capacitor/geolocation`).

## Boundaries

- Android and iOS builds are checked in CI on native runners; the web build is checked by `verify:web`.
- Nothing here calls a server of ours. The API key belongs to the app.
