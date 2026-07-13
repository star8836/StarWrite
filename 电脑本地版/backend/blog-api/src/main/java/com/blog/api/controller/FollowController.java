package com.blog.api.controller;

import com.blog.common.context.UserContext;
import com.blog.common.result.R;
import com.blog.service.FollowService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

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
    public R<List<Map<String, Object>>> getFollowers(@PathVariable Long id) {
        return R.ok(followService.getFollowers(id));
    }

    /**
     * 获取关注列表
     */
    @GetMapping("/users/{id}/following")
    public R<List<Map<String, Object>>> getFollowing(@PathVariable Long id) {
        return R.ok(followService.getFollowing(id));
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
