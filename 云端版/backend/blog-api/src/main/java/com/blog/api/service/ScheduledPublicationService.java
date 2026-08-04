package com.blog.api.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import com.blog.dal.mapper.ArticleMapper;
import com.blog.service.ArticleService;
import java.util.List;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 将已审核通过且到期的定时稿原子切换为发布状态。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ScheduledPublicationService {
    private final JdbcTemplate jdbc;
    private final ArticleMapper articleMapper;
    private final ArticleService articleService;

    @Scheduled(fixedDelayString = "${app.scheduled-publication.interval-ms:30000}")
    @Transactional
    public void publishDueArticles() {
        List<Long> dueIds = jdbc.queryForList("""
                SELECT id FROM article
                 WHERE status='scheduled' AND moderation_status='approved'
                   AND deleted_at IS NULL AND scheduled_at<=NOW()
              ORDER BY scheduled_at,id LIMIT 100
                """, Long.class);
        int count = 0;
        for (Long id : dueIds) {
            int changed = jdbc.update("""
                    UPDATE article
                       SET status='published', current_version_published_at=scheduled_at,
                           scheduled_at=NULL, media_access_version=media_access_version+1, updated_at=NOW()
                     WHERE id=? AND status='scheduled' AND moderation_status='approved'
                       AND deleted_at IS NULL AND scheduled_at<=NOW()
                    """, id);
            if (changed == 1) {
                count++;
                articleService.notifyFollowersOfScheduledPublication(articleMapper.selectById(id));
            }
        }
        if (count > 0) log.info("已发布 {} 篇到期定时文章", count);
    }
}
