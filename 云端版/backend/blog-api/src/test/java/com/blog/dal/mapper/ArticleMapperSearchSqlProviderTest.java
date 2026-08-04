package com.blog.dal.mapper;

import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ArticleMapperSearchSqlProviderTest {
    @Test
    void currentAndHistoricalSearchUseStableMatchingProjections() {
        Map<String, Object> params = new HashMap<>();
        params.put("keyword", "test");
        params.put("type", "title");

        String sql = new ArticleMapper.SearchSqlProvider().search(params);
        String current = between(sql, "SELECT ", " FROM article a WHERE");
        String history = between(sql, " UNION ALL SELECT ", " FROM article_version v");

        assertFalse(current.contains("a.*"), "搜索字段不能依赖数据库的物理列顺序");
        assertEquals(33, topLevelColumnCount(current));
        assertEquals(topLevelColumnCount(current), topLevelColumnCount(history),
                "UNION 两侧字段数量必须始终一致");
        assertTrue(current.contains("a.deleted_at"));
        assertTrue(current.contains("a.scheduled_at"));
        assertTrue(history.contains("a.deleted_at"));
        assertTrue(history.contains("a.scheduled_at"));
        assertTrue(sql.contains("a.deleted_at IS NULL"), "公开搜索不得返回回收站文章");
    }

    private static String between(String value, String start, String end) {
        int from = value.indexOf(start) + start.length();
        int to = value.indexOf(end, from);
        return value.substring(from, to);
    }

    private static int topLevelColumnCount(String projection) {
        int count = 1;
        int depth = 0;
        for (int i = 0; i < projection.length(); i++) {
            char current = projection.charAt(i);
            if (current == '(') depth++;
            if (current == ')') depth--;
            if (current == ',' && depth == 0) count++;
        }
        return count;
    }
}
