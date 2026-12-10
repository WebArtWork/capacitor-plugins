import XCTest
@testable import SqlitePlugin

class SqliteTests: XCTestCase {
    private var folder: URL!
    private var engine: SqliteEngine!

    override func setUp() {
        super.setUp()
        folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        engine = SqliteEngine(defaultDirectory: folder)
    }

    override func tearDown() {
        engine.closeAll()
        try? FileManager.default.removeItem(at: folder)
        super.tearDown()
    }

    func testRunsStatementsAndConvertsValues() throws {
        let id = try engine.open(name: "app.db", directory: nil, encryptionKey: nil)
        try engine.execute(databaseId: id, sql: "CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT, data BLOB); CREATE INDEX t_name ON t (name);")
        let run = try engine.run(
            databaseId: id,
            sql: "INSERT INTO t (name, data) VALUES (?, ?)",
            params: ["Ann", ["$blob": "AAH+/w=="]])
        XCTAssertEqual(run["changes"] as? Int, 1)
        XCTAssertEqual(run["lastInsertRowId"] as? Int, 1)

        let result = try engine.query(databaseId: id, sql: "SELECT *, 9007199254740993 AS big, NULL AS empty FROM t", params: nil)
        XCTAssertEqual(result["columns"] as? [String], ["id", "name", "data", "big", "empty"])
        let row = (result["rows"] as? [[Any]])?.first
        XCTAssertEqual(row?[0] as? NSNumber, 1)
        XCTAssertEqual(row?[1] as? String, "Ann")
        XCTAssertEqual((row?[2] as? [String: Any])?["$blob"] as? String, "AAH+/w==")
        XCTAssertEqual(row?[3] as? String, "9007199254740993")
        XCTAssertTrue(row?[4] is NSNull)
    }

    func testRollsBackAFailedBatch() throws {
        let id = try engine.open(name: ":memory:", directory: nil, encryptionKey: nil)
        try engine.execute(databaseId: id, sql: "CREATE TABLE t (name TEXT NOT NULL)")
        XCTAssertThrowsError(try engine.batch(databaseId: id, statements: [
            ["sql": "INSERT INTO t VALUES (?)", "params": ["a"]],
            ["sql": "INSERT INTO t VALUES (?)", "params": [NSNull()]]
        ]))
        let rows = try engine.query(databaseId: id, sql: "SELECT count(*) FROM t", params: nil)["rows"] as? [[Any]]
        XCTAssertEqual(rows?.first?.first as? NSNumber, 0)
    }

    func testEncryptsAndRekeys() throws {
        let id = try engine.open(name: "secret.db", directory: nil, encryptionKey: "first key")
        try engine.execute(databaseId: id, sql: "CREATE TABLE t (a); INSERT INTO t VALUES (42);")
        try engine.rekey(databaseId: id, encryptionKey: "second key")
        try engine.close(databaseId: id)

        XCTAssertThrowsError(try engine.open(name: "secret.db", directory: nil, encryptionKey: "first key"))
        let plain = try engine.open(name: "secret.db", directory: nil, encryptionKey: nil)
        XCTAssertThrowsError(try engine.query(databaseId: plain, sql: "SELECT * FROM t", params: nil))

        let again = try engine.open(name: "secret.db", directory: nil, encryptionKey: "second key")
        let rows = try engine.query(databaseId: again, sql: "SELECT a FROM t", params: nil)["rows"] as? [[Any]]
        XCTAssertEqual(rows?.first?.first as? NSNumber, 42)
    }

    func testErrorCodes() throws {
        let id = try engine.open(name: ":memory:", directory: nil, encryptionKey: nil)
        try engine.close(databaseId: id)
        XCTAssertThrowsError(try engine.query(databaseId: id, sql: "SELECT 1", params: nil)) { error in
            XCTAssertEqual((error as? SqliteError)?.code, SqliteError.notOpen)
        }
        XCTAssertThrowsError(try engine.open(name: "../x.db", directory: nil, encryptionKey: nil)) { error in
            XCTAssertEqual((error as? SqliteError)?.code, SqliteError.invalidArgument)
        }
        XCTAssertTrue(engine.getSqliteVersion().hasPrefix("3."))
    }
}
