package work.webart.capacitorjs.plugins.sqlite;

/** An error with the plugin's error code (see {@code ErrorCode} in definitions.ts). */
class SqliteException extends Exception {

    static final String SQLITE_ERROR = "SQLITE_ERROR";
    static final String NOT_OPEN = "NOT_OPEN";
    static final String INVALID_ARGUMENT = "INVALID_ARGUMENT";
    static final String ENCRYPTION_UNAVAILABLE = "ENCRYPTION_UNAVAILABLE";

    private final String code;

    SqliteException(String message, String code) {
        super(message);
        this.code = code;
    }

    String getCode() {
        return code;
    }
}
