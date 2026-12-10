package work.webart.capacitorjs.plugins.sqlite;

import androidx.sqlite.SQLiteConnection;
import java.nio.charset.StandardCharsets;
import net.zetetic.database.sqlcipher.driver.SQLCipherConnection;
import net.zetetic.database.sqlcipher.driver.SQLCipherDriver;

/**
 * SQLCipher access. The plugin only compiles against SQLCipher; the app adds it when it needs encryption. This class
 * is loaded only after {@link #isAvailable()} returned true, so apps without SQLCipher never load its classes.
 */
final class Cipher {

    private static final String DRIVER_CLASS = "net.zetetic.database.sqlcipher.driver.SQLCipherDriver";
    private static boolean libraryLoaded = false;

    private Cipher() {}

    static boolean isAvailable() {
        try {
            Class.forName(DRIVER_CLASS, false, Cipher.class.getClassLoader());
            return true;
        } catch (ClassNotFoundException e) {
            return false;
        }
    }

    static synchronized SQLiteConnection open(String file, String key) {
        if (!libraryLoaded) {
            System.loadLibrary("sqlcipher");
            libraryLoaded = true;
        }
        SQLCipherDriver driver = new SQLCipherDriver(key.getBytes(StandardCharsets.UTF_8), null, null);
        return driver.open(file);
    }

    static void rekey(SQLiteConnection connection, String key) {
        ((SQLCipherConnection) connection).changePassword(key.getBytes(StandardCharsets.UTF_8));
    }
}
