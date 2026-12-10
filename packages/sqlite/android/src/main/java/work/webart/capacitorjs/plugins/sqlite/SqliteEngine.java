package work.webart.capacitorjs.plugins.sqlite;

import androidx.annotation.Nullable;
import androidx.sqlite.SQLite;
import androidx.sqlite.SQLiteConnection;
import androidx.sqlite.SQLiteStatement;
import androidx.sqlite.driver.bundled.BundledSQLite;
import androidx.sqlite.driver.bundled.BundledSQLiteDriver;
import java.io.File;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * SQLite on androidx.sqlite's bundled driver (or SQLCipher for encrypted databases), implementing the plugin's
 * bridge contract (see src/bridge.ts). Calls are synchronized; the plugin runs them on its own thread.
 */
class SqliteEngine {

    private static final long MAX_SAFE_INTEGER = 9007199254740991L;

    private final BundledSQLiteDriver driver = new BundledSQLiteDriver();
    private final Map<String, Database> databases = new HashMap<>();
    private final File defaultDirectory;
    private int nextId = 1;

    private static final class Database {

        final SQLiteConnection connection;
        final boolean encrypted;

        Database(SQLiteConnection connection, boolean encrypted) {
            this.connection = connection;
            this.encrypted = encrypted;
        }
    }

    /** @param defaultDirectory the app's databases folder. */
    SqliteEngine(File defaultDirectory) {
        this.defaultDirectory = defaultDirectory;
    }

    synchronized String open(String name, @Nullable String directory, @Nullable String encryptionKey) throws SqliteException {
        String file = resolve(name, directory);
        if (!file.equals(":memory:")) {
            File parent = new File(file).getParentFile();
            if (parent != null && !parent.exists() && !parent.mkdirs()) {
                throw new SqliteException("Could not create the folder " + parent + ".", SqliteException.INVALID_ARGUMENT);
            }
        }
        Database database;
        if (encryptionKey != null) {
            if (!Cipher.isAvailable()) {
                throw new SqliteException(
                    "Encryption needs SQLCipher. Add net.zetetic:sqlcipher-android to the app (see the README).",
                    SqliteException.ENCRYPTION_UNAVAILABLE
                );
            }
            SQLiteConnection connection;
            try {
                connection = Cipher.open(file, encryptionKey);
            } catch (RuntimeException e) {
                throw sqliteError(e);
            }
            try {
                // SQLCipher only reads the file on the first statement: check the key now.
                try (SQLiteStatement statement = connection.prepare("SELECT count(*) FROM sqlite_master")) {
                    statement.step();
                }
            } catch (RuntimeException e) {
                connection.close();
                throw new SqliteException(
                    "The encryption key is wrong, or the file is not an encrypted database: " + e.getMessage(),
                    SqliteException.SQLITE_ERROR
                );
            }
            database = new Database(connection, true);
        } else {
            try {
                int flags = BundledSQLite.SQLITE_OPEN_READWRITE | BundledSQLite.SQLITE_OPEN_CREATE;
                database = new Database(driver.open(file, flags), false);
            } catch (RuntimeException e) {
                throw sqliteError(e);
            }
        }
        String databaseId = String.valueOf(nextId++);
        databases.put(databaseId, database);
        return databaseId;
    }

    synchronized void close(String databaseId) throws SqliteException {
        Database database = get(databaseId);
        databases.remove(databaseId);
        try {
            database.connection.close();
        } catch (RuntimeException e) {
            throw sqliteError(e);
        }
    }

    synchronized void closeAll() {
        for (Database database : databases.values()) {
            try {
                database.connection.close();
            } catch (RuntimeException ignored) {
                // Already closed.
            }
        }
        databases.clear();
    }

    synchronized void execute(String databaseId, String sql) throws SqliteException {
        SQLiteConnection connection = get(databaseId).connection;
        for (String statement : SqlSplitter.split(sql)) {
            try (SQLiteStatement prepared = connection.prepare(statement)) {
                while (prepared.step()) {
                    // Statements such as PRAGMA journal_mode return a row; it is not needed.
                }
            } catch (RuntimeException e) {
                throw sqliteError(e);
            }
        }
    }

    synchronized JSONObject run(String databaseId, String sql, @Nullable JSONArray params) throws SqliteException {
        return runStatement(get(databaseId).connection, sql, params);
    }

    synchronized JSONObject query(String databaseId, String sql, @Nullable JSONArray params) throws SqliteException {
        SQLiteConnection connection = get(databaseId).connection;
        try (SQLiteStatement statement = connection.prepare(sql)) {
            bind(statement, params);
            JSONArray columns = new JSONArray();
            int count = statement.getColumnCount();
            for (int i = 0; i < count; i++) {
                columns.put(statement.getColumnName(i));
            }
            JSONArray rows = new JSONArray();
            while (statement.step()) {
                JSONArray row = new JSONArray();
                for (int i = 0; i < count; i++) {
                    row.put(readColumn(statement, i));
                }
                rows.put(row);
            }
            JSONObject result = new JSONObject();
            result.put("columns", columns);
            result.put("rows", rows);
            return result;
        } catch (RuntimeException e) {
            throw sqliteError(e);
        } catch (JSONException e) {
            throw new SqliteException(e.getMessage(), SqliteException.SQLITE_ERROR);
        }
    }

    synchronized JSONArray batch(String databaseId, JSONArray statements) throws SqliteException {
        SQLiteConnection connection = get(databaseId).connection;
        exec(connection, "BEGIN IMMEDIATE");
        try {
            JSONArray results = new JSONArray();
            for (int i = 0; i < statements.length(); i++) {
                JSONObject statement = statements.optJSONObject(i);
                if (statement == null || statement.optString("sql", "").isEmpty()) {
                    throw new SqliteException("Statement " + (i + 1) + " has no sql.", SqliteException.INVALID_ARGUMENT);
                }
                results.put(runStatement(connection, statement.optString("sql"), statement.optJSONArray("params")));
            }
            exec(connection, "COMMIT");
            return results;
        } catch (SqliteException e) {
            try {
                exec(connection, "ROLLBACK");
            } catch (SqliteException ignored) {
                // The transaction is already rolled back.
            }
            throw e;
        }
    }

    synchronized void rekey(String databaseId, String encryptionKey) throws SqliteException {
        Database database = get(databaseId);
        if (!database.encrypted) {
            throw new SqliteException("The database was not opened with an encryption key.", SqliteException.INVALID_ARGUMENT);
        }
        try {
            Cipher.rekey(database.connection, encryptionKey);
        } catch (RuntimeException e) {
            throw sqliteError(e);
        }
    }

    synchronized void deleteDatabase(String name, @Nullable String directory) throws SqliteException {
        String file = resolve(name, directory);
        if (file.equals(":memory:")) {
            return;
        }
        for (String suffix : new String[] { "", "-journal", "-wal", "-shm" }) {
            File target = new File(file + suffix);
            if (target.exists() && !target.delete()) {
                throw new SqliteException("Could not delete " + target + ". Close the database first.", SqliteException.SQLITE_ERROR);
            }
        }
    }

    synchronized String getSqliteVersion() throws SqliteException {
        try (SQLiteConnection connection = driver.open(":memory:")) {
            try (SQLiteStatement statement = connection.prepare("SELECT sqlite_version()")) {
                statement.step();
                return statement.getText(0);
            }
        } catch (RuntimeException e) {
            throw sqliteError(e);
        } catch (Exception e) {
            throw new SqliteException(e.getMessage(), SqliteException.SQLITE_ERROR);
        }
    }

    String resolve(String name, @Nullable String directory) throws SqliteException {
        if (name == null || name.isEmpty()) {
            throw new SqliteException("name is required.", SqliteException.INVALID_ARGUMENT);
        }
        if (name.equals(":memory:")) {
            return name;
        }
        if (name.contains("/") || name.contains("\\")) {
            throw new SqliteException("name must be a file name. Use directory for the folder.", SqliteException.INVALID_ARGUMENT);
        }
        if (directory != null) {
            if (!new File(directory).isAbsolute()) {
                throw new SqliteException("directory must be an absolute path.", SqliteException.INVALID_ARGUMENT);
            }
            return new File(directory, name).getAbsolutePath();
        }
        return new File(defaultDirectory, name).getAbsolutePath();
    }

    private Database get(String databaseId) throws SqliteException {
        Database database = databases.get(databaseId);
        if (database == null) {
            throw new SqliteException("The database is not open.", SqliteException.NOT_OPEN);
        }
        return database;
    }

    private static JSONObject runStatement(SQLiteConnection connection, String sql, @Nullable JSONArray params) throws SqliteException {
        try {
            try (SQLiteStatement statement = connection.prepare(sql)) {
                bind(statement, params);
                while (statement.step()) {
                    // A RETURNING clause or a PRAGMA can return rows; run() ignores them.
                }
            }
            JSONObject result = new JSONObject();
            result.put("changes", selectLong(connection, "SELECT changes()"));
            result.put("lastInsertRowId", selectLong(connection, "SELECT last_insert_rowid()"));
            return result;
        } catch (RuntimeException e) {
            throw sqliteError(e);
        } catch (JSONException e) {
            throw new SqliteException(e.getMessage(), SqliteException.SQLITE_ERROR);
        }
    }

    private static long selectLong(SQLiteConnection connection, String sql) {
        try (SQLiteStatement statement = connection.prepare(sql)) {
            statement.step();
            return statement.getLong(0);
        }
    }

    private static void exec(SQLiteConnection connection, String sql) throws SqliteException {
        try {
            SQLite.execSQL(connection, sql);
        } catch (RuntimeException e) {
            throw sqliteError(e);
        }
    }

    static void bind(SQLiteStatement statement, @Nullable JSONArray params) throws SqliteException {
        if (params == null) {
            return;
        }
        for (int i = 0; i < params.length(); i++) {
            Object value = params.opt(i);
            int index = i + 1;
            if (value == null || value == JSONObject.NULL) {
                statement.bindNull(index);
            } else if (value instanceof String) {
                statement.bindText(index, (String) value);
            } else if (value instanceof Boolean) {
                statement.bindLong(index, (Boolean) value ? 1 : 0);
            } else if (value instanceof Integer || value instanceof Long || value instanceof Short || value instanceof Byte) {
                statement.bindLong(index, ((Number) value).longValue());
            } else if (value instanceof Number) {
                double number = ((Number) value).doubleValue();
                if (number == Math.rint(number) && Math.abs(number) <= MAX_SAFE_INTEGER) {
                    statement.bindLong(index, (long) number);
                } else {
                    statement.bindDouble(index, number);
                }
            } else if (value instanceof JSONObject && ((JSONObject) value).has("$blob")) {
                try {
                    statement.bindBlob(index, Base64.getDecoder().decode(((JSONObject) value).optString("$blob")));
                } catch (IllegalArgumentException e) {
                    throw new SqliteException("Parameter " + index + " is not valid base64.", SqliteException.INVALID_ARGUMENT);
                }
            } else {
                throw new SqliteException("Parameter " + index + " has an unsupported type.", SqliteException.INVALID_ARGUMENT);
            }
        }
    }

    private static Object readColumn(SQLiteStatement statement, int index) throws JSONException {
        int type = statement.getColumnType(index);
        if (type == SQLite.SQLITE_DATA_NULL) {
            return JSONObject.NULL;
        }
        if (type == SQLite.SQLITE_DATA_INTEGER) {
            long value = statement.getLong(index);
            return Math.abs(value) <= MAX_SAFE_INTEGER ? (Object) value : String.valueOf(value);
        }
        if (type == SQLite.SQLITE_DATA_FLOAT) {
            return statement.getDouble(index);
        }
        if (type == SQLite.SQLITE_DATA_BLOB) {
            JSONObject blob = new JSONObject();
            blob.put("$blob", Base64.getEncoder().encodeToString(statement.getBlob(index)));
            return blob;
        }
        return statement.getText(index);
    }

    private static SqliteException sqliteError(RuntimeException e) {
        String message = e.getMessage() != null ? e.getMessage() : e.toString();
        return new SqliteException(message, SqliteException.SQLITE_ERROR);
    }
}
