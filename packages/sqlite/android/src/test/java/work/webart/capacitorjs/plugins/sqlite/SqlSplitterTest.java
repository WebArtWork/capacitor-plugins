package work.webart.capacitorjs.plugins.sqlite;

import static org.junit.Assert.assertEquals;

import java.util.Arrays;
import java.util.Collections;
import org.junit.Test;

public class SqlSplitterTest {

    @Test
    public void splitsOnSemicolons() {
        assertEquals(
            Arrays.asList("CREATE TABLE a (x);", "CREATE TABLE b (y);", "INSERT INTO a VALUES (1)"),
            SqlSplitter.split("CREATE TABLE a (x); CREATE TABLE b (y);\nINSERT INTO a VALUES (1)")
        );
    }

    @Test
    public void keepsSemicolonsInLiteralsAndIdentifiers() {
        assertEquals(
            Arrays.asList("INSERT INTO a VALUES ('x;''y', \"c;d\", `e;f`, [g;h]);", "SELECT 1;"),
            SqlSplitter.split("INSERT INTO a VALUES ('x;''y', \"c;d\", `e;f`, [g;h]); SELECT 1;")
        );
    }

    @Test
    public void ignoresComments() {
        assertEquals(
            Arrays.asList("-- first; still a comment\nSELECT 1;", "/* a; b */ SELECT 2;"),
            SqlSplitter.split("-- first; still a comment\nSELECT 1; /* a; b */ SELECT 2; -- trailing;")
        );
    }

    @Test
    public void keepsTriggerBodiesTogether() {
        String trigger =
            "CREATE TEMP TRIGGER t AFTER INSERT ON a WHEN (CASE WHEN new.x > 1 THEN 1 ELSE 0 END) BEGIN " +
            "UPDATE b SET y = CASE WHEN new.x = 2 THEN 1 ELSE 0 END; DELETE FROM c; END;";
        assertEquals(Arrays.asList(trigger, "SELECT 1;"), SqlSplitter.split(trigger + " SELECT 1;"));
    }

    @Test
    public void dropsEmptyStatements() {
        assertEquals(Collections.singletonList("SELECT 1;"), SqlSplitter.split(" ; ;SELECT 1; ;  -- end"));
        assertEquals(Collections.emptyList(), SqlSplitter.split("  "));
    }
}
