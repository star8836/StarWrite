package com.blog.api.controller;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.blog.common.context.UserContext;
import com.blog.common.result.R;
import com.blog.dal.entity.ArticleTagEntity;
import com.blog.dal.entity.TagEntity;
import com.blog.dal.entity.UserCustomTagEntity;
import com.blog.dal.mapper.ArticleTagMapper;
import com.blog.dal.mapper.TagMapper;
import com.blog.dal.mapper.UserCustomTagMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.Set;

@RestController
@RequestMapping("/api/v1/tags")
@RequiredArgsConstructor
public class TagController {

    private static final List<String> SYSTEM_TAGS = List.of(
            "技术", "生活", "文艺", "职场", "教育", "科技", "随笔", "旅行",
            "美食", "设计", "编程", "人工智能", "读书", "情感", "商业");

    private final TagMapper tagMapper;
    private final UserCustomTagMapper userCustomTagMapper;
    private final ArticleTagMapper articleTagMapper;

    @GetMapping
    @Transactional(rollbackFor = Exception.class)
    public R<List<TagEntity>> list() {
        Long userId = UserContext.getUserId();
        for (String name : SYSTEM_TAGS) {
            if (tagMapper.selectCount(new LambdaQueryWrapper<TagEntity>().eq(TagEntity::getName, name)) == 0) {
                TagEntity tag = new TagEntity();
                tag.setName(name);
                tagMapper.insert(tag);
            }
        }
        List<TagEntity> tags = tagMapper.selectList(null);
        // 兼容归属功能上线前创建的标签：由管理员接管没有归属记录的非系统标签。
        if (userId != null && "admin".equals(UserContext.getRole())) {
            Set<Long> claimedIds = userCustomTagMapper.selectList(null).stream()
                    .map(UserCustomTagEntity::getTagId).collect(java.util.stream.Collectors.toSet());
            for (TagEntity tag : tags) {
                if (!SYSTEM_TAGS.contains(tag.getName()) && !claimedIds.contains(tag.getId())) {
                    UserCustomTagEntity owner = new UserCustomTagEntity();
                    owner.setUserId(userId);
                    owner.setTagId(tag.getId());
                    userCustomTagMapper.insert(owner);
                }
            }
        }
        List<Long> ownedIds = userId == null ? List.of() : userCustomTagMapper.selectList(
                new LambdaQueryWrapper<UserCustomTagEntity>().eq(UserCustomTagEntity::getUserId, userId))
                .stream().map(UserCustomTagEntity::getTagId).toList();
        tags.forEach(tag -> tag.setOwnedByMe(ownedIds.contains(tag.getId())));
        return R.ok(tags);
    }

    @GetMapping("/{id}")
    public R<TagEntity> detail(@PathVariable Long id) {
        TagEntity tag = tagMapper.selectById(id);
        if (tag == null) return R.notFound("标签不存在");
        Long userId = UserContext.getUserId();
        boolean owned = userId != null && userCustomTagMapper.selectCount(new LambdaQueryWrapper<UserCustomTagEntity>()
                .eq(UserCustomTagEntity::getUserId, userId).eq(UserCustomTagEntity::getTagId, id)) > 0;
        tag.setOwnedByMe(owned);
        return R.ok(tag);
    }

    @PostMapping
    @Transactional(rollbackFor = Exception.class)
    public R<TagEntity> create(@RequestBody Map<String, String> body) {
        Long userId = UserContext.getUserId();
        if (userId == null) return R.unauthorized("请先登录");
        String name = body.get("name") == null ? null : body.get("name").trim();
        if (name == null || name.isBlank()) {
            return R.fail("标签名不能为空");
        }
        // 检查是否已存在
        TagEntity exist = tagMapper.selectOne(
                new com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper<TagEntity>()
                        .eq(TagEntity::getName, name));
        if (exist != null) {
            exist.setOwnedByMe(userCustomTagMapper.selectCount(new LambdaQueryWrapper<UserCustomTagEntity>()
                    .eq(UserCustomTagEntity::getUserId, userId).eq(UserCustomTagEntity::getTagId, exist.getId())) > 0);
            return R.ok(exist);
        }
        if (name.length() > 50) return R.fail("标签名不能超过50个字");
        TagEntity tag = new TagEntity();
        tag.setName(name);
        tagMapper.insert(tag);
        UserCustomTagEntity owner = new UserCustomTagEntity();
        owner.setUserId(userId);
        owner.setTagId(tag.getId());
        userCustomTagMapper.insert(owner);
        tag.setOwnedByMe(true);
        return R.ok(tag);
    }

    @DeleteMapping("/{id}")
    @Transactional(rollbackFor = Exception.class)
    public R<Void> delete(@PathVariable Long id) {
        Long userId = UserContext.getUserId();
        if (userId == null) return R.unauthorized("请先登录");
        UserCustomTagEntity owner = userCustomTagMapper.selectOne(new LambdaQueryWrapper<UserCustomTagEntity>()
                .eq(UserCustomTagEntity::getUserId, userId).eq(UserCustomTagEntity::getTagId, id));
        if (owner == null) return R.forbidden("只能删除自己添加的标签");
        articleTagMapper.delete(new LambdaQueryWrapper<ArticleTagEntity>().eq(ArticleTagEntity::getTagId, id));
        userCustomTagMapper.deleteById(owner.getId());
        tagMapper.deleteById(id);
        return R.ok();
    }
}
