# @wawjs/capacitor-sqlite

## 9.0.3

### Patch Changes

- [#12](https://github.com/WebArtWork/capacitor-plugins/pull/12) [`a6681e5`](https://github.com/WebArtWork/capacitor-plugins/commit/a6681e5e45656174a1f852a8c3231483fdb82dba) Thanks [@CrackerakiUA](https://github.com/CrackerakiUA)! - The package homepage on npm now opens the plugin's page in the demo app, capacitor-app.webart.work.

## 9.0.2

### Patch Changes

- [#9](https://github.com/WebArtWork/capacitor-plugins/pull/9) [`027bb92`](https://github.com/WebArtWork/capacitor-plugins/commit/027bb9250978632d5758717334bb28b2ca5ae4b2) Thanks [@CrackerakiUA](https://github.com/CrackerakiUA)! - The `@capacitor/core` peer is now `^9.0.0` instead of `>=9.0.0`, so npm warns when an app uses a Capacitor major the plugin does not support.

- [#11](https://github.com/WebArtWork/capacitor-plugins/pull/11) [`4bb437e`](https://github.com/WebArtWork/capacitor-plugins/commit/4bb437e8cf39e04a4d27e612d1e486fec8fb4ee8) Thanks [@CrackerakiUA](https://github.com/CrackerakiUA)! - Adds `AI.md` to the package: notes for coding agents that work in an app using this plugin (what it wraps, the JS API, usage rules and traps).

## 9.0.1

### Patch Changes

- [#2](https://github.com/WebArtWork/capacitor-plugins/pull/2) [`fef3045`](https://github.com/WebArtWork/capacitor-plugins/commit/fef3045e45dc95b4cebca70fc31f70958c7d7073) Thanks [@CrackerakiUA](https://github.com/CrackerakiUA)! - Electron: databases are stored in `<userData>/sqlite` instead of `<userData>/databases`, which Chromium deletes when Electron starts (its old WebSQL folder), so data was lost on every restart. Nothing to move: no data survived in the old folder.

## 9.0.0

The first version: SQLite on Android (androidx.sqlite, optional SQLCipher), iOS (SQLCipher), the web
(SQLite WebAssembly in a worker, stored in OPFS) and Electron (`node:sqlite` through the Capawesome Electron
platform), with migrations, transactions, batches and encryption on Android and iOS.
