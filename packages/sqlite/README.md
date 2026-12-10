# @wawjs/capacitor-sqlite

SQLite for Capacitor on Android, iOS, the web and Electron.

## Install

To use npm

```bash
npm install @wawjs/capacitor-sqlite
````

To use yarn

```bash
yarn add @wawjs/capacitor-sqlite
```

Sync native files

```bash
npx cap sync
```

## API

<docgen-index>

* [`open(...)`](#open)
* [`deleteDatabase(...)`](#deletedatabase)
* [`getSqliteVersion()`](#getsqliteversion)
* [Interfaces](#interfaces)
* [Type Aliases](#type-aliases)

</docgen-index>

<docgen-api>
<!--Update the source file JSDoc comments and rerun docgen to update the docs below-->

Open and manage SQLite databases.

### open(...)

```typescript
open(options: OpenOptions) => Promise<SqliteDatabase>
```

Open a database, create it when it does not exist and run the migrations it needs.

Migrations run in one transaction: when one fails, the database stays at its previous version and the call
rejects.

| Param         | Type                                                |
| ------------- | --------------------------------------------------- |
| **`options`** | <code><a href="#openoptions">OpenOptions</a></code> |

**Returns:** <code>Promise&lt;<a href="#sqlitedatabase">SqliteDatabase</a>&gt;</code>

**Since:** 9.0.0

--------------------


### deleteDatabase(...)

```typescript
deleteDatabase(options: DatabaseLocation) => Promise<void>
```

Delete a database file. Close the database first.

Resolves when the file does not exist.

| Param         | Type                                                          |
| ------------- | ------------------------------------------------------------- |
| **`options`** | <code><a href="#databaselocation">DatabaseLocation</a></code> |

**Since:** 9.0.0

--------------------


### getSqliteVersion()

```typescript
getSqliteVersion() => Promise<string>
```

The version of the SQLite library the platform uses, for example `3.53.0`.

**Returns:** <code>Promise&lt;string&gt;</code>

**Since:** 9.0.0

--------------------


### Interfaces


#### SqliteDatabase

An open database. Calls on one database run one after another, in the order they were made.

| Prop       | Type                | Description                            | Since |
| ---------- | ------------------- | -------------------------------------- | ----- |
| **`name`** | <code>string</code> | The name the database was opened with. | 9.0.0 |

| Method                  | Signature                                                                                                                            | Description                                                                                                                                                                                                                                                                                                                                                                          |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **execute**             | (sql: string) =&gt; Promise&lt;void&gt;                                                                                              | Run one or more statements without parameters, for example a schema.                                                                                                                                                                                                                                                                                                                 |
| **run**                 | (sql: string, params?: SqlValue[] \| undefined) =&gt; Promise&lt;<a href="#runresult">RunResult</a>&gt;                              | Run one statement that changes data (`INSERT`, `UPDATE`, `DELETE`, ...).                                                                                                                                                                                                                                                                                                             |
| **query**               | &lt;T = <a href="#row">Row</a>&gt;(sql: string, params?: SqlValue[] \| undefined) =&gt; Promise&lt;T[]&gt;                           | Run one statement that returns rows (`SELECT`, or `PRAGMA` and `RETURNING` statements). Each row is an object keyed by column name.                                                                                                                                                                                                                                                  |
| **batch**               | (statements: Statement[]) =&gt; Promise&lt;RunResult[]&gt;                                                                           | Run several statements in one transaction and one call to the platform. Faster than calling `run(...)` for each statement. When one fails, none of the changes are kept.                                                                                                                                                                                                             |
| **transaction**         | &lt;T&gt;(callback: (transaction: <a href="#sqlitetransaction">SqliteTransaction</a>) =&gt; Promise&lt;T&gt;) =&gt; Promise&lt;T&gt; | Run `callback` in a transaction. The transaction commits when the callback resolves and rolls back when it throws. Other calls on the database wait until the transaction ends. Use the `transaction` object passed to the callback for the statements of the transaction: calling the database itself from inside the callback waits for the transaction to end and never resolves. |
| **changeEncryptionKey** | (encryptionKey: string) =&gt; Promise&lt;void&gt;                                                                                    | Change the encryption key of a database opened with `encryptionKey`. Only available on Android and iOS, with SQLCipher enabled.                                                                                                                                                                                                                                                      |
| **getVersion**          | () =&gt; Promise&lt;number&gt;                                                                                                       | The schema version of the database (`PRAGMA user_version`).                                                                                                                                                                                                                                                                                                                          |
| **close**               | () =&gt; Promise&lt;void&gt;                                                                                                         | Close the database. Calls made after `close()` reject with `NOT_OPEN`.                                                                                                                                                                                                                                                                                                               |


#### RunResult

| Prop                  | Type                | Description                                                     | Since |
| --------------------- | ------------------- | --------------------------------------------------------------- | ----- |
| **`changes`**         | <code>number</code> | The number of rows the statement inserted, updated or deleted.  | 9.0.0 |
| **`lastInsertRowId`** | <code>number</code> | The row ID of the last inserted row of the database connection. | 9.0.0 |


#### Uint8Array

A typed array of 8-bit unsigned integer values. The contents are initialized to 0. If the
requested number of bytes could not be allocated an exception is raised.

| Prop                    | Type                                                        | Description                                                                  |
| ----------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------- |
| **`BYTES_PER_ELEMENT`** | <code>number</code>                                         | The size in bytes of each element in the array.                              |
| **`buffer`**            | <code><a href="#arraybufferlike">ArrayBufferLike</a></code> | The <a href="#arraybuffer">ArrayBuffer</a> instance referenced by the array. |
| **`byteLength`**        | <code>number</code>                                         | The length in bytes of the array.                                            |
| **`byteOffset`**        | <code>number</code>                                         | The offset in bytes of the array.                                            |
| **`length`**            | <code>number</code>                                         | The length of the array.                                                     |

| Method             | Signature                                                                                                                                                                      | Description                                                                                                                                                                                                                                 |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **copyWithin**     | (target: number, start: number, end?: number \| undefined) =&gt; this                                                                                                          | Returns the this object after copying a section of the array identified by start and end to the same array starting at position target                                                                                                      |
| **every**          | (predicate: (value: number, index: number, array: <a href="#uint8array">Uint8Array</a>) =&gt; unknown, thisArg?: any) =&gt; boolean                                            | Determines whether all the members of an array satisfy the specified test.                                                                                                                                                                  |
| **fill**           | (value: number, start?: number \| undefined, end?: number \| undefined) =&gt; this                                                                                             | Returns the this object after filling the section identified by start and end with value                                                                                                                                                    |
| **filter**         | (predicate: (value: number, index: number, array: <a href="#uint8array">Uint8Array</a>) =&gt; any, thisArg?: any) =&gt; <a href="#uint8array">Uint8Array</a>                   | Returns the elements of an array that meet the condition specified in a callback function.                                                                                                                                                  |
| **find**           | (predicate: (value: number, index: number, obj: <a href="#uint8array">Uint8Array</a>) =&gt; boolean, thisArg?: any) =&gt; number \| undefined                                  | Returns the value of the first element in the array where predicate is true, and undefined otherwise.                                                                                                                                       |
| **findIndex**      | (predicate: (value: number, index: number, obj: <a href="#uint8array">Uint8Array</a>) =&gt; boolean, thisArg?: any) =&gt; number                                               | Returns the index of the first element in the array where predicate is true, and -1 otherwise.                                                                                                                                              |
| **forEach**        | (callbackfn: (value: number, index: number, array: <a href="#uint8array">Uint8Array</a>) =&gt; void, thisArg?: any) =&gt; void                                                 | Performs the specified action for each element in an array.                                                                                                                                                                                 |
| **indexOf**        | (searchElement: number, fromIndex?: number \| undefined) =&gt; number                                                                                                          | Returns the index of the first occurrence of a value in an array.                                                                                                                                                                           |
| **join**           | (separator?: string \| undefined) =&gt; string                                                                                                                                 | Adds all the elements of an array separated by the specified separator string.                                                                                                                                                              |
| **lastIndexOf**    | (searchElement: number, fromIndex?: number \| undefined) =&gt; number                                                                                                          | Returns the index of the last occurrence of a value in an array.                                                                                                                                                                            |
| **map**            | (callbackfn: (value: number, index: number, array: <a href="#uint8array">Uint8Array</a>) =&gt; number, thisArg?: any) =&gt; <a href="#uint8array">Uint8Array</a>               | Calls a defined callback function on each element of an array, and returns an array that contains the results.                                                                                                                              |
| **reduce**         | (callbackfn: (previousValue: number, currentValue: number, currentIndex: number, array: <a href="#uint8array">Uint8Array</a>) =&gt; number) =&gt; number                       | Calls the specified callback function for all the elements in an array. The return value of the callback function is the accumulated result, and is provided as an argument in the next call to the callback function.                      |
| **reduce**         | (callbackfn: (previousValue: number, currentValue: number, currentIndex: number, array: <a href="#uint8array">Uint8Array</a>) =&gt; number, initialValue: number) =&gt; number |                                                                                                                                                                                                                                             |
| **reduce**         | &lt;U&gt;(callbackfn: (previousValue: U, currentValue: number, currentIndex: number, array: <a href="#uint8array">Uint8Array</a>) =&gt; U, initialValue: U) =&gt; U            | Calls the specified callback function for all the elements in an array. The return value of the callback function is the accumulated result, and is provided as an argument in the next call to the callback function.                      |
| **reduceRight**    | (callbackfn: (previousValue: number, currentValue: number, currentIndex: number, array: <a href="#uint8array">Uint8Array</a>) =&gt; number) =&gt; number                       | Calls the specified callback function for all the elements in an array, in descending order. The return value of the callback function is the accumulated result, and is provided as an argument in the next call to the callback function. |
| **reduceRight**    | (callbackfn: (previousValue: number, currentValue: number, currentIndex: number, array: <a href="#uint8array">Uint8Array</a>) =&gt; number, initialValue: number) =&gt; number |                                                                                                                                                                                                                                             |
| **reduceRight**    | &lt;U&gt;(callbackfn: (previousValue: U, currentValue: number, currentIndex: number, array: <a href="#uint8array">Uint8Array</a>) =&gt; U, initialValue: U) =&gt; U            | Calls the specified callback function for all the elements in an array, in descending order. The return value of the callback function is the accumulated result, and is provided as an argument in the next call to the callback function. |
| **reverse**        | () =&gt; <a href="#uint8array">Uint8Array</a>                                                                                                                                  | Reverses the elements in an Array.                                                                                                                                                                                                          |
| **set**            | (array: <a href="#arraylike">ArrayLike</a>&lt;number&gt;, offset?: number \| undefined) =&gt; void                                                                             | Sets a value or an array of values.                                                                                                                                                                                                         |
| **slice**          | (start?: number \| undefined, end?: number \| undefined) =&gt; <a href="#uint8array">Uint8Array</a>                                                                            | Returns a section of an array.                                                                                                                                                                                                              |
| **some**           | (predicate: (value: number, index: number, array: <a href="#uint8array">Uint8Array</a>) =&gt; unknown, thisArg?: any) =&gt; boolean                                            | Determines whether the specified callback function returns true for any element of an array.                                                                                                                                                |
| **sort**           | (compareFn?: ((a: number, b: number) =&gt; number) \| undefined) =&gt; this                                                                                                    | Sorts an array.                                                                                                                                                                                                                             |
| **subarray**       | (begin?: number \| undefined, end?: number \| undefined) =&gt; <a href="#uint8array">Uint8Array</a>                                                                            | Gets a new <a href="#uint8array">Uint8Array</a> view of the <a href="#arraybuffer">ArrayBuffer</a> store for this array, referencing the elements at begin, inclusive, up to end, exclusive.                                                |
| **toLocaleString** | () =&gt; string                                                                                                                                                                | Converts a number to a string by using the current locale.                                                                                                                                                                                  |
| **toString**       | () =&gt; string                                                                                                                                                                | Returns a string representation of an array.                                                                                                                                                                                                |
| **valueOf**        | () =&gt; <a href="#uint8array">Uint8Array</a>                                                                                                                                  | Returns the primitive value of the specified object.                                                                                                                                                                                        |


#### ArrayLike

| Prop         | Type                |
| ------------ | ------------------- |
| **`length`** | <code>number</code> |


#### ArrayBufferTypes

Allowed <a href="#arraybuffer">ArrayBuffer</a> types for the buffer of an ArrayBufferView and related Typed Arrays.

| Prop              | Type                                                |
| ----------------- | --------------------------------------------------- |
| **`ArrayBuffer`** | <code><a href="#arraybuffer">ArrayBuffer</a></code> |


#### ArrayBuffer

Represents a raw buffer of binary data, which is used to store data for the
different typed arrays. ArrayBuffers cannot be read from or written to directly,
but can be passed to a typed array or DataView Object to interpret the raw
buffer as needed.

| Prop             | Type                | Description                                                                     |
| ---------------- | ------------------- | ------------------------------------------------------------------------------- |
| **`byteLength`** | <code>number</code> | Read-only. The length of the <a href="#arraybuffer">ArrayBuffer</a> (in bytes). |

| Method    | Signature                                                                               | Description                                                     |
| --------- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| **slice** | (begin: number, end?: number \| undefined) =&gt; <a href="#arraybuffer">ArrayBuffer</a> | Returns a section of an <a href="#arraybuffer">ArrayBuffer</a>. |


#### Statement

| Prop         | Type                    | Description                                            | Since |
| ------------ | ----------------------- | ------------------------------------------------------ | ----- |
| **`sql`**    | <code>string</code>     | The SQL of the statement, with `?` for each parameter. | 9.0.0 |
| **`params`** | <code>SqlValue[]</code> | The parameters of the statement.                       | 9.0.0 |


#### SqliteTransaction

The statements of a transaction. See <a href="#sqlitedatabase">`SqliteDatabase.transaction</a>(...)`.

| Method      | Signature                                                                                                  | Description                                                      |
| ----------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| **execute** | (sql: string) =&gt; Promise&lt;void&gt;                                                                    | See <a href="#sqlitedatabase">`SqliteDatabase.execute</a>(...)`. |
| **run**     | (sql: string, params?: SqlValue[] \| undefined) =&gt; Promise&lt;<a href="#runresult">RunResult</a>&gt;    | See <a href="#sqlitedatabase">`SqliteDatabase.run</a>(...)`.     |
| **query**   | &lt;T = <a href="#row">Row</a>&gt;(sql: string, params?: SqlValue[] \| undefined) =&gt; Promise&lt;T[]&gt; | See <a href="#sqlitedatabase">`SqliteDatabase.query</a>(...)`.   |


#### OpenOptions

| Prop                | Type                     | Description                                                                                                                                                                                                                                                                                                                                                         | Default                                                                                        | Since |
| ------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ----- |
| **`version`**       | <code>number</code>      | The schema version the app needs. Migrations with a higher version than the database's version, up to this one, run when the database opens.                                                                                                                                                                                                                        | <code>The highest version in `migrations`, or no version management without migrations.</code> | 9.0.0 |
| **`migrations`**    | <code>Migration[]</code> | The migrations of the database, one per schema version.                                                                                                                                                                                                                                                                                                             |                                                                                                | 9.0.0 |
| **`encryptionKey`** | <code>string</code>      | Encrypt the database with this key (SQLCipher). An existing database opens only with the key it was created with. Keep the key in secure storage: without it the data cannot be read. Only available on Android and iOS, after enabling SQLCipher in the app (see the README). Other platforms, and builds without SQLCipher, reject with `ENCRYPTION_UNAVAILABLE`. |                                                                                                | 9.0.0 |
| **`readOnly`**      | <code>boolean</code>     | Open the database for reading only. Statements that change data reject. Rejects when the database needs a migration.                                                                                                                                                                                                                                                | <code>false</code>                                                                             | 9.0.0 |
| **`foreignKeys`**   | <code>boolean</code>     | Enforce foreign keys (`PRAGMA foreign_keys = ON`).                                                                                                                                                                                                                                                                                                                  | <code>true</code>                                                                              | 9.0.0 |


#### Migration

| Prop             | Type                  | Description                                                                    | Since |
| ---------------- | --------------------- | ------------------------------------------------------------------------------ | ----- |
| **`version`**    | <code>number</code>   | The schema version this migration brings the database to. Versions start at 1. | 9.0.0 |
| **`statements`** | <code>string[]</code> | The statements of the migration, run in order.                                 | 9.0.0 |


#### DatabaseLocation

Where a database is stored.

| Prop            | Type                | Description                                                                                                                                                                                                                                                                                                                                                                                                     | Since |
| --------------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| **`name`**      | <code>string</code> | The file name of the database, for example `app.db`. Use `:memory:` for a database that only lives in memory until it is closed. The file is stored in the platform's database folder: - Android: the app's `databases` folder. - iOS: `Library/Application Support/databases`. - Electron: the `databases` folder in the app's `userData` folder. - Web: the origin private file system (OPFS) of the browser. | 9.0.0 |
| **`directory`** | <code>string</code> | An absolute path to the database file, to open a database outside the platform's database folder, for example one created by another library. Overrides the folder, not the `name`. Only available on Android, iOS and Electron.                                                                                                                                                                                | 9.0.0 |


### Type Aliases


#### SqlValue

A value to bind to a `?` parameter. `true` and `false` are stored as `1` and `0`, <a href="#uint8array">`Uint8Array`</a> as a BLOB.

<code>string | number | boolean | null | <a href="#uint8array">Uint8Array</a></code>


#### ArrayBufferLike

<code>ArrayBufferTypes[keyof ArrayBufferTypes]</code>


#### Row

A row, keyed by column name.

<code><a href="#record">Record</a>&lt;string, <a href="#columnvalue">ColumnValue</a>&gt;</code>


#### Record

Construct a type with a set of properties K of type T

<code>{ [P in K]: T; }</code>


#### ColumnValue

A value read from a column: `null`, a number (`INTEGER` and `REAL`), a string (`TEXT`) or a `Uint8Array`
(`BLOB`). Integers outside JavaScript's safe range (±2^53) are returned as strings, so they keep their exact
value.

<code>string | number | null | <a href="#uint8array">Uint8Array</a></code>


#### Statement

<code>{ sql: string; params?: BridgeValue[] }</code>


#### BridgeValue

A value as it crosses to and from the platform: BLOBs travel as base64 in `{ $blob }`, because the Android and
iOS bridges only carry JSON. The web implementation also accepts and returns <a href="#uint8array">`Uint8Array`</a>.

<code>string | number | null | { $blob: string } | <a href="#uint8array">Uint8Array</a></code>

</docgen-api>
