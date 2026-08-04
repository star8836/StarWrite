package com.blog.api.controller;

import com.blog.common.exception.BlogException;
import com.blog.common.result.R;
import com.blog.service.ai.AIService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * 编辑器 AI 能力的 HTTP 门面。
 *
 * <p>本类只做必填项和长度校验；提示词、分段调用、输出清洗与审核判定统一由
 * {@link AIService} 完成。整组路由还会在鉴权过滤器中按用户限流。</p>
 */
@RestController
@RequestMapping("/api/v1/ai")
@RequiredArgsConstructor
public class AIController {
    private final AIService aiService;

    @PostMapping("/continue-writing")
    public R<String> continueWriting(@RequestBody Map<String, String> body) {
        return R.ok(nonEmpty(aiService.continueWriting(required(body, "context", 10_000))));
    }

    @PostMapping("/rewrite-style")
    public R<String> rewriteStyle(@RequestBody Map<String, String> body) {
        String content = required(body, "content", 500_000);
        String styleName = required(body, "styleName", 100);
        String description = required(body, "styleDescription", 10_000);
        return R.ok(nonEmpty(aiService.rewriteStyle(content, styleName, description)));
    }

    @PostMapping("/analyze-style")
    public R<String> analyzeStyle(@RequestBody Map<String, String> body) {
        return R.ok(nonEmpty(aiService.analyzeStyle(required(body, "referenceText", 100_000))));
    }

    @PostMapping("/generate-summary")
    public R<Map<String, Object>> generateSummary(@RequestBody Map<String, String> body) {
        return R.ok(aiService.generateSummaryAndKeywords(required(body, "content", 500_000)));
    }

    @PostMapping("/comment-reply")
    public R<String> commentReply(@RequestBody Map<String, String> body) {
        return R.ok(nonEmpty(aiService.generateCommentReply(required(body, "comment", 2_000), optional(body, "style", 30))));
    }

    @PostMapping("/sentiment-analysis")
    public R<String> sentimentAnalysis(@RequestBody Map<String, List<String>> body) {
        List<String> comments = body == null ? null : body.get("comments");
        if (comments == null || comments.isEmpty() || comments.size() > 500) throw BlogException.badRequest("评论列表数量必须在 1 到 500 之间");
        int total = comments.stream().mapToInt(value -> value == null ? 0 : value.length()).sum();
        if (total > 100_000) throw BlogException.badRequest("评论总长度不能超过 100000 个字符");
        return R.ok(nonEmpty(aiService.analyzeSentiment(comments)));
    }

    @PostMapping("/call-to-action")
    public R<String> callToAction(@RequestBody Map<String, String> body) {
        return R.ok(nonEmpty(aiService.generateCallToAction(required(body, "title", 200))));
    }

    @PostMapping("/generate-outline")
    public R<String> generateOutline(@RequestBody Map<String, String> body) {
        return R.ok(nonEmpty(aiService.generateOutline(required(body, "topic", 2_000), optional(body, "style", 100))));
    }

    @PostMapping("/polish")
    public R<String> polish(@RequestBody Map<String, String> body) {
        return R.ok(nonEmpty(aiService.polishParagraph(required(body, "paragraph", 10_000))));
    }

    @PostMapping("/correct-grammar")
    public R<String> correctGrammar(@RequestBody Map<String, String> body) {
        return R.ok(nonEmpty(aiService.correctGrammar(required(body, "text", 10_000))));
    }

    @PostMapping("/generate-tags")
    public R<List<String>> generateTags(@RequestBody Map<String, String> body) {
        return R.ok(aiService.generateTags(required(body, "content", 100_000)));
    }

    @GetMapping("/request-templates")
    public R<List<String>> requestTemplates(@RequestParam String articleTitle) {
        if (articleTitle == null || articleTitle.isBlank() || articleTitle.length() > 200) throw BlogException.badRequest("文章标题长度必须在 1 到 200 之间");
        return R.ok(aiService.generateRequestTemplates(articleTitle));
    }

    @PostMapping("/review-reply")
    public R<Map<String, List<String>>> reviewReply(@RequestBody Map<String, String> body) {
        return R.ok(aiService.generateReviewReplies(required(body, "reason", 2_000), required(body, "articleTitle", 200)));
    }

    @PostMapping("/predict-next")
    public R<String> predictNext(@RequestBody Map<String, String> body) {
        return R.ok(nonEmpty(aiService.predictNext(required(body, "text", 500_000))));
    }

    private String required(Map<String, String> body, String key, int maxLength) {
        String value = body == null ? null : body.get(key);
        if (value == null || value.isBlank()) throw BlogException.badRequest(key + " 不能为空");
        if (value.length() > maxLength) throw BlogException.badRequest(key + " 不能超过 " + maxLength + " 个字符");
        return value;
    }

    private String optional(Map<String, String> body, String key, int maxLength) {
        String value = body == null ? null : body.get(key);
        if (value == null) return "";
        if (value.length() > maxLength) throw BlogException.badRequest(key + " 不能超过 " + maxLength + " 个字符");
        return value;
    }

    private String nonEmpty(String value) {
        if (value == null || value.isBlank()) throw new BlogException(503, "AI 服务暂不可用，请稍后重试");
        return value;
    }
}
