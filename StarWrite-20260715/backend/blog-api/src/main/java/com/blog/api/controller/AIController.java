package com.blog.api.controller;

import com.blog.common.context.UserContext;
import com.blog.common.result.R;
import com.blog.service.ai.AIService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/ai")
@RequiredArgsConstructor
public class AIController {

    private final AIService aiService;

    /**
     * ① 续写
     */
    @PostMapping("/continue-writing")
    public R<String> continueWriting(@RequestBody Map<String, String> body) {
        String context = body.get("context");
        if (context == null || context.isBlank()) {
            return R.fail("上下文不能为空");
        }
        return R.ok(aiService.continueWriting(context));
    }

    /**
     * ② 风格改写
     */
    @PostMapping("/rewrite-style")
    public R<String> rewriteStyle(@RequestBody Map<String, String> body) {
        return R.ok(aiService.rewriteStyle(
                body.get("content"),
                body.get("styleName"),
                body.get("styleDescription")));
    }

    /**
     * ③ 风格分析
     */
    @PostMapping("/analyze-style")
    public R<String> analyzeStyle(@RequestBody Map<String, String> body) {
        return R.ok(aiService.analyzeStyle(body.get("referenceText")));
    }

    /**
     * ④ 摘要+关键词
     */
    @PostMapping("/generate-summary")
    public R<Map<String, Object>> generateSummary(@RequestBody Map<String, String> body) {
        return R.ok(aiService.generateSummaryAndKeywords(body.get("content")));
    }

    /**
     * ⑤ 评论回复生成
     */
    @PostMapping("/comment-reply")
    public R<String> commentReply(@RequestBody Map<String, String> body) {
        return R.ok(aiService.generateCommentReply(body.get("comment"), body.get("style")));
    }

    /**
     * ⑥ 舆情分析
     */
    @PostMapping("/sentiment-analysis")
    public R<String> sentimentAnalysis(@RequestBody Map<String, List<String>> body) {
        return R.ok(aiService.analyzeSentiment(body.get("comments")));
    }

    /**
     * ⑦ 文末引流
     */
    @PostMapping("/call-to-action")
    public R<String> callToAction(@RequestBody Map<String, String> body) {
        return R.ok(aiService.generateCallToAction(body.get("title")));
    }

    /**
     * ⑧ 大纲生成
     */
    @PostMapping("/generate-outline")
    public R<String> generateOutline(@RequestBody Map<String, String> body) {
        return R.ok(aiService.generateOutline(body.get("topic"), body.get("style")));
    }

    /**
     * ⑨ 段落润色
     */
    @PostMapping("/polish")
    public R<String> polish(@RequestBody Map<String, String> body) {
        return R.ok(aiService.polishParagraph(body.get("paragraph")));
    }

    /**
     * ⑩ 语病纠错
     */
    @PostMapping("/correct-grammar")
    public R<String> correctGrammar(@RequestBody Map<String, String> body) {
        return R.ok(aiService.correctGrammar(body.get("text")));
    }

    /**
     * ⑪ 标签生成
     */
    @PostMapping("/generate-tags")
    public R<List<String>> generateTags(@RequestBody Map<String, String> body) {
        return R.ok(aiService.generateTags(body.get("content")));
    }

    /**
     * ⑫ 申请模板
     */
    @GetMapping("/request-templates")
    public R<List<String>> requestTemplates(@RequestParam String articleTitle) {
        return R.ok(aiService.generateRequestTemplates(articleTitle));
    }

    /**
     * ⑬ 审核回复
     */
    @PostMapping("/review-reply")
    public R<Map<String, List<String>>> reviewReply(@RequestBody Map<String, String> body) {
        return R.ok(aiService.generateReviewReplies(body.get("reason"), body.get("articleTitle")));
    }

    /**
     * ⑭ AI预测续写（实时Tab填充）
     */
    @PostMapping("/predict-next")
    public R<String> predictNext(@RequestBody Map<String, String> body) {
        String text = body.get("text");
        if (text == null || text.isBlank()) return R.fail("内容不能为空");
        return R.ok(aiService.predictNext(text));
    }
}
