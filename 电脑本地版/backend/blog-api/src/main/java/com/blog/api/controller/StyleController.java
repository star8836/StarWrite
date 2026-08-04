package com.blog.api.controller;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.blog.common.context.UserContext;
import com.blog.common.exception.BlogException;
import com.blog.common.result.R;
import com.blog.dal.entity.StyleTemplateEntity;
import com.blog.dal.mapper.StyleTemplateMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Set;

/**
 * AI 写作风格模板接口。
 *
 * <p>模板分为系统级和用户私有；创建/删除前校验名称、描述、所有权与角色，
 * 避免普通用户覆盖公共模板。</p>
 */
@RestController
@RequestMapping("/api/v1/style-templates")
@RequiredArgsConstructor
public class StyleController {
    private final StyleTemplateMapper styleTemplateMapper;

    @GetMapping
    public R<List<StyleTemplateEntity>> list() {
        return R.ok(styleTemplateMapper.selectList(new LambdaQueryWrapper<StyleTemplateEntity>()
                .eq(StyleTemplateEntity::getUserId, UserContext.getUserId())));
    }

    @PostMapping
    public R<StyleTemplateEntity> create(@RequestBody StyleTemplateEntity template) {
        if (template == null) throw BlogException.badRequest("模板不能为空");
        validate(template);
        template.setId(null);
        template.setUserId(UserContext.getUserId());
        template.setName(template.getName().trim());
        if (styleTemplateMapper.selectCount(new LambdaQueryWrapper<StyleTemplateEntity>()
                .eq(StyleTemplateEntity::getUserId, UserContext.getUserId())
                .eq(StyleTemplateEntity::getName, template.getName())) > 0) {
            throw BlogException.badRequest("已存在同名文风预设");
        }
        styleTemplateMapper.insert(template);
        return R.ok(template);
    }

    @PutMapping("/{id}")
    public R<StyleTemplateEntity> update(@PathVariable Long id, @RequestBody StyleTemplateEntity changes) {
        StyleTemplateEntity template = styleTemplateMapper.selectById(id);
        if (template == null) throw BlogException.notFound("文风模板不存在");
        if (!template.getUserId().equals(UserContext.getUserId())) throw BlogException.forbidden("无权修改该预设");
        validate(changes);
        String name = changes.getName().trim();
        if (styleTemplateMapper.selectCount(new LambdaQueryWrapper<StyleTemplateEntity>()
                .eq(StyleTemplateEntity::getUserId, UserContext.getUserId())
                .eq(StyleTemplateEntity::getName, name)
                .ne(StyleTemplateEntity::getId, id)) > 0) {
            throw BlogException.badRequest("已存在同名文风预设");
        }
        template.setName(name);
        template.setDescription(changes.getDescription());
        template.setReferenceText(changes.getReferenceText());
        template.setStyleVector(changes.getStyleVector());
        template.setType(changes.getType());
        styleTemplateMapper.updateById(template);
        return R.ok(template);
    }

    @DeleteMapping("/{id}")
    public R<Void> delete(@PathVariable Long id) {
        StyleTemplateEntity template = styleTemplateMapper.selectById(id);
        if (template == null) throw BlogException.notFound("文风模板不存在");
        // 管理员也不通过普通用户接口隐式越权。
        if (!template.getUserId().equals(UserContext.getUserId())) {
            throw BlogException.forbidden("无权删除他人的文风模板");
        }
        styleTemplateMapper.delete(new LambdaQueryWrapper<StyleTemplateEntity>()
                .eq(StyleTemplateEntity::getId, id)
                .eq(StyleTemplateEntity::getUserId, UserContext.getUserId()));
        return R.ok();
    }

    private void validate(StyleTemplateEntity template) {
        if (template.getName() == null || template.getName().isBlank()) {
            throw BlogException.badRequest("模板名称不能为空");
        }
        if (template.getName().trim().length() > 100) {
            throw BlogException.badRequest("模板名称不能超过 100 个字符");
        }
        if (template.getDescription() != null && template.getDescription().length() > 10_000) {
            throw BlogException.badRequest("模板描述不能超过 10000 个字符");
        }
        if (template.getReferenceText() != null && template.getReferenceText().length() > 100_000) {
            throw BlogException.badRequest("参考文本不能超过 100000 个字符");
        }
        if (template.getType() == null || !Set.of("celebrity", "custom").contains(template.getType())) {
            throw BlogException.badRequest("模板类型无效");
        }
    }
}
