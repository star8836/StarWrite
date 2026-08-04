package com.blog.dal.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;
import java.util.List;

/**
 * 文章主表实体，始终代表版本链的“当前版本”。
 *
 * <p>历史快照位于 article_version；history_* 字段描述整个版本合集的虚拟封面。
 * 统计字段只对应当前版本，归档连续版本时会随互动记录一起转移到快照。</p>
 */
@Data
@TableName("article")
public class ArticleEntity {
    @TableId(type = IdType.AUTO)
    private Long id;

    private Long userId;
    private String title;
    private String summary;
    private String content;
    private String coverImage;
    private String visibility;  // 正文可见性：public、private、title_only
    private String publishScope; // 发布范围：public 或 group
    private String status;      // 生命周期：draft 或 published
    private String moderationStatus; // 审核状态：pending、approved、rejected
    private String moderationReason;

    private Integer viewCount;
    private Integer likeCount;
    private Integer commentCount;
    private Boolean isEsSynced;
    private Boolean globalPinned;
    private String pinType;
    private LocalDateTime pinnedFrom;
    private LocalDateTime pinnedUntil;
    private Integer currentVersionOrder;
    private LocalDateTime currentVersionPublishedAt;
    private String currentVersionName;
    private String historyTitle;
    private String historyContent;
    private String historyCoverImage;
    private LocalDateTime deletedAt;
    private LocalDateTime scheduledAt;
    /**
     * Incremented whenever article content or access settings change.
     * Signed media URLs include this value so old URLs are invalidated.
     */
    private Long mediaAccessVersion;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;

    // 非数据库字段
    @TableField(exist = false)
    private String authorName;

    @TableField(exist = false)
    private String authorAvatar;

    @TableField(exist = false)
    private List<String> tags;

    @TableField(exist = false)
    private List<Long> groupIds;

    @TableField(exist = false)
    private Boolean read;

    @TableField(exist = false)
    private Boolean following;

    @TableField(exist = false)
    private Integer versionCount;

    @TableField(exist = false)
    private Long versionId;

    @TableField(exist = false)
    private Integer versionNo;

    @TableField(exist = false)
    private String versionName;

    @TableField(exist = false)
    private Boolean historyShowcase;

    @TableField(exist = false)
    private Integer aggregateViewCount;

    @TableField(exist = false)
    private Integer aggregateLikeCount;

    @TableField(exist = false)
    private Integer aggregateCommentCount;
}
