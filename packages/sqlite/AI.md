# AI usage guide for @wawjs/capacitor-sqlite

Context for Codex, Claude Code, Cursor and other coding agents in a Capacitor 9 app that depends on
`@wawjs/capacitor-sqlite`.

## Agent instructions

Copy these notes into the project's `AGENTS.md` or `CLAUDE.md`:

```md
- This Capacitor 9 app uses `@wawjs/capacitor-sqlite` for structured data on the device (Android, iOS, web,
  Electron). Import `Sqlite` from `@wawjs/capacitor-sqlite`.
- Call it only through one feature service (for example `DatabaseService`), never from pages or components
  directly. The service opens the database once with `Sqlite.open({ name, migrations })` and closes it on exit.
- Schema changes are migrations with a higher `version`. Never edit a migration that has shipped.
- Use `?` parameters in `run` and `query`, never string concatenation. Parameters are strings, numbers, booleans,
  `null` and `Uint8Array`.
- Inside `db.transaction(async tx => ...)` use `tx`, never `db`: calling `db` inside the callback waits for the
  transaction and never resolves. Use `batch([...])` for bulk inserts.
- Errors reject with a `code`: `SQLITE_ERROR`, `NOT_OPEN`, `INVALID_ARGUMENT`, `ENCRYPTION_UNAVAILABLE`.
- The package major is the Capacitor major (`9.x.y`).
```

## What it wraps

- Android: androidx.sqlite (bundled SQLite), SQLCipher optional. iOS: SQLCipher. Web: the official SQLite
  WebAssembly build in a worker, stored in the origin private file system. Electron: Node.js `node:sqlite`
  through `@capawesome/capacitor-electron`.
- Migrations, transactions, call order and value conversion are written once in TypeScript.

## JS API

`Sqlite.open(options)`, `Sqlite.deleteDatabase(options)`, `Sqlite.getSqliteVersion()`. An open database has `execute`, `run`,
`query`, `batch`, `transaction`, `changeEncryptionKey`, `getVersion` and `close`.

## Traps

- `encryptionKey` on Android needs `net.zetetic:sqlcipher-android` added to the app's `android/app/build.gradle`;
  without it `open` rejects with `ENCRYPTION_UNAVAILABLE`. Encryption is not available on the web or in Electron.
- Do not add another SQLite library to an iOS app: two copies can conflict.
- Integers outside JavaScript's safe range come back as strings.
- Web: with Vite exclude `@sqlite.org/sqlite-wasm` from `optimizeDeps`; an Angular app starts the worker itself and
  copies `sqlite3.wasm` (see the README). The default storage lets only one browser tab use the databases.
- The iOS database folder is backed up by iCloud: exclude it when the data can be downloaded again.
- `directory` (opening a file outside the plugin's folder) needs an absolute path and is not available on the web.

## Boundaries

- Android and iOS builds are checked in CI on native runners; the web build is checked by `verify:web`.
- Nothing is synced or sent anywhere: the database stays on the device.
