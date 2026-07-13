package com.blog.api.controller;

import com.blog.common.context.UserContext;
import com.blog.common.result.R;
import com.blog.dal.entity.AccessRequestEntity;
import com.blog.service.AccessRequestService;
import com.blog.service.ai.AIService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class AccessController {

    private final AccessRequestService accessRequestService;
    private final AIService aiService;

    /**
     * 提交访问申请
     */
    @PostMapping("/articles/{id}/request-access")
    public R<AccessRequestEntity> requestAccess(@PathVariable Long id,
                                                 @RequestBody Map<String, String> body) {
        return R.ok(accessRequestService.submitRequest(
                id,
                UserContext.getUserId(),
                body.get("reason"),
                body.get("templateType")));
    }

    /**
     * 查看文章申请列表
     */
    @GetMapping("/articles/{id}/requests")
    public R<List<AccessRequestEntity>> getRequests(@PathVariable Long id) {
        return R.ok(accessRequestService.getArticleRequests(id));
    }

    /**
     * 通过申请
     */
    @PatchMapping("/access-requests/{id}/approve")
    public R<Void> approve(@PathVariable Long id, @RequestBody(required = false) Map<String, String> body) {
        accessRequestService.approveRequest(id, body != null ? body.get("reply") : null);
        return R.ok();
    }

    /**
     * 拒绝申请
     */
    @PatchMapping("/access-requests/{id}/reject")
    public R<Void> reject(@PathVariable Long id, @RequestBody(required = false) Map<String, String> body) {
        accessRequestService.rejectRequest(id, body != null ? body.get("reply") : null);
        return R.ok();
    }
}
