package com.blog.api.controller;

import com.blog.common.context.UserContext;
import com.blog.common.result.R;
import com.blog.dal.entity.ArticleEntity;
import com.blog.service.GroupService;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * 群组协作接口。
 *
 * <p>组建门槛、双向关注校验、角色权限、邀请状态和解散规则全部下沉到
 * {@link GroupService}，Controller 只传递当前用户与经过反序列化的参数。</p>
 */
@RestController
@RequestMapping("/api/v1/groups")
@RequiredArgsConstructor
public class GroupController {
    private final GroupService groupService;

    @GetMapping
    public R<List<Map<String, Object>>> myGroups() {
        return R.ok(groupService.myGroups(UserContext.getUserId()));
    }

    @PostMapping
    public R<Map<String, Object>> create(@RequestBody CreateRequest request) {
        return R.ok(groupService.create(UserContext.getUserId(), request.getName(), request.getCoverImage(), request.getInviteeIds()));
    }

    @GetMapping("/invitations")
    public R<List<Map<String, Object>>> invitations() {
        return R.ok(groupService.pendingInvitations(UserContext.getUserId()));
    }

    @GetMapping("/invitations/count")
    public R<Long> invitationCount() {
        return R.ok(groupService.pendingInvitationCount(UserContext.getUserId()));
    }

    @PostMapping("/invitations/{id}/respond")
    public R<Map<String, Object>> respond(@PathVariable Long id, @RequestBody Map<String, Boolean> body) {
        return R.ok(groupService.respond(UserContext.getUserId(), id, Boolean.TRUE.equals(body.get("accept"))));
    }

    @PostMapping("/{id}/invitations")
    public R<Map<String, Object>> invite(@PathVariable Long id, @RequestBody InviteRequest request) {
        return R.ok(groupService.invite(id, UserContext.getUserId(), request.getInviteeIds()));
    }

    @GetMapping("/{id}")
    public R<Map<String, Object>> detail(@PathVariable Long id) {
        return R.ok(groupService.detail(id, UserContext.getUserId(), false));
    }

    @GetMapping("/{id}/articles")
    public R<Map<String, Object>> articles(@PathVariable Long id,
                                           @RequestParam(defaultValue = "1") int page,
                                           @RequestParam(defaultValue = "20") int size) {
        if (page < 1 || size < 1 || size > 100) return R.fail("分页参数无效");
        return R.ok(groupService.articlePage(id, UserContext.getUserId(), false, page, size));
    }

    @PatchMapping("/{id}/name")
    public R<Map<String, Object>> rename(@PathVariable Long id, @RequestBody Map<String, String> body) {
        return R.ok(groupService.rename(id, UserContext.getUserId(), body.get("name")));
    }

    @PutMapping("/{id}/cover")
    public R<Map<String, Object>> cover(@PathVariable Long id, @RequestBody Map<String, String> body) {
        return R.ok(groupService.updateCover(id, UserContext.getUserId(), body.get("coverImage")));
    }

    @PatchMapping("/{id}/members/{userId}/role")
    public R<Void> role(@PathVariable Long id, @PathVariable Long userId, @RequestBody Map<String, Boolean> body) {
        groupService.setRole(id, UserContext.getUserId(), userId, Boolean.TRUE.equals(body.get("admin")));
        return R.ok();
    }

    @DeleteMapping("/{id}/members/{userId}")
    public R<Void> kick(@PathVariable Long id, @PathVariable Long userId) {
        groupService.kick(id, UserContext.getUserId(), userId);
        return R.ok();
    }

    @PostMapping("/{id}/leave")
    public R<Void> leave(@PathVariable Long id) {
        groupService.leave(id, UserContext.getUserId());
        return R.ok();
    }

    @DeleteMapping("/{id}")
    public R<Void> delete(@PathVariable Long id) {
        groupService.delete(id, UserContext.getUserId(), false);
        return R.ok();
    }

    @PutMapping("/{id}/remark")
    public R<Void> groupRemark(@PathVariable Long id, @RequestBody Map<String, String> body) {
        groupService.setGroupRemark(UserContext.getUserId(), id, body.get("remark"));
        return R.ok();
    }

    @GetMapping("/remarks/users/{userId}")
    public R<Map<String, String>> userRemark(@PathVariable Long userId) {
        return R.ok(Map.of("remark", groupService.getUserRemark(UserContext.getUserId(), userId)));
    }

    @PutMapping("/remarks/users/{userId}")
    public R<Void> userRemark(@PathVariable Long userId, @RequestBody Map<String, String> body) {
        groupService.setUserRemark(UserContext.getUserId(), userId, body.get("remark"));
        return R.ok();
    }

    @Data
    public static class CreateRequest {
        private String name;
        private String coverImage;
        private List<Long> inviteeIds;
    }

    @Data
    public static class InviteRequest {
        private List<Long> inviteeIds;
    }
}
