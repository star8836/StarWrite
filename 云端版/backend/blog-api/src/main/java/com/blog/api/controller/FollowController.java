package com.blog.api.controller;

import com.blog.common.context.UserContext;
import com.blog.common.result.R;
import com.blog.service.FollowService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * 用户关注关系接口。
 *
 * <p>关注/取关、粉丝列表、关注列表与双向关系查询都委托给 Service，
 * 使关系记录、统计与通知在同一业务边界内维护。</p>
 */
@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class FollowController {

    private final FollowService followService;

    /**
     * 关注用户
     */
    @PostMapping("/users/{id}/follow")
    public R<Void> follow(@PathVariable Long id) {
        followService.follow(UserContext.getUserId(), id);
        return R.ok();
    }

    /**
     * 取消关注
     */
    @PostMapping("/users/{id}/unfollow")
    public R<Void> unfollow(@PathVariable Long id) {
        followService.unfollow(UserContext.getUserId(), id);
        return R.ok();
    }

    /**
     * 获取粉丝列表
     */
    @GetMapping("/users/{id}/followers")
    public R<Map<String, Object>> getFollowers(@PathVariable Long id,
                                               @RequestParam(defaultValue = "1") int page,
                                               @RequestParam(defaultValue = "20") int size) {
        if (page < 1 || size < 1 || size > 100) return R.fail("分页参数无效");
        return R.ok(followService.getFollowers(id, page, size));
    }

    /**
     * 获取关注列表
     */
    @GetMapping("/users/{id}/following")
    public R<Map<String, Object>> getFollowing(@PathVariable Long id,
                                               @RequestParam(defaultValue = "1") int page,
                                               @RequestParam(defaultValue = "20") int size) {
        if (page < 1 || size < 1 || size > 100) return R.fail("分页参数无效");
        return R.ok(followService.getFollowing(id, page, size));
    }

    /**
     * 检查当前登录用户是否关注了指定用户
     */
    @GetMapping("/users/me/follow-status/{id}")
    public R<Map<String, Boolean>> getFollowStatus(@PathVariable Long id) {
        boolean following = followService.isFollowing(UserContext.getUserId(), id);
        return R.ok(Map.of("following", following));
    }
}
