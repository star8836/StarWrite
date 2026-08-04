package com.blog.dal.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.blog.dal.entity.ArticleEntity;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.SelectProvider;
import org.apache.ibatis.annotations.Update;
import org.apache.ibatis.annotations.Param;

import java.util.List;
import java.time.LocalDateTime;
import java.util.Map;

@Mapper
/**
 * 文章定制查询与原子统计更新。
 *
 * <p>除通用 CRUD 外，集中实现随机流、跨当前/历史版本搜索、全标签匹配、
 * 点赞/评论/阅读计数增减等 SQL。计数更新在数据库内完成，避免“先读后写”的并发丢失。</p>
 */
public interface ArticleMapper extends BaseMapper<ArticleEntity> {

    @Select("SELECT * FROM article WHERE publish_scope='public' AND visibility IN ('public', 'title_only') AND status = 'published' AND moderation_status = 'approved' ORDER BY global_pinned DESC, RAND() LIMIT #{limit}")
    List<ArticleEntity> selectRandomPublic(int limit);

    @Select("SELECT COALESCE(SUM(like_count), 0) FROM article WHERE user_id = #{userId}")
    Long selectTotalLikesByUserId(Long userId);

    @Select("SELECT COALESCE(SUM(comment_count), 0) FROM article WHERE user_id = #{userId}")
    Long selectTotalCommentsByUserId(Long userId);

    @Update("UPDATE article SET view_count = GREATEST(0, COALESCE(view_count,0) + 1) WHERE id = #{id}")
    int incrementViewCount(Long id);

    @Update("UPDATE article SET like_count = GREATEST(0, COALESCE(like_count,0) + #{delta}) WHERE id = #{id}")
    int adjustLikeCount(@Param("id") Long id, @Param("delta") int delta);

    @Update("UPDATE article SET comment_count = GREATEST(0, COALESCE(comment_count,0) + #{delta}) WHERE id = #{id}")
    int adjustCommentCount(@Param("id") Long id, @Param("delta") int delta);

    @Update("UPDATE article a SET like_count=(SELECT COUNT(*) FROM user_like l WHERE l.article_id=a.id AND l.version_id=0), " +
            "comment_count=(SELECT COUNT(*) FROM comment c WHERE c.article_id=a.id AND c.version_id=0) WHERE a.id=#{id}")
    int recalibrateInteractionCounts(Long id);

    @SelectProvider(type = SearchSqlProvider.class, method = "search")
    List<ArticleEntity> searchPublished(@Param("keyword") String keyword,
                                        @Param("type") String type,
                                        @Param("fromTime") LocalDateTime fromTime,
                                        @Param("toTime") LocalDateTime toTime,
                                        @Param("tagIds") List<Long> tagIds,
                                        @Param("offset") long offset,
                                        @Param("limit") int limit);

    @SelectProvider(type = SearchSqlProvider.class, method = "count")
    long countPublishedSearch(@Param("keyword") String keyword,
                              @Param("type") String type,
                              @Param("fromTime") LocalDateTime fromTime,
                              @Param("toTime") LocalDateTime toTime,
                              @Param("tagIds") List<Long> tagIds);

    class SearchSqlProvider {
        public String search(Map<String, Object> params) {
            return union(params, false) + " ORDER BY published_time DESC, version_id DESC LIMIT #{offset}, #{limit}";
        }

        public String count(Map<String, Object> params) {
            return "SELECT COUNT(*) FROM (" + union(params, true) + ") search_count";
        }

        private String union(Map<String, Object> params, boolean countOnly) {
            String currentColumns = countOnly ? "a.id article_id, 0 version_id"
                    : "a.id, a.user_id, a.title, a.summary, a.content, a.cover_image, a.visibility, "
                    + "a.publish_scope, a.status, a.moderation_status, a.moderation_reason, "
                    + "a.view_count, a.like_count, a.comment_count, a.is_es_synced, a.global_pinned, "
                    + "a.pin_type, a.pinned_from, a.pinned_until, a.current_version_order, "
                    + "a.current_version_published_at, a.current_version_name, a.history_title, "
                    + "a.history_content, a.history_cover_image, a.deleted_at, a.scheduled_at, "
                    + "a.created_at, a.updated_at, 0 version_id, 0 version_no, "
                    + "a.current_version_name version_name, "
                    + "COALESCE(a.current_version_published_at,a.created_at) published_time";
            String versionColumns = countOnly ? "a.id article_id, v.id version_id"
                    : "a.id, a.user_id, v.title, v.summary, v.content, v.cover_image, v.visibility, a.publish_scope, "
                    + "a.status, a.moderation_status, a.moderation_reason, v.view_count, v.like_count, "
                    + "v.comment_count, a.is_es_synced, 0 global_pinned, NULL pin_type, NULL pinned_from, "
                    + "NULL pinned_until, v.display_order current_version_order, v.published_at current_version_published_at, "
                    + "v.display_name current_version_name, a.history_title, a.history_content, a.history_cover_image, "
                    + "a.deleted_at, a.scheduled_at, v.created_at created_at, v.created_at updated_at, "
                    + "v.id version_id, v.version_no, "
                    + "v.display_name version_name, COALESCE(v.published_at,v.created_at) published_time";
            StringBuilder sql = new StringBuilder()
                    .append("SELECT ").append(currentColumns).append(" FROM article a WHERE ")
                    .append(baseFilter("a", params, false))
                    .append(" UNION ALL SELECT ").append(versionColumns)
                    .append(" FROM article_version v JOIN article a ON a.id=v.article_id WHERE ")
                    .append(baseFilter("a", params, true));
            return sql.toString();
        }

        @SuppressWarnings("unchecked")
        private String baseFilter(String alias, Map<String, Object> params, boolean version) {
            String textAlias = version ? "v" : alias;
            StringBuilder where = new StringBuilder(alias)
                    .append(".status='published' AND ").append(alias)
                    .append(".moderation_status='approved' AND ").append(alias)
                    .append(".publish_scope='public' AND ").append(alias)
                    .append(".visibility IN ('public','title_only') AND ").append(alias)
                    .append(".deleted_at IS NULL");
            String keyword = (String) params.get("keyword");
            String type = (String) params.get("type");
            if (keyword != null && !keyword.isBlank()) {
                if ("content".equals(type)) {
                    where.append(" AND (").append(textAlias).append(".content LIKE CONCAT('%',#{keyword},'%')")
                            .append(" OR ").append(textAlias).append(".summary LIKE CONCAT('%',#{keyword},'%'))");
                } else if ("author".equals(type)) {
                    where.append(" AND EXISTS (SELECT 1 FROM user u WHERE u.id=").append(alias)
                            .append(".user_id AND (u.nickname LIKE CONCAT('%',#{keyword},'%')")
                            .append(" OR u.username LIKE CONCAT('%',#{keyword},'%')))");
                } else {
                    where.append(" AND ").append(textAlias).append(".title LIKE CONCAT('%',#{keyword},'%')");
                }
            }
            String dateColumn = version ? "COALESCE(v.published_at,v.created_at)"
                    : "COALESCE(a.current_version_published_at,a.created_at)";
            if (params.get("fromTime") != null) where.append(" AND ").append(dateColumn).append(" >= #{fromTime}");
            if (params.get("toTime") != null) where.append(" AND ").append(dateColumn).append(" <= #{toTime}");
            List<Long> tagIds = (List<Long>) params.get("tagIds");
            if (tagIds != null && !tagIds.isEmpty()) {
                where.append(" AND ").append(alias).append(".id IN (SELECT at.article_id FROM article_tag at WHERE at.tag_id IN (");
                for (int i = 0; i < tagIds.size(); i++) {
                    if (i > 0) where.append(',');
                    where.append("#{tagIds[").append(i).append("]}");
                }
                where.append(") GROUP BY at.article_id HAVING COUNT(DISTINCT at.tag_id)=").append(tagIds.size()).append(')');
            }
            return where.toString();
        }
    }
}
