package com.blog.service.ai;

import com.blog.service.redis.RedisService;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.*;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;

import java.util.*;
import java.util.regex.Pattern;

/**
 * AI 服务 - 对接 DeepSeek v4 Pro API
 */
@Slf4j
@Service
@SuppressWarnings("unchecked")
public class AIService {

    private static final Pattern MEDIA_MARKER_PATTERN = Pattern.compile("\\[\\[(?:image|video):[^\\]]+\\]\\]", Pattern.CASE_INSENSITIVE);
    private static final Pattern VIDEO_MARKER_PATTERN = Pattern.compile("\\[\\[video:[^\\]]+\\]\\]", Pattern.CASE_INSENSITIVE);

    private final RestTemplate restTemplate;
    private final RedisService redisService;
    private final ObjectMapper objectMapper;

    @Value("${ai.deepseek.api-key:}")
    private String apiKey;

    @Value("${ai.deepseek.url:https://api.deepseek.com/v1/chat/completions}")
    private String apiUrl;

    @Value("${ai.deepseek.model:deepseek-chat}")
    private String model;

    public AIService(RestTemplate restTemplate, RedisService redisService, ObjectMapper objectMapper) {
        this.restTemplate = restTemplate;
        this.redisService = redisService;
        this.objectMapper = objectMapper;
    }

    /**
     * AI 续写 - 单句生成
     */
    public String continueWriting(String context) {
        String hash = String.valueOf(context.hashCode());
        String cached = redisService.getContinueCache(hash);
        if (cached != null) {
            log.debug("续写缓存命中: hash={}", hash);
            return cached;
        }

        String systemPrompt = "你是一个博客写作助手。根据用户已写的上下文，生成【仅一句】完整、语义闭环的续写内容。" +
                "要求：1) 仅输出一句话，不要多句、不要段落 2) 严格承接上文主题、语气、文体 3) 不要加任何前缀后缀说明";

        String result = callDeepSeek(systemPrompt, context);
        if (result != null) {
            redisService.setContinueCache(hash, result);
        }
        return result != null ? result : "";
    }

    /**
     * 风格改写
     */
    public String rewriteStyle(String content, String styleName, String styleDescription) {
        String systemPrompt = "你是一个写作风格模仿专家。请将用户输入的内容改写为【" + styleName + "】的风格。" +
                "风格特征：" + styleDescription +
                "要求：保留原文核心观点、结构、信息，仅替换句式、语感、修辞为目标风格。" +
                "不要添加原文没有的新信息。输出纯文本，不要任何格式标记。";

        return callDeepSeek(systemPrompt, content);
    }

    /**
     * 基于用户上传作品进行风格分析
     */
    public String analyzeStyle(String referenceText) {
        String systemPrompt = "你是一个文学风格分析专家。分析用户提供的文本，输出作者的风格特征分析。" +
                "请从以下维度分析，以JSON格式返回：{\"sentence_pattern\": \"句式习惯\", \"vocabulary\": \"用词偏好\", " +
                "\"paragraph_rhythm\": \"段落节奏\", \"emotional_tone\": \"情感调性\", \"summary\": \"整体风格总结\"}" +
                "输出仅包含JSON，不要额外说明。";

        return callDeepSeek(systemPrompt, referenceText);
    }

    /**
     * 生成文章摘要和关键词
     */
    public Map<String, Object> generateSummaryAndKeywords(String content) {
        String systemPrompt = "你是博客摘要生成专家。根据文章内容生成：1) 80-150字的精简摘要 2) 5个核心关键词。" +
                "以JSON格式返回：{\"summary\": \"摘要内容\", \"keywords\": [\"关键词1\", \"关键词2\", ...]}" +
                "要求：摘要不剧透核心结论，结尾不加省略号，简洁有吸引力。关键词用英文逗号分隔。仅输出JSON。";

        String result = callDeepSeek(systemPrompt, content);
        if (result == null) {
            Map<String, Object> fallback = new HashMap<>();
            fallback.put("summary", content.length() > 150 ? content.substring(0, 150) : content);
            fallback.put("keywords", new String[]{"技术"});
            return fallback;
        }
        try {
            return objectMapper.readValue(result, Map.class);
        } catch (JsonProcessingException e) {
            log.error("解析AI摘要结果失败", e);
            Map<String, Object> fallback = new HashMap<>();
            fallback.put("summary", result);
            return fallback;
        }
    }

    /**
     * 生成评论回复（三种风格）
     */
    public String generateCommentReply(String comment, String style) {
        String stylePrompt;
        switch (style) {
            case "gentle":
                stylePrompt = "温和客气，礼貌得体，表达感谢和赞同";
                break;
            case "professional":
                stylePrompt = "专业客观，理性分析，有深度有见解";
                break;
            case "humorous":
                stylePrompt = "轻松幽默，自然有趣，不尬聊不低俗";
                break;
            default:
                stylePrompt = "自然得体，友好回应";
        }

        String systemPrompt = "你是一个博客评论区回复助手。根据用户评论生成一条回复。" +
                "风格要求：" + stylePrompt + "。单条回复简短精炼，适配评论区场景，不超过80字。";

        return callDeepSeek(systemPrompt, comment);
    }

    /**
     * 评论舆情分析
     */
    public String analyzeSentiment(List<String> comments) {
        String commentsText = String.join("\n---\n", comments);
        String systemPrompt = "你是评论区舆情分析专家。分析以下批量评论数据，输出分析报告，包含：\n" +
                "1) 观点倾向总结 2) 高频疑问/关注点 3) 正负面评价占比 4) 一条置顶统一回复话术\n" +
                "格式简洁清晰，直接输出分析内容。";

        return callDeepSeek(systemPrompt, commentsText);
    }

    /**
     * 生成文末点赞引流话术
     */
    public String generateCallToAction(String articleTitle) {
        String systemPrompt = "你是一个博客运营助手。根据文章标题【" + articleTitle + "】生成一句自然不生硬的文末引导语，" +
                "引导读者点赞、评论、收藏。要求：贴合文章主题，不生硬营销，不超过40字。仅输出话术本身。";

        return callDeepSeek(systemPrompt, "请生成引导语");
    }

    /**
     * 生成文章大纲
     */
    public String generateOutline(String topic, String style) {
        String systemPrompt = "你是专业写作大纲生成助手。根据主题【" + topic + "】生成文章大纲。" +
                "风格：" + style + "。" +
                "要求：分3-5个主要部分，每个部分有2-3个小点，结构清晰，逻辑递进。纯文本输出。";

        return callDeepSeek(systemPrompt, "");
    }

    /**
     * 段落润色
     */
    public String polishParagraph(String paragraph) {
        String systemPrompt = "你是写作润色助手。润色以下段落，提升表达流畅度和专业度。" +
                "要求：保留原意，优化句式、用词、逻辑连贯性。仅输出润色后的文本。";

        return callDeepSeek(systemPrompt, paragraph);
    }

    /**
     * 语病纠错
     */
    public String correctGrammar(String text) {
        String systemPrompt = "你是中文语病纠错专家。仔细检查以下文本的语法错误、用词不当、标点错误。" +
                "以纯JSON格式返回（不要markdown代码块），格式如下：" +
                "{\"errors\":[{\"original\":\"原文错误片段\",\"corrected\":\"修改建议\",\"reason\":\"修改原因说明\"}]}" +
                "如果没有发现任何错误，返回 {\"errors\":[]}。\n" +
                "要求：original字段必须是原文中的精确原文片段（不是修改后的），方便前端通过字符串匹配定位。每个错误只列一处。";

        String result = callDeepSeek(systemPrompt, text);
        result = result.trim();
        if (result.startsWith("```json")) {
            result = result.substring(7);
        } else if (result.startsWith("```")) {
            result = result.substring(3);
        }
        if (result.endsWith("```")) {
            result = result.substring(0, result.length() - 3);
        }
        return result.trim();
    }

    /**
     * 生成访问申请模板
     */
    public List<String> generateRequestTemplates(String articleTitle) {
        String systemPrompt = "为一篇标题为【" + articleTitle + "】的博客生成3种访问申请理由模板。\n" +
                "1) 简短版：一句话简洁申请\n" +
                "2) 专业学习版：从学习角度申请\n" +
                "3) 学术交流版：从学术交流角度申请\n" +
                "以数组JSON格式输出：[\"简短版内容\", \"学习版内容\", \"学术版内容\"]";

        String result = callDeepSeek(systemPrompt, "");
        try {
            return objectMapper.readValue(result, List.class);
        } catch (Exception e) {
            return Arrays.asList("您好，我对这篇文章很感兴趣，申请阅读全文，谢谢。",
                    "您好，我正在学习相关领域知识，希望阅读您的文章深入学习，望批准。",
                    "您好，我从事相关学术研究，希望阅读全文进行学术交流，感谢您的分享。");
        }
    }

    /**
     * 生成审核回复（通过/拒绝）
     */
    public Map<String, List<String>> generateReviewReplies(String reason, String articleTitle) {
        String systemPrompt = "有一位访客申请阅读您的文章【" + articleTitle + "】，申请理由为：" + reason + "\n" +
                "请生成：\n" +
                "1) 2条「通过」的标准化审批回复（语气正式得体）\n" +
                "2) 2条「拒绝」的标准化审批回复（语气礼貌委婉）\n" +
                "以JSON格式返回：{\"approved\": [\"回复1\", \"回复2\"], \"rejected\": [\"回复1\", \"回复2\"]}";

        String result = callDeepSeek(systemPrompt, "");
        try {
            return objectMapper.readValue(result, Map.class);
        } catch (Exception e) {
            Map<String, List<String>> fallback = new HashMap<>();
            fallback.put("approved", Arrays.asList("感谢您的申请，已批准访问，希望本文对您有所帮助。",
                    "申请已通过，请查看全文内容，欢迎交流讨论。"));
            fallback.put("rejected", Arrays.asList("感谢您的关注，但本文暂不开放访问，敬请谅解。",
                    "抱歉，本文内容暂不对外公开，感谢您的理解。"));
            return fallback;
        }
    }

    /**
     * 生成标签
     */
    public List<String> generateTags(String content) {
        String systemPrompt = "根据以下文章内容生成3-5个分类标签。标签应简洁精准，适合MySQL标签表和ES分类检索。" +
                "以JSON数组格式输出：[\"标签1\", \"标签2\", ...]";

        String result = callDeepSeek(systemPrompt, content);
        try {
            return objectMapper.readValue(result, List.class);
        } catch (Exception e) {
            return Arrays.asList("随笔", "生活");
        }
    }

    /**
     * AI预测下一句（实时Tab填充）
     */
    public String predictNext(String text) {
        String systemPrompt = "你是一个博客写作助手。根据用户已写的文本，预测用户接下来最想写的一句话。" +
                "要求：1) 仅输出一句话，不要多句、不要段落、不要列表 2) 严格承接上文主题、语气、文体 " +
                "3) 不要加任何前缀后缀说明 4) 自然流畅，像用户自己会写的内容";

        return callDeepSeek(systemPrompt, text);
    }

    /**
     * AI 内容审核
     */
    public Map<String, Object> moderateContent(String title, String content) {
        String safeTitle = title == null ? "" : title.trim();
        String safeContent = content == null ? "" : content;
        boolean hasVideo = VIDEO_MARKER_PATTERN.matcher(safeContent).find();
        String readableContent = MEDIA_MARKER_PATTERN.matcher(safeContent).replaceAll(" ").trim();
        String descriptiveText = (safeTitle + readableContent).replaceAll("\\s+", "");

        if (hasVideo && descriptiveText.codePointCount(0, descriptiveText.length()) < 4) {
            return Map.of("approved", false, "reason", "视频文章需要填写有意义的标题或至少4个字的文字说明");
        }

        String limitedContent = readableContent.length() > 2000 ? readableContent.substring(0, 2000) : readableContent;
        String mediaNote = hasVideo ? "\n\n媒体说明：文章附带视频，视频文件已通过格式与大小校验；本次仅审核标题和作者提供的文字描述。" : "";
        String combined = "标题：" + safeTitle + "\n\n正文：" + limitedContent + mediaNote;
        String systemPrompt = "你是一个内容审核助手。请审核以下博客文章是否包含违规内容。\n" +
                "违规类型：1) 色情内容 2) 政治敏感（攻击政府/政党/分裂国家）3) 暴力恐怖 4) 猎奇恶心 5) 其他（赌博/毒品/诈骗）\n\n" +
                "文章可能附带图片或视频。你只需审核提供的标题和文字描述，不要因为无法直接查看媒体文件而拒绝文章。\n\n" +
                "以JSON格式返回（仅输出JSON）：\n" +
                "通过: {\"approved\": true, \"reason\": \"\"}\n" +
                "不通过: {\"approved\": false, \"reason\": \"违规原因\"}";
        String result = callDeepSeek(systemPrompt, combined);
        try {
            return objectMapper.readValue(result, Map.class);
        } catch (Exception e) {
            log.error("解析审核结果失败", e);
            return Map.of("approved", true, "reason", "");
        }
    }

    // ========== 核心调用 DeepSeek API ==========
    private String callDeepSeek(String systemPrompt, String userMessage) {
        if (apiKey == null || apiKey.isBlank()) {
            throw new com.blog.common.exception.BlogException(503, "AI 服务尚未配置，请设置 DEEPSEEK_API_KEY");
        }
        try {
            HttpHeaders headers = new HttpHeaders();
            headers.setContentType(MediaType.APPLICATION_JSON);
            headers.setBearerAuth(apiKey);

            Map<String, Object> requestBody = new HashMap<>();
            requestBody.put("model", model);
            requestBody.put("temperature", 0.7);
            requestBody.put("max_tokens", 500);

            List<Map<String, String>> messages = new ArrayList<>();
            messages.add(Map.of("role", "system", "content", systemPrompt));
            messages.add(Map.of("role", "user", "content", userMessage));
            requestBody.put("messages", messages);

            HttpEntity<Map<String, Object>> entity = new HttpEntity<>(requestBody, headers);

            ResponseEntity<Map> response = restTemplate.postForEntity(apiUrl, entity, Map.class);

            if (response.getBody() != null && response.getBody().containsKey("choices")) {
                List<Map<String, Object>> choices = (List<Map<String, Object>>) response.getBody().get("choices");
                if (!choices.isEmpty()) {
                    Map<String, Object> message = (Map<String, Object>) choices.get(0).get("message");
                    return (String) message.get("content");
                }
            }
            log.error("DeepSeek API 返回异常: {}", response.getBody());
            return null;
        } catch (Exception e) {
            log.error("调用 DeepSeek API 失败", e);
            return null;
        }
    }
}
