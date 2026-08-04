package com.blog.api.controller;

import com.blog.common.context.UserContext;
import com.blog.common.result.R;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.blog.dal.entity.AccessRequestEntity;
import com.blog.service.AccessRequestService;
import com.blog.service.ai.AIService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

/**
 * 受限文章访问申请接口。
 *
 * <p>读者在只能看到标题时提交申请，作者或管理员审批；实际正文读取仍由
 * 业务层再次检查批准记录，不能只依赖前端保存的“已通过”状态。</p>
 */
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
    public R<Page<AccessRequestEntity>> getRequests(
            @PathVariable Long id,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size) {
        if (page < 1 || size < 1 || size > 100) return R.fail("分页参数无效");
        return R.ok(accessRequestService.getArticleRequests(
                id, UserContext.getUserId(), UserContext.getRole(), page, size));
    }

    /**
     * 通过申请
     */
    @PatchMapping("/access-requests/{id}/approve")
    public R<Void> approve(@PathVariable Long id, @RequestBody(required = false) Map<String, String> body) {
        accessRequestService.approveRequest(id, UserContext.getUserId(), UserContext.getRole(),
                body != null ? body.get("reply") : null);
        return R.ok();
    }

    /**
     * 拒绝申请
     */
    @PatchMapping("/access-requests/{id}/reject")
    public R<Void> reject(@PathVariable Long id, @RequestBody(required = false) Map<String, String> body) {
        accessRequestService.rejectRequest(id, UserContext.getUserId(), UserContext.getRole(),
                body != null ? body.get("reply") : null);
        return R.ok();
    }
}
