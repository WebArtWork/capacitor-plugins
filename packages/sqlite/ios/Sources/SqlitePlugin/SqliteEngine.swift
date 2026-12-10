import Foundation
import SQLCipher

/// An error with the plugin's error code (see `ErrorCode` in definitions.ts).
public struct SqliteError: Error {
    public static let sqliteError = "SQLITE_ERROR"
    public static let notOpen = "NOT_OPEN"
    public static let invalidArgument = "INVALID_ARGUMENT"

    public let message: String
    public let code: String
}

/// A value read from or bound to a statement. BLOBs cross the bridge as `["$blob": base64]`.
public typealias BridgeValue = Any

/// SQLite through SQLCipher, implementing the plugin's bridge contract (see src/bridge.ts). SQLCipher works as plain
/// SQLite for databases opened without a key. Not thread safe: the plugin calls it from one serial queue.
public final class SqliteEngine {
    private static let maxSafeInteger: Int64 = 9_007_199_254_740_991
    // SQLITE_TRANSIENT: SQLite copies bound text and blobs.
    private static let transient = unsafeBitCast(-1, to: sqlite3_destructor_type.self)

    private final class Database {
        let handle: OpaquePointer
        let encrypted: Bool

        init(handle: OpaquePointer, encrypted: Bool) {
            self.handle = handle
            self.encrypted = encrypted
        }
    }

    private let defaultDirectory: URL
    private var databases: [String: Database] = [:]
    private var nextId = 1

    public init(defaultDirectory: URL) {
        self.defaultDirectory = defaultDirectory
    }

    deinit {
        closeAll()
    }

    public func open(name: String?, directory: String?, encryptionKey: String?) throws -> String {
        let path = try resolve(name: name, directory: directory)
        if path != ":memory:" {
            let folder = URL(fileURLWithPath: path).deletingLastPathComponent()
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        }
        var handle: OpaquePointer?
        let flags = SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE | SQLITE_OPEN_FULLMUTEX
        let result = sqlite3_open_v2(path, &handle, flags, nil)
        guard result == SQLITE_OK, let opened = handle else {
            let message = handle.map { String(cString: sqlite3_errmsg($0)) } ?? "Could not open the database."
            sqlite3_close_v2(handle)
            throw SqliteError(message: message, code: SqliteError.sqliteError)
        }
        if let key = encryptionKey {
            do {
                try exec(opened, "PRAGMA key = \(quote(key))")
                // SQLCipher only reads the file on the first statement: check the key now.
                try exec(opened, "SELECT count(*) FROM sqlite_master")
            } catch let error as SqliteError {
                sqlite3_close_v2(opened)
                throw SqliteError(
                    message: "The encryption key is wrong, or the file is not an encrypted database: \(error.message)",
                    code: SqliteError.sqliteError)
            }
        }
        let databaseId = String(nextId)
        nextId += 1
        databases[databaseId] = Database(handle: opened, encrypted: encryptionKey != nil)
        return databaseId
    }

    public func close(databaseId: String?) throws {
        let database = try get(databaseId)
        databases.removeValue(forKey: databaseId ?? "")
        let result = sqlite3_close_v2(database.handle)
        if result != SQLITE_OK {
            throw SqliteError(message: String(cString: sqlite3_errstr(result)), code: SqliteError.sqliteError)
        }
    }

    public func closeAll() {
        for database in databases.values {
            sqlite3_close_v2(database.handle)
        }
        databases.removeAll()
    }

    public func execute(databaseId: String?, sql: String) throws {
        try exec(try get(databaseId).handle, sql)
    }

    public func run(databaseId: String?, sql: String, params: [Any]?) throws -> [String: Any] {
        return try runStatement(try get(databaseId).handle, sql: sql, params: params)
    }

    public func query(databaseId: String?, sql: String, params: [Any]?) throws -> [String: Any] {
        let handle = try get(databaseId).handle
        let statement = try prepare(handle, sql)
        defer { sqlite3_finalize(statement) }
        try bind(statement, params)
        let count = Int(sqlite3_column_count(statement))
        var columns: [String] = []
        for index in 0..<count {
            columns.append(String(cString: sqlite3_column_name(statement, Int32(index))))
        }
        var rows: [[Any]] = []
        while true {
            let result = sqlite3_step(statement)
            if result == SQLITE_DONE {
                break
            }
            guard result == SQLITE_ROW else {
                throw error(handle)
            }
            var row: [Any] = []
            for index in 0..<count {
                row.append(readColumn(statement, Int32(index)))
            }
            rows.append(row)
        }
        return ["columns": columns, "rows": rows]
    }

    public func batch(databaseId: String?, statements: [[String: Any]]) throws -> [[String: Any]] {
        let handle = try get(databaseId).handle
        try exec(handle, "BEGIN IMMEDIATE")
        do {
            var results: [[String: Any]] = []
            for (index, statement) in statements.enumerated() {
                guard let sql = statement["sql"] as? String, !sql.isEmpty else {
                    throw SqliteError(message: "Statement \(index + 1) has no sql.", code: SqliteError.invalidArgument)
                }
                results.append(try runStatement(handle, sql: sql, params: statement["params"] as? [Any]))
            }
            try exec(handle, "COMMIT")
            return results
        } catch {
            try? exec(handle, "ROLLBACK")
            throw error
        }
    }

    public func rekey(databaseId: String?, encryptionKey: String) throws {
        let database = try get(databaseId)
        guard database.encrypted else {
            throw SqliteError(message: "The database was not opened with an encryption key.", code: SqliteError.invalidArgument)
        }
        try exec(database.handle, "PRAGMA rekey = \(quote(encryptionKey))")
    }

    public func deleteDatabase(name: String?, directory: String?) throws {
        let path = try resolve(name: name, directory: directory)
        if path == ":memory:" {
            return
        }
        for suffix in ["", "-journal", "-wal", "-shm"] where FileManager.default.fileExists(atPath: path + suffix) {
            try FileManager.default.removeItem(atPath: path + suffix)
        }
    }

    public func getSqliteVersion() -> String {
        return String(cString: sqlite3_libversion())
    }

    func resolve(name: String?, directory: String?) throws -> String {
        guard let name = name, !name.isEmpty else {
            throw SqliteError(message: "name is required.", code: SqliteError.invalidArgument)
        }
        if name == ":memory:" {
            return name
        }
        if name.contains("/") || name.contains("\\") {
            throw SqliteError(message: "name must be a file name. Use directory for the folder.", code: SqliteError.invalidArgument)
        }
        if let directory = directory {
            guard directory.hasPrefix("/") else {
                throw SqliteError(message: "directory must be an absolute path.", code: SqliteError.invalidArgument)
            }
            return URL(fileURLWithPath: directory).appendingPathComponent(name).path
        }
        return defaultDirectory.appendingPathComponent(name).path
    }

    private func get(_ databaseId: String?) throws -> Database {
        guard let databaseId = databaseId, let database = databases[databaseId] else {
            throw SqliteError(message: "The database is not open.", code: SqliteError.notOpen)
        }
        return database
    }

    private func runStatement(_ handle: OpaquePointer, sql: String, params: [Any]?) throws -> [String: Any] {
        let statement = try prepare(handle, sql)
        defer { sqlite3_finalize(statement) }
        try bind(statement, params)
        var result = sqlite3_step(statement)
        // A RETURNING clause or a PRAGMA can return rows; run() ignores them.
        while result == SQLITE_ROW {
            result = sqlite3_step(statement)
        }
        guard result == SQLITE_DONE else {
            throw error(handle)
        }
        return [
            "changes": Int(sqlite3_changes(handle)),
            "lastInsertRowId": Int(sqlite3_last_insert_rowid(handle))
        ]
    }

    private func prepare(_ handle: OpaquePointer, _ sql: String) throws -> OpaquePointer {
        var statement: OpaquePointer?
        guard sqlite3_prepare_v2(handle, sql, -1, &statement, nil) == SQLITE_OK, let prepared = statement else {
            throw error(handle)
        }
        return prepared
    }

    /// Runs one or more statements without parameters.
    private func exec(_ handle: OpaquePointer, _ sql: String) throws {
        var message: UnsafeMutablePointer<CChar>?
        let result = sqlite3_exec(handle, sql, nil, nil, &message)
        if result != SQLITE_OK {
            let text = message.map { String(cString: $0) } ?? String(cString: sqlite3_errstr(result))
            sqlite3_free(message)
            throw SqliteError(message: text, code: SqliteError.sqliteError)
        }
    }

    private func bind(_ statement: OpaquePointer, _ params: [Any]?) throws {
        guard let params = params else {
            return
        }
        for (offset, value) in params.enumerated() {
            let index = Int32(offset + 1)
            let result: Int32
            switch value {
            case is NSNull:
                result = sqlite3_bind_null(statement, index)
            case let text as String:
                result = sqlite3_bind_text(statement, index, text, -1, SqliteEngine.transient)
            case let number as NSNumber:
                result = bindNumber(statement, index, number)
            case let object as [String: Any]:
                guard let base64 = object["$blob"] as? String, let data = Data(base64Encoded: base64) else {
                    throw SqliteError(message: "Parameter \(index) has an unsupported type.", code: SqliteError.invalidArgument)
                }
                result = data.withUnsafeBytes { bytes in
                    sqlite3_bind_blob(statement, index, bytes.baseAddress, Int32(bytes.count), SqliteEngine.transient)
                }
            default:
                throw SqliteError(message: "Parameter \(index) has an unsupported type.", code: SqliteError.invalidArgument)
            }
            if result != SQLITE_OK {
                throw SqliteError(message: String(cString: sqlite3_errstr(result)), code: SqliteError.sqliteError)
            }
        }
    }

    private func bindNumber(_ statement: OpaquePointer, _ index: Int32, _ number: NSNumber) -> Int32 {
        if CFGetTypeID(number) == CFBooleanGetTypeID() {
            return sqlite3_bind_int64(statement, index, number.boolValue ? 1 : 0)
        }
        let double = number.doubleValue
        if double.rounded() == double && abs(double) <= Double(SqliteEngine.maxSafeInteger) {
            return sqlite3_bind_int64(statement, index, number.int64Value)
        }
        return sqlite3_bind_double(statement, index, double)
    }

    private func readColumn(_ statement: OpaquePointer, _ index: Int32) -> Any {
        switch sqlite3_column_type(statement, index) {
        case SQLITE_INTEGER:
            let value = sqlite3_column_int64(statement, index)
            return abs(value) <= SqliteEngine.maxSafeInteger ? NSNumber(value: value) : String(value)
        case SQLITE_FLOAT:
            return sqlite3_column_double(statement, index)
        case SQLITE_BLOB:
            let count = Int(sqlite3_column_bytes(statement, index))
            let data = count > 0 ? Data(bytes: sqlite3_column_blob(statement, index), count: count) : Data()
            return ["$blob": data.base64EncodedString()]
        case SQLITE_NULL:
            return NSNull()
        default:
            return String(cString: sqlite3_column_text(statement, index))
        }
    }

    private func error(_ handle: OpaquePointer) -> SqliteError {
        return SqliteError(message: String(cString: sqlite3_errmsg(handle)), code: SqliteError.sqliteError)
    }

    private func quote(_ value: String) -> String {
        return "'" + value.replacingOccurrences(of: "'", with: "''") + "'"
    }
}
