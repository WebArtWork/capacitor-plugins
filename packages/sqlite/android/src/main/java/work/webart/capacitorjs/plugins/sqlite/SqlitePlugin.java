package work.webart.capacitorjs.plugins.sqlite;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(name = "WawjsSqlite")
public class SqlitePlugin extends Plugin {

    private interface Task {
        JSObject run() throws Exception;
    }

    // One thread for every database call, so long queries do not hold Capacitor's shared plugin thread.
    private final ExecutorService executor = Executors.newSingleThreadExecutor(runnable -> new Thread(runnable, "wawjs-sqlite"));
    private SqliteEngine engine;

    @Override
    public void load() {
        engine = new SqliteEngine(getContext().getDatabasePath("placeholder").getParentFile());
    }

    @Override
    protected void handleOnDestroy() {
        executor.execute(() -> engine.closeAll());
        executor.shutdown();
    }

    @PluginMethod
    public void open(PluginCall call) {
        submit(call, () -> {
            String databaseId = engine.open(call.getString("name"), call.getString("directory"), call.getString("encryptionKey"));
            return new JSObject().put("databaseId", databaseId);
        });
    }

    @PluginMethod
    public void close(PluginCall call) {
        submit(call, () -> {
            engine.close(requireId(call));
            return null;
        });
    }

    @PluginMethod
    public void execute(PluginCall call) {
        submit(call, () -> {
            engine.execute(requireId(call), requireSql(call.getString("sql")));
            return null;
        });
    }

    @PluginMethod
    public void run(PluginCall call) {
        submit(call, () -> JSObject.fromJSONObject(engine.run(requireId(call), requireSql(call.getString("sql")), params(call))));
    }

    @PluginMethod
    public void query(PluginCall call) {
        submit(call, () -> JSObject.fromJSONObject(engine.query(requireId(call), requireSql(call.getString("sql")), params(call))));
    }

    @PluginMethod
    public void batch(PluginCall call) {
        submit(call, () -> {
            JSArray statements = call.getArray("statements");
            if (statements == null) {
                throw new SqliteException("statements is required.", SqliteException.INVALID_ARGUMENT);
            }
            JSONArray results = engine.batch(requireId(call), statements);
            return new JSObject().put("results", results);
        });
    }

    @PluginMethod
    public void rekey(PluginCall call) {
        submit(call, () -> {
            String key = call.getString("encryptionKey");
            if (key == null || key.isEmpty()) {
                throw new SqliteException("encryptionKey must be a non-empty string.", SqliteException.INVALID_ARGUMENT);
            }
            engine.rekey(requireId(call), key);
            return null;
        });
    }

    @PluginMethod
    public void deleteDatabase(PluginCall call) {
        submit(call, () -> {
            engine.deleteDatabase(call.getString("name"), call.getString("directory"));
            return null;
        });
    }

    @PluginMethod
    public void getSqliteVersion(PluginCall call) {
        submit(call, () -> new JSObject().put("version", engine.getSqliteVersion()));
    }

    private void submit(PluginCall call, Task task) {
        executor.execute(() -> {
            try {
                JSObject result = task.run();
                if (result == null) {
                    call.resolve();
                } else {
                    call.resolve(result);
                }
            } catch (SqliteException e) {
                call.reject(e.getMessage(), e.getCode());
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : e.toString(), SqliteException.SQLITE_ERROR, e);
            }
        });
    }

    private static String requireId(PluginCall call) throws SqliteException {
        String databaseId = call.getString("databaseId");
        if (databaseId == null) {
            throw new SqliteException("databaseId is required.", SqliteException.INVALID_ARGUMENT);
        }
        return databaseId;
    }

    private static String requireSql(String sql) throws SqliteException {
        if (sql == null || sql.trim().isEmpty()) {
            throw new SqliteException("sql must be a non-empty string.", SqliteException.INVALID_ARGUMENT);
        }
        return sql;
    }

    private static JSONArray params(PluginCall call) {
        JSONObject data = call.getData();
        return data.optJSONArray("params");
    }
}
