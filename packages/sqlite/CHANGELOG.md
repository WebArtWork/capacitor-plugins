# @wawjs/capacitor-sqlite

## 9.0.1

### Patch Changes

- [#2](https://github.com/WebArtWork/capacitor-plugins/pull/2) [`fef3045`](https://github.com/WebArtWork/capacitor-plugins/commit/fef3045e45dc95b4cebca70fc31f70958c7d7073) Thanks [@CrackerakiUA](https://github.com/CrackerakiUA)! - Electron: databases are stored in `<userData>/sqlite` instead of `<userData>/databases`, which Chromium deletes when Electron starts (its old WebSQL folder), so data was lost on every restart. Nothing to move: no data survived in the old folder.

## 9.0.0

The first version: SQLite on Android (androidx.sqlite, optional SQLCipher), iOS (SQLCipher), the web
(SQLite WebAssembly in a worker, stored in OPFS) and Electron (`node:sqlite` through the Capawesome Electron
platform), with migrations, transactions, batches and encryption on Android and iOS.
