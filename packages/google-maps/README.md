# @wawjs/capacitor-google-maps

Google Maps for Capacitor apps on Android, iOS, the web and Electron, with one API on every platform.

## What it is for

Apps that show places on a map: stores, deliveries, properties, events. It is built for many markers with custom
icons, SVG included, and for maps that sit inside a scrolling page with HTML drawn over them.

- **Android and iOS**: the native Google Maps SDK. The map is a native view drawn under the WebView where the map
  element is, so it pans and zooms at native speed, and the page around it stays HTML.
- **Web and Electron**: the Maps JavaScript API in the element, with advanced markers. Electron uses the
  [Capawesome Electron platform](https://github.com/capawesome-team/capacitor-electron).

### How the native map works

The idea comes from `cordova-plugin-googlemaps`, which apps remember as fast and reliable:

- **Placement**: the plugin measures the map element in JavaScript (size, position, the part not cut off by
  scrolling ancestors, and the HTML drawn over it) whenever it changes, at most once per frame. The native side puts
  the map there. When the page itself scrolls, the native side moves the map in the same frame, without waiting for
  JavaScript.
- **Touch**: the native side decides on every touch, by itself, whether it belongs to the map (inside the map
  element and not under HTML drawn over it) or to the page. There is no round trip to JavaScript, and a gesture never
  goes half to the map and half to the page.
- **Icons**: every icon is loaded and rendered once, off the main thread, at the size it is shown times the screen
  scale, and shared by all markers that use it. SVG is rendered natively: AndroidSVG on Android, SwiftDraw on iOS.

The map is drawn under the WebView, so the map element and everything behind it must be transparent. The plugin
makes the element and its ancestors transparent while the map exists (`transparentAncestors`) and restores them on
`destroy()`. Elements drawn over the map (buttons, cards, a search bar) keep their own background and catch their own
touches.

## Compatibility

| Plugin | Capacitor | Android | iOS | Web |
| --- | --- | --- | --- | --- |
| 9.x | 9.x | 8.0 (API 26) or later | 16 or later | Current browsers, Electron through `@capawesome/capacitor-electron` |

## Installation

```bash
npm install @wawjs/capacitor-google-maps
npx cap sync
```

### API keys

Create keys in the [Google Cloud console](https://console.cloud.google.com/google/maps-apis) and enable the Maps SDK
for Android, the Maps SDK for iOS and the Maps JavaScript API. Restrict each key to its platform.

### Android

Add the key to `android/app/src/main/AndroidManifest.xml`, inside `<application>`:

```xml
<meta-data
  android:name="com.google.android.geo.API_KEY"
  android:value="YOUR_ANDROID_KEY" />
```

For the user's location (`myLocation: true`), add the location permissions to the manifest and ask for them first,
for example with `@capacitor/geolocation`:

```xml
<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />
<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
```

Variables in `android/variables.gradle` override the library versions: `googleMapsPlayServicesVersion` (default
`20.1.0`), `androidSvgVersion` (`1.4`), `kotlinxCoroutinesVersion` (`1.11.0`), `androidxAppCompatVersion` (`1.8.0`).

### iOS

Pass the key as `apiKey` to `GoogleMap.create()`. For the user's location, add `NSLocationWhenInUseUsageDescription`
to `Info.plist` and ask for the permission first.

The package builds with Swift Package Manager (Google Maps SDK 10 and SwiftDraw). A CocoaPods podspec is included for
apps that still use CocoaPods.

### Web and Electron

Pass the key as `apiKey`. SVG and pin icons use advanced markers, which need a Map ID: pass your own `mapId`, or the
plugin uses `DEMO_MAP_ID` (for development only). JSON `styles` do not apply on the web when a Map ID is used: style
the map in the Cloud console instead.

In Electron, the Content Security Policy must allow the Maps JavaScript API: `https://maps.googleapis.com` and
`https://maps.gstatic.com` in `script-src`, `img-src`, `connect-src` and `font-src`, plus `https://fonts.googleapis.com`
in `style-src`.

## Usage

The element needs a size. On Android and iOS keep it and its ancestors transparent (the plugin does this by default):

```html
<div id="map" style="width: 100%; height: 400px"></div>
```

```ts
import { GoogleMap } from '@wawjs/capacitor-google-maps';

interface Store {
  name: string;
}

const map = await GoogleMap.create<Store>({
  id: 'stores',
  element: document.getElementById('map')!,
  apiKey: 'YOUR_IOS_OR_WEB_KEY',
  options: {
    camera: { target: { lat: 48.6845, lng: 26.5859 }, zoom: 13 },
    controls: { compass: true },
  },
});

await map.setMarkers([
  {
    id: 'center',
    position: { lat: 48.6845, lng: 26.5859 },
    title: 'Center',
    icon: { url: 'assets/icons/store.svg', size: { width: 32, height: 40 } },
    data: { name: 'Center' },
  },
  {
    id: 'old-town',
    position: { lat: 48.6782, lng: 26.5734 },
    icon: { pin: { background: '#1A73E8', glyph: '2' } },
    data: { name: 'Old town' },
  },
]);

map.on('markerClick', ({ marker }) => console.log(marker.data?.name));
```

### Markers

Every marker has an id the app chooses. All marker methods take lists and make one call to the native side, however
many markers change:

- `addMarkers(markers)` adds markers; it rejects, and adds nothing, when an id is already on the map.
- `updateMarkers(updates, { animate })` changes only the fields given; position changes can be animated.
- `removeMarkers(ids)` and `clearMarkers()` remove them.
- `setMarkers(markers)` makes the map show exactly this list: it adds new ids, updates the markers that changed and
  removes the rest. Use it when the app's data changes, for example after a search.

`data` stays in JavaScript and comes back with the marker's events. A marker dragged by the user keeps its new
position: `getMarker(id)` returns it, and the next `setMarkers` compares against it.

### Icons

| Icon | Example |
| --- | --- |
| A file of the app | `{ url: 'assets/pin.svg', size: { width: 32, height: 40 } }` |
| An image on the network | `{ url: 'https://example.com/pin.png' }` |
| A data URL | `{ url: 'data:image/svg+xml;base64,...' }` |
| SVG markup | `{ svg: '<svg xmlns="http://www.w3.org/2000/svg" ...>...</svg>', size: { width: 24, height: 24 } }` |
| A pin | `{ pin: { background: '#34A853', glyph: 'A' } }` |

- `size` is in CSS pixels. Without it, an SVG uses its `width` and `height` (or its `viewBox`), and a PNG or JPEG one
  image pixel per CSS pixel, as on the web.
- `anchor` is the point of the icon that sits on the position, as fractions: `{ x: 0.5, y: 1 }` (the default) is the
  middle of the bottom edge, `{ x: 0.5, y: 0.5 }` the center.
- Icons with the same source and size are loaded once and shared, so thousands of markers with a few icons cost a few
  images.
- While its icon loads, a marker stays hidden; if the icon fails, the marker shows the default pin and the map sends
  `iconError`.

### HTML over the map

Anything drawn over the map element (a floating button, a bottom sheet, a search bar) gets its own touches: the
plugin samples the map area to find such elements. An element too small for the sampling grid (under about 16 CSS
pixels) can be marked with the `data-map-overlay` attribute so it is always treated as drawn over the map.

The plugin follows size, position and scroll changes by itself. After a change it cannot see, such as a CSS transform
animation, call `map.refreshLayout()`.

### Events

```ts
const listener = map.on('cameraIdle', ({ camera, bounds }) => loadMarkersIn(bounds));
listener.remove();
```

The native side only sends the events the app listens to, so `cameraMove` costs nothing until it is used.

## Coming from @capacitor/google-maps

- Marker ids are chosen by the app (`id`), and every marker method takes a list.
- Icons are one `icon` field: `{ url }`, `{ svg }` or `{ pin }`, with `size` and `anchor`.
- Events use `map.on(name, handler)`; every event of a marker carries the marker with its `data`.
- The map element must be transparent on Android and iOS; the plugin makes its ancestors transparent for you.

## Platform notes

- **Android**: the map is a `MapView` under the WebView. The WebView's background is made transparent while a map
  exists.
- **iOS**: the map is a `GMSMapView` inside the WebView, behind the view that draws the page. No private WebKit views
  are used.
- **Web**: `cameraMove` fires at most once per animation frame. `setCamera` animations are drawn by the plugin.

## API

<docgen-index>

* [`create(...)`](#create)
* [Interfaces](#interfaces)
* [Type Aliases](#type-aliases)

</docgen-index>

<docgen-api>
<!--Update the source file JSDoc comments and rerun docgen to update the docs below-->

The plugin's entry point: `GoogleMap.create(...)`.

### create(...)

```typescript
create<T = unknown>(options: CreateMapOptions) => Promise<GoogleMapInstance<T>>
```

| Param         | Type                                                          |
| ------------- | ------------------------------------------------------------- |
| **`options`** | <code><a href="#createmapoptions">CreateMapOptions</a></code> |

**Returns:** <code>Promise&lt;<a href="#googlemapinstance">GoogleMapInstance</a>&lt;T&gt;&gt;</code>

--------------------


### Interfaces


#### GoogleMapInstance

A map created with `GoogleMap.create()`. `T` is the type of the markers' `data`.

| Prop     | Type                |
| -------- | ------------------- |
| **`id`** | <code>string</code> |

| Method            | Signature                                                                                                                                                                                               | Description                                                                                                                                                            |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **setOptions**    | (options: <a href="#mapoptions">MapOptions</a>) =&gt; Promise&lt;void&gt;                                                                                                                               |                                                                                                                                                                        |
| **setCamera**     | (update: <a href="#cameraupdate">CameraUpdate</a>) =&gt; Promise&lt;void&gt;                                                                                                                            | Resolves when the camera arrives (after the animation, if any).                                                                                                        |
| **getCamera**     | () =&gt; Promise&lt;<a href="#cameraposition">CameraPosition</a>&gt;                                                                                                                                    |                                                                                                                                                                        |
| **fitBounds**     | (bounds: <a href="#latlngbounds">LatLngBounds</a>, options?: <a href="#fitboundsoptions">FitBoundsOptions</a> \| undefined) =&gt; Promise&lt;void&gt;                                                   |                                                                                                                                                                        |
| **getBounds**     | () =&gt; Promise&lt;<a href="#latlngbounds">LatLngBounds</a>&gt;                                                                                                                                        |                                                                                                                                                                        |
| **addMarkers**    | (markers: <a href="#marker">Marker</a>&lt;T&gt;[]) =&gt; Promise&lt;void&gt;                                                                                                                            | Adds markers in one call. Rejects when an id is already on the map; nothing is added then.                                                                             |
| **updateMarkers** | (updates: <a href="#markerupdate">MarkerUpdate</a>&lt;T&gt;[], options?: <a href="#updatemarkersoptions">UpdateMarkersOptions</a> \| undefined) =&gt; Promise&lt;void&gt;                               | Changes markers in one call. Rejects when an id is not on the map; nothing changes then.                                                                               |
| **removeMarkers** | (ids: string[]) =&gt; Promise&lt;void&gt;                                                                                                                                                               | Removes markers in one call. Unknown ids are ignored.                                                                                                                  |
| **setMarkers**    | (markers: <a href="#marker">Marker</a>&lt;T&gt;[], options?: <a href="#updatemarkersoptions">UpdateMarkersOptions</a> \| undefined) =&gt; Promise&lt;void&gt;                                           | Makes the map show exactly these markers: adds the new ids, updates the changed ones and removes the rest, in one call.                                                |
| **clearMarkers**  | () =&gt; Promise&lt;void&gt;                                                                                                                                                                            |                                                                                                                                                                        |
| **getMarker**     | (id: string) =&gt; <a href="#marker">Marker</a>&lt;T&gt; \| undefined                                                                                                                                   |                                                                                                                                                                        |
| **getMarkers**    | () =&gt; <a href="#marker">Marker</a>&lt;T&gt;[]                                                                                                                                                        |                                                                                                                                                                        |
| **on**            | &lt;K extends keyof <a href="#mapevents">MapEvents</a>&lt;T&gt;&gt;(event: K, handler: (event: <a href="#mapevents">MapEvents</a>&lt;T&gt;[K]) =&gt; void) =&gt; <a href="#maplistener">MapListener</a> |                                                                                                                                                                        |
| **refreshLayout** | () =&gt; void                                                                                                                                                                                           | Measures the element again. The plugin follows size, position and scroll changes by itself; call this after a change it cannot see, such as a CSS transform animation. |
| **destroy**       | () =&gt; Promise&lt;void&gt;                                                                                                                                                                            | Removes the map and its listeners.                                                                                                                                     |


#### MapOptions

| Prop              | Type                                                                                            | Description                                                                                                                                                                             |
| ----------------- | ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`camera`**      | <code><a href="#partial">Partial</a>&lt;<a href="#cameraposition">CameraPosition</a>&gt;</code> | Where the camera starts. Default: zoom 2 over `{ lat: 0, lng: 0 }`.                                                                                                                     |
| **`mapType`**     | <code><a href="#maptype">MapType</a></code>                                                     | Default: `'normal'`.                                                                                                                                                                    |
| **`mapId`**       | <code>string</code>                                                                             | A Map ID from the Google Cloud console (cloud styling, vector maps). On the web it is required for SVG and pin icons to use advanced markers; without it the plugin uses `DEMO_MAP_ID`. |
| **`styles`**      | <code>MapStyleRule[]</code>                                                                     | JSON style rules. Ignored on the web when a Map ID is used: style the map in the cloud console instead.                                                                                 |
| **`colorScheme`** | <code><a href="#colorscheme">ColorScheme</a></code>                                             | Default: `'light'`.                                                                                                                                                                     |
| **`minZoom`**     | <code>number</code>                                                                             |                                                                                                                                                                                         |
| **`maxZoom`**     | <code>number</code>                                                                             |                                                                                                                                                                                         |
| **`padding`**     | <code><a href="#padding">Padding</a></code>                                                     | Space in CSS pixels the map keeps free for UI drawn over it (controls, camera centering).                                                                                               |
| **`gestures`**    | <code><a href="#gestureoptions">GestureOptions</a></code>                                       |                                                                                                                                                                                         |
| **`controls`**    | <code><a href="#controloptions">ControlOptions</a></code>                                       |                                                                                                                                                                                         |
| **`myLocation`**  | <code>boolean</code>                                                                            | Show the user's location. The app asks for the location permission first (for example with `@capacitor/geolocation`). Default: `false`.                                                 |
| **`traffic`**     | <code>boolean</code>                                                                            | Default: `false`.                                                                                                                                                                       |
| **`buildings`**   | <code>boolean</code>                                                                            | Default: `true`.                                                                                                                                                                        |
| **`indoor`**      | <code>boolean</code>                                                                            | Default: `false`.                                                                                                                                                                       |


#### CameraPosition

| Prop          | Type                                      | Description                                                  |
| ------------- | ----------------------------------------- | ------------------------------------------------------------ |
| **`target`**  | <code><a href="#latlng">LatLng</a></code> |                                                              |
| **`zoom`**    | <code>number</code>                       |                                                              |
| **`bearing`** | <code>number</code>                       | Direction the camera faces, in degrees clockwise from north. |
| **`tilt`**    | <code>number</code>                       | Angle from the nadir, in degrees.                            |


#### LatLng

| Prop      | Type                |
| --------- | ------------------- |
| **`lat`** | <code>number</code> |
| **`lng`** | <code>number</code> |


#### MapStyleRule

One rule of a JSON map style, as Google documents it for all three platforms.

| Prop              | Type                                                                                   |
| ----------------- | -------------------------------------------------------------------------------------- |
| **`featureType`** | <code>string</code>                                                                    |
| **`elementType`** | <code>string</code>                                                                    |
| **`stylers`**     | <code><a href="#record">Record</a>&lt;string, string \| number \| boolean&gt;[]</code> |


#### Padding

| Prop         | Type                |
| ------------ | ------------------- |
| **`top`**    | <code>number</code> |
| **`right`**  | <code>number</code> |
| **`bottom`** | <code>number</code> |
| **`left`**   | <code>number</code> |


#### GestureOptions

| Prop         | Type                 | Description      |
| ------------ | -------------------- | ---------------- |
| **`scroll`** | <code>boolean</code> | Default: `true`. |
| **`zoom`**   | <code>boolean</code> | Default: `true`. |
| **`rotate`** | <code>boolean</code> | Default: `true`. |
| **`tilt`**   | <code>boolean</code> | Default: `true`. |


#### ControlOptions

| Prop                   | Type                 | Description                                                                             |
| ---------------------- | -------------------- | --------------------------------------------------------------------------------------- |
| **`zoom`**             | <code>boolean</code> | Zoom buttons (Android and web). Default: `false`.                                       |
| **`compass`**          | <code>boolean</code> | Compass shown when the map is rotated (Android and iOS). Default: `true`.               |
| **`myLocationButton`** | <code>boolean</code> | Button that moves the camera to the user's location (Android and iOS). Default: `true`. |
| **`mapType`**          | <code>boolean</code> | Map type and full screen buttons on the web. Default: `false`.                          |


#### CameraUpdate

| Prop          | Type                                                                     | Description                                                                      |
| ------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| **`animate`** | <code>boolean \| <a href="#animationoptions">AnimationOptions</a></code> | Animate the move. `true` uses the platform's default duration. Default: `false`. |


#### AnimationOptions

| Prop           | Type                | Description                                                     |
| -------------- | ------------------- | --------------------------------------------------------------- |
| **`duration`** | <code>number</code> | Duration in milliseconds. Default: the platform's own duration. |


#### LatLngBounds

| Prop            | Type                                      |
| --------------- | ----------------------------------------- |
| **`southwest`** | <code><a href="#latlng">LatLng</a></code> |
| **`northeast`** | <code><a href="#latlng">LatLng</a></code> |


#### FitBoundsOptions

| Prop          | Type                                                                     | Description                                                    |
| ------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------- |
| **`padding`** | <code>number</code>                                                      | Space in CSS pixels kept free around the bounds. Default: `0`. |
| **`animate`** | <code>boolean \| <a href="#animationoptions">AnimationOptions</a></code> |                                                                |


#### Marker

| Prop            | Type                                              | Description                                                                                     |
| --------------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| **`id`**        | <code>string</code>                               | The app's id for the marker. Unique on its map.                                                 |
| **`position`**  | <code><a href="#latlng">LatLng</a></code>         |                                                                                                 |
| **`icon`**      | <code><a href="#markericon">MarkerIcon</a></code> | Default: the platform's red pin.                                                                |
| **`title`**     | <code>string</code>                               | Shown in the info window when the marker is tapped.                                             |
| **`snippet`**   | <code>string</code>                               | Second line of the info window.                                                                 |
| **`zIndex`**    | <code>number</code>                               |                                                                                                 |
| **`opacity`**   | <code>number</code>                               | From `0` to `1`. Default: `1`.                                                                  |
| **`rotation`**  | <code>number</code>                               | Degrees clockwise. Default: `0`.                                                                |
| **`flat`**      | <code>boolean</code>                              | Lie flat on the map (rotates and tilts with it) instead of facing the camera. Default: `false`. |
| **`draggable`** | <code>boolean</code>                              | Default: `false`.                                                                               |
| **`visible`**   | <code>boolean</code>                              | Default: `true`.                                                                                |
| **`data`**      | <code>T</code>                                    | Any data of the app. It stays in JavaScript and comes back with the marker's events.            |


#### UrlIcon

An image by URL: `https:` or `http:`, a `data:` URL, or a file of the app (`/assets/pin.svg`, `assets/pin.png`).
SVG files and `data:image/svg+xml` URLs are rendered as SVG.

| Prop         | Type                                      | Description                                                                                                           |
| ------------ | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| **`url`**    | <code>string</code>                       |                                                                                                                       |
| **`size`**   | <code><a href="#size">Size</a></code>     | <a href="#size">Size</a> on screen. Default: the image's own size (for SVG, its `width` and `height`, else 32 by 32). |
| **`anchor`** | <code><a href="#anchor">Anchor</a></code> | Default: `{ x: 0.5, y: 1 }`.                                                                                          |


#### Size

| Prop         | Type                | Description                           |
| ------------ | ------------------- | ------------------------------------- |
| **`width`**  | <code>number</code> | Width in CSS pixels (points on iOS).  |
| **`height`** | <code>number</code> | Height in CSS pixels (points on iOS). |


#### Anchor

A point inside an icon, as fractions of its size: `{ x: 0, y: 0 }` is the top left corner, `{ x: 0.5, y: 1 }` the
middle of the bottom edge.

| Prop    | Type                |
| ------- | ------------------- |
| **`x`** | <code>number</code> |
| **`y`** | <code>number</code> |


#### SvgIcon

An SVG document as text, for example `'&lt;svg xmlns="http://www.w3.org/2000/svg" ...&gt;...&lt;/svg&gt;'`.

| Prop         | Type                                      | Description                                                                                                     |
| ------------ | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| **`svg`**    | <code>string</code>                       |                                                                                                                 |
| **`size`**   | <code><a href="#size">Size</a></code>     | <a href="#size">Size</a> on screen. Default: the SVG's `width` and `height`, else its `viewBox`, else 32 by 32. |
| **`anchor`** | <code><a href="#anchor">Anchor</a></code> | Default: `{ x: 0.5, y: 1 }`.                                                                                    |


#### PinIcon

A map pin drawn by the plugin. It looks the same on every platform.

| Prop      | Type                                                                                                        |
| --------- | ----------------------------------------------------------------------------------------------------------- |
| **`pin`** | <code>{ background?: string; border?: string; glyphColor?: string; glyph?: string; scale?: number; }</code> |


#### UpdateMarkersOptions

| Prop          | Type                                                                     | Description               |
| ------------- | ------------------------------------------------------------------------ | ------------------------- |
| **`animate`** | <code>boolean \| <a href="#animationoptions">AnimationOptions</a></code> | Animate position changes. |


#### MapListener

| Method     | Signature     |
| ---------- | ------------- |
| **remove** | () =&gt; void |


#### MapEvents

| Prop                        | Type                                                                  | Description                                          |
| --------------------------- | --------------------------------------------------------------------- | ---------------------------------------------------- |
| **`click`**                 | <code><a href="#mapclickevent">MapClickEvent</a></code>               |                                                      |
| **`longClick`**             | <code><a href="#mapclickevent">MapClickEvent</a></code>               |                                                      |
| **`cameraMoveStart`**       | <code><a href="#cameramovestartevent">CameraMoveStartEvent</a></code> |                                                      |
| **`cameraMove`**            | <code><a href="#cameraevent">CameraEvent</a></code>                   | Fires at most once per frame while the camera moves. |
| **`cameraIdle`**            | <code><a href="#cameraidleevent">CameraIdleEvent</a></code>           |                                                      |
| **`markerClick`**           | <code><a href="#markerevent">MarkerEvent</a>&lt;T&gt;</code>          |                                                      |
| **`markerDragStart`**       | <code><a href="#markerdragevent">MarkerDragEvent</a>&lt;T&gt;</code>  |                                                      |
| **`markerDrag`**            | <code><a href="#markerdragevent">MarkerDragEvent</a>&lt;T&gt;</code>  |                                                      |
| **`markerDragEnd`**         | <code><a href="#markerdragevent">MarkerDragEvent</a>&lt;T&gt;</code>  |                                                      |
| **`infoWindowClick`**       | <code><a href="#markerevent">MarkerEvent</a>&lt;T&gt;</code>          |                                                      |
| **`poiClick`**              | <code><a href="#poiclickevent">PoiClickEvent</a></code>               |                                                      |
| **`myLocationButtonClick`** | <code><a href="#record">Record</a>&lt;string, never&gt;</code>        |                                                      |
| **`iconError`**             | <code><a href="#iconerrorevent">IconErrorEvent</a></code>             |                                                      |


#### MapClickEvent

| Prop           | Type                                      |
| -------------- | ----------------------------------------- |
| **`position`** | <code><a href="#latlng">LatLng</a></code> |


#### CameraMoveStartEvent

| Prop          | Type                 | Description                                                   |
| ------------- | -------------------- | ------------------------------------------------------------- |
| **`gesture`** | <code>boolean</code> | `true` when the user moved the map, `false` when the app did. |


#### CameraEvent

| Prop         | Type                                                      |
| ------------ | --------------------------------------------------------- |
| **`camera`** | <code><a href="#cameraposition">CameraPosition</a></code> |


#### CameraIdleEvent

| Prop         | Type                                                      |
| ------------ | --------------------------------------------------------- |
| **`camera`** | <code><a href="#cameraposition">CameraPosition</a></code> |
| **`bounds`** | <code><a href="#latlngbounds">LatLngBounds</a></code>     |


#### MarkerEvent

| Prop         | Type                                               |
| ------------ | -------------------------------------------------- |
| **`marker`** | <code><a href="#marker">Marker</a>&lt;T&gt;</code> |


#### MarkerDragEvent

| Prop           | Type                                               |
| -------------- | -------------------------------------------------- |
| **`marker`**   | <code><a href="#marker">Marker</a>&lt;T&gt;</code> |
| **`position`** | <code><a href="#latlng">LatLng</a></code>          |


#### PoiClickEvent

| Prop           | Type                                      |
| -------------- | ----------------------------------------- |
| **`position`** | <code><a href="#latlng">LatLng</a></code> |
| **`placeId`**  | <code>string</code>                       |
| **`name`**     | <code>string</code>                       |


#### IconErrorEvent

| Prop           | Type                | Description                                                                 |
| -------------- | ------------------- | --------------------------------------------------------------------------- |
| **`markerId`** | <code>string</code> | The marker that shows the default pin because its icon could not be loaded. |
| **`message`**  | <code>string</code> |                                                                             |


#### CreateMapOptions

| Prop                       | Type                                              | Description                                                                                                                                                                                                                                                                                                |
| -------------------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`id`**                   | <code>string</code>                               | A unique id for the map. Creating a second map with the same id fails.                                                                                                                                                                                                                                     |
| **`element`**              | <code>HTMLElement</code>                          | The element the map fills. It must have a size. On Android and iOS the native map is drawn under the WebView where this element is, so the element and the elements behind it must be transparent: the plugin makes the element's ancestors transparent while the map exists (see `transparentAncestors`). |
| **`apiKey`**               | <code>string</code>                               | The Google Maps API key for the web and iOS. Android reads its key from `AndroidManifest.xml` (see the README).                                                                                                                                                                                            |
| **`options`**              | <code><a href="#mapoptions">MapOptions</a></code> |                                                                                                                                                                                                                                                                                                            |
| **`transparentAncestors`** | <code>boolean</code>                              | Make the element's ancestors (`html` and `body` included) transparent while the map exists, so the native map under the WebView shows through. Their inline background is restored on `destroy()`. Default: `true`.                                                                                        |


### Type Aliases


#### Partial

Make all properties in T optional

<code>{
 [P in keyof T]?: T[P];
 }</code>


#### MapType

<code>'normal' | 'satellite' | 'hybrid' | 'terrain' | 'none'</code>


#### Record

Construct a type with a set of properties K of type T

<code>{
 [P in K]: T;
 }</code>


#### ColorScheme

<code>'light' | 'dark' | 'system'</code>


#### MarkerIcon

<code><a href="#urlicon">UrlIcon</a> | <a href="#svgicon">SvgIcon</a> | <a href="#pinicon">PinIcon</a></code>


#### MarkerUpdate

The fields of a marker to change. A field set to `undefined` keeps its value.

<code><a href="#pick">Pick</a>&lt;<a href="#marker">Marker</a>&lt;T&gt;, 'id'&gt; & <a href="#partial">Partial</a>&lt;<a href="#omit">Omit</a>&lt;<a href="#marker">Marker</a>&lt;T&gt;, 'id'&gt;&gt;</code>


#### Pick

From T, pick a set of properties whose keys are in the union K

<code>{
 [P in K]: T[P];
 }</code>


#### Omit

Construct a type with the properties of T except for those in type K.

<code><a href="#pick">Pick</a>&lt;T, <a href="#exclude">Exclude</a>&lt;keyof T, K&gt;&gt;</code>


#### Exclude

<a href="#exclude">Exclude</a> from T those types that are assignable to U

<code>T extends U ? never : T</code>

</docgen-api>
