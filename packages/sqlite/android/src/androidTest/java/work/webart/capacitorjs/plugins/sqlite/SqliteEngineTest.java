package work.webart.capacitorjs.plugins.sqlite;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.File;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class SqliteEngineTest {

    private File folder;
    private SqliteEngine engine;

    @Before
    public void setUp() {
        folder = new File(InstrumentationRegistry.getInstrumentation().getTargetContext().getCacheDir(), "sqlite-test");
        deleteFolder(folder);
        engine = new SqliteEngine(folder);
    }

    @After
    public void tearDown() {
        engine.closeAll();
        deleteFolder(folder);
    }

    @Test
    public void runsStatementsAndConvertsValues() throws Exception {
        String id = engine.open("app.db", null, null);
        engine.execute(id, "CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT, data BLOB, real REAL); CREATE INDEX t_name ON t (name);");
        JSONObject blob = new JSONObject().put("$blob", "AAH+/w==");
        JSONObject run = engine.run(id, "INSERT INTO t (name, data, real) VALUES (?, ?, ?)", new JSONArray().put("Ann").put(blob).put(1.5));
        assertEquals(1, run.getLong("changes"));
        assertEquals(1, run.getLong("lastInsertRowId"));

        JSONObject result = engine.query(
            id,
            "SELECT *, 9007199254740993 AS big, NULL AS empty FROM t WHERE name = ?",
            new JSONArray().put("Ann")
        );
        assertEquals("[\"id\",\"name\",\"data\",\"real\",\"big\",\"empty\"]", result.getJSONArray("columns").toString());
        JSONArray row = result.getJSONArray("rows").getJSONArray(0);
        assertEquals(1L, row.get(0));
        assertEquals("Ann", row.get(1));
        assertEquals("AAH+/w==", row.getJSONObject(2).getString("$blob"));
        assertEquals(1.5, row.getDouble(3), 0);
        assertEquals("9007199254740993", row.get(4));
        assertEquals(JSONObject.NULL, row.get(5));
        assertTrue(new File(folder, "app.db").exists());
    }

    @Test
    public void rollsBackAFailedBatch() throws Exception {
        String id = engine.open(":memory:", null, null);
        engine.execute(id, "CREATE TABLE t (name TEXT NOT NULL)");
        JSONArray ok = new JSONArray().put(new JSONObject().put("sql", "INSERT INTO t VALUES (?)").put("params", new JSONArray().put("a")));
        assertEquals(1, engine.batch(id, ok).length());
        JSONArray bad = new JSONArray()
            .put(new JSONObject().put("sql", "INSERT INTO t VALUES (?)").put("params", new JSONArray().put("b")))
            .put(new JSONObject().put("sql", "INSERT INTO t VALUES (?)").put("params", new JSONArray().put(JSONObject.NULL)));
        try {
            engine.batch(id, bad);
            fail();
        } catch (SqliteException e) {
            assertEquals(SqliteException.SQLITE_ERROR, e.getCode());
        }
        assertEquals(1L, engine.query(id, "SELECT count(*) FROM t", null).getJSONArray("rows").getJSONArray(0).get(0));
    }

    @Test
    public void reportsErrorsWithCodes() throws Exception {
        String id = engine.open(":memory:", null, null);
        try {
            engine.query(id, "SELECT * FROM missing", null);
            fail();
        } catch (SqliteException e) {
            assertEquals(SqliteException.SQLITE_ERROR, e.getCode());
        }
        engine.close(id);
        try {
            engine.query(id, "SELECT 1", null);
            fail();
        } catch (SqliteException e) {
            assertEquals(SqliteException.NOT_OPEN, e.getCode());
        }
        try {
            engine.open("../x.db", null, null);
            fail();
        } catch (SqliteException e) {
            assertEquals(SqliteException.INVALID_ARGUMENT, e.getCode());
        }
    }

    @Test
    public void encryptsWithSqlCipher() throws Exception {
        String id = engine.open("secret.db", null, "first key");
        engine.execute(id, "CREATE TABLE t (a); INSERT INTO t VALUES (42);");
        engine.rekey(id, "second key");
        engine.close(id);

        try {
            engine.open("secret.db", null, "first key");
            fail();
        } catch (SqliteException e) {
            assertEquals(SqliteException.SQLITE_ERROR, e.getCode());
        }
        try {
            String plain = engine.open("secret.db", null, null);
            engine.query(plain, "SELECT * FROM t", null);
            fail();
        } catch (SqliteException e) {
            assertEquals(SqliteException.SQLITE_ERROR, e.getCode());
        }

        String again = engine.open("secret.db", null, "second key");
        assertEquals(42L, engine.query(again, "SELECT a FROM t", null).getJSONArray("rows").getJSONArray(0).get(0));
    }

    @Test
    public void deletesADatabase() throws Exception {
        String id = engine.open("gone.db", null, null);
        engine.execute(id, "CREATE TABLE t (a)");
        engine.close(id);
        engine.deleteDatabase("gone.db", null);
        assertFalse(new File(folder, "gone.db").exists());
        assertTrue(engine.getSqliteVersion().startsWith("3."));
    }

    private static void deleteFolder(File file) {
        File[] children = file.listFiles();
        if (children != null) {
            for (File child : children) {
                deleteFolder(child);
            }
        }
        file.delete();
    }
}
