package com.blog.api.controller;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.blog.common.context.UserContext;
import com.blog.common.result.R;
import com.blog.dal.entity.StyleTemplateEntity;
import com.blog.dal.mapper.StyleTemplateMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1/style-templates")
@RequiredArgsConstructor
public class StyleController {

    private final StyleTemplateMapper styleTemplateMapper;

    @GetMapping
    public R<List<StyleTemplateEntity>> list() {
        return R.ok(styleTemplateMapper.selectList(
                new LambdaQueryWrapper<StyleTemplateEntity>()
                        .eq(StyleTemplateEntity::getUserId, UserContext.getUserId())));
    }

    @PostMapping
    public R<StyleTemplateEntity> create(@RequestBody StyleTemplateEntity template) {
        template.setUserId(UserContext.getUserId());
        styleTemplateMapper.insert(template);
        return R.ok(template);
    }

    @DeleteMapping("/{id}")
    public R<Void> delete(@PathVariable Long id) {
        styleTemplateMapper.deleteById(id);
        return R.ok();
    }
}
