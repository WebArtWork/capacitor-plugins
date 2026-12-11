package work.webart.capacitorjs.plugins.sqlite;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Splits SQL text into statements, because {@code SQLiteConnection.prepare(...)} compiles only one statement.
 *
 * Semicolons inside string literals, quoted identifiers, comments and the {@code BEGIN ... END} body of a
 * {@code CREATE TRIGGER} statement do not end a statement. Statements that hold only whitespace or comments are
 * dropped.
 */
final class SqlSplitter {

    private SqlSplitter() {}

    static List<String> split(String sql) {
        List<String> statements = new ArrayList<>();
        int length = sql.length();
        int start = 0;
        boolean hasContent = false;
        // The first words of the statement, to detect CREATE [TEMP] TRIGGER.
        List<String> leadingWords = new ArrayList<>();
        boolean trigger = false;
        boolean seenBegin = false;
        int depth = 0;

        int i = 0;
        while (i < length) {
            char c = sql.charAt(i);
            if (c == '\'' || c == '"' || c == '`') {
                i = skipQuoted(sql, i, c);
                hasContent = true;
                continue;
            }
            if (c == '[') {
                int end = sql.indexOf(']', i + 1);
                i = end < 0 ? length : end + 1;
                hasContent = true;
                continue;
            }
            if (c == '-' && i + 1 < length && sql.charAt(i + 1) == '-') {
                int end = sql.indexOf('\n', i + 2);
                i = end < 0 ? length : end + 1;
                continue;
            }
            if (c == '/' && i + 1 < length && sql.charAt(i + 1) == '*') {
                int end = sql.indexOf("*/", i + 2);
                i = end < 0 ? length : end + 2;
                continue;
            }
            if (Character.isLetter(c) || c == '_') {
                int end = i + 1;
                while (end < length && (Character.isLetterOrDigit(sql.charAt(end)) || sql.charAt(end) == '_' || sql.charAt(end) == '$')) {
                    end++;
                }
                String word = sql.substring(i, end).toUpperCase(Locale.ROOT);
                hasContent = true;
                if (leadingWords.size() < 4) {
                    leadingWords.add(word);
                    trigger = isTrigger(leadingWords);
                }
                if (trigger) {
                    if (word.equals("BEGIN") || word.equals("CASE")) {
                        if (word.equals("BEGIN")) {
                            seenBegin = true;
                        }
                        depth++;
                    } else if (word.equals("END") && depth > 0) {
                        depth--;
                    }
                }
                i = end;
                continue;
            }
            if (c == ';' && (!trigger || (seenBegin && depth == 0))) {
                if (hasContent) {
                    statements.add(sql.substring(start, i + 1).trim());
                }
                start = i + 1;
                hasContent = false;
                leadingWords.clear();
                trigger = false;
                seenBegin = false;
                depth = 0;
                i++;
                continue;
            }
            if (!Character.isWhitespace(c)) {
                hasContent = true;
            }
            i++;
        }
        if (hasContent) {
            statements.add(sql.substring(start).trim());
        }
        return statements;
    }

    private static boolean isTrigger(List<String> words) {
        if (words.isEmpty() || !words.get(0).equals("CREATE")) {
            return false;
        }
        for (int i = 1; i < words.size(); i++) {
            String word = words.get(i);
            if (word.equals("TRIGGER")) {
                return true;
            }
            if (!word.equals("TEMP") && !word.equals("TEMPORARY")) {
                return false;
            }
        }
        return false;
    }

    /** Returns the index after the closing quote; a doubled quote is part of the literal. */
    private static int skipQuoted(String sql, int open, char quote) {
        int i = open + 1;
        while (i < sql.length()) {
            if (sql.charAt(i) == quote) {
                if (i + 1 < sql.length() && sql.charAt(i + 1) == quote) {
                    i += 2;
                    continue;
                }
                return i + 1;
            }
            i++;
        }
        return sql.length();
    }
}
