import Foundation
import Capacitor

@objc(SqlitePlugin)
public class SqlitePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SqlitePlugin"
    public let jsName = "WawjsSqlite"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "close", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "execute", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "run", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "query", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "batch", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "rekey", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "deleteDatabase", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getSqliteVersion", returnType: CAPPluginReturnPromise)
    ]

    // Every database call runs on this queue, one at a time.
    private let queue = DispatchQueue(label: "work.webart.capacitorjs.plugins.sqlite")
    private lazy var engine: SqliteEngine = {
        let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return SqliteEngine(defaultDirectory: support.appendingPathComponent("databases", isDirectory: true))
    }()

    @objc func open(_ call: CAPPluginCall) {
        perform(call) { engine in
            let databaseId = try engine.open(
                name: call.getString("name"),
                directory: call.getString("directory"),
                encryptionKey: call.getString("encryptionKey"))
            return ["databaseId": databaseId]
        }
    }

    @objc func close(_ call: CAPPluginCall) {
        perform(call) { engine in
            try engine.close(databaseId: call.getString("databaseId"))
            return nil
        }
    }

    @objc func execute(_ call: CAPPluginCall) {
        perform(call) { engine in
            try engine.execute(databaseId: call.getString("databaseId"), sql: try SqlitePlugin.requireSql(call))
            return nil
        }
    }

    @objc func run(_ call: CAPPluginCall) {
        perform(call) { engine in
            return try engine.run(
                databaseId: call.getString("databaseId"),
                sql: try SqlitePlugin.requireSql(call),
                params: call.getArray("params")?.map { $0 as Any })
        }
    }

    @objc func query(_ call: CAPPluginCall) {
        perform(call) { engine in
            return try engine.query(
                databaseId: call.getString("databaseId"),
                sql: try SqlitePlugin.requireSql(call),
                params: call.getArray("params")?.map { $0 as Any })
        }
    }

    @objc func batch(_ call: CAPPluginCall) {
        perform(call) { engine in
            guard let statements = call.getArray("statements") as? [[String: Any]] else {
                throw SqliteError(message: "statements is required.", code: SqliteError.invalidArgument)
            }
            let results = try engine.batch(databaseId: call.getString("databaseId"), statements: statements)
            return ["results": results]
        }
    }

    @objc func rekey(_ call: CAPPluginCall) {
        perform(call) { engine in
            guard let key = call.getString("encryptionKey"), !key.isEmpty else {
                throw SqliteError(message: "encryptionKey must be a non-empty string.", code: SqliteError.invalidArgument)
            }
            try engine.rekey(databaseId: call.getString("databaseId"), encryptionKey: key)
            return nil
        }
    }

    @objc func deleteDatabase(_ call: CAPPluginCall) {
        perform(call) { engine in
            try engine.deleteDatabase(name: call.getString("name"), directory: call.getString("directory"))
            return nil
        }
    }

    @objc func getSqliteVersion(_ call: CAPPluginCall) {
        perform(call) { engine in
            return ["version": engine.getSqliteVersion()]
        }
    }

    private func perform(_ call: CAPPluginCall, _ task: @escaping (SqliteEngine) throws -> [String: Any]?) {
        queue.async {
            do {
                if let result = try task(self.engine) {
                    call.resolve(result)
                } else {
                    call.resolve()
                }
            } catch let error as SqliteError {
                call.reject(error.message, error.code)
            } catch {
                call.reject(error.localizedDescription, SqliteError.sqliteError, error)
            }
        }
    }

    private static func requireSql(_ call: CAPPluginCall) throws -> String {
        guard let sql = call.getString("sql"), !sql.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            throw SqliteError(message: "sql must be a non-empty string.", code: SqliteError.invalidArgument)
        }
        return sql
    }
}
