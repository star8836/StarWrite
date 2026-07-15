package com.blog.api.controller;

import com.blog.common.result.R;
import com.blog.common.context.UserContext;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/upload")
public class UploadController {

    @Value("${app.upload-dir:uploads}")
    private String uploadDir;

    private static final long MAX_IMAGE_SIZE = 10 * 1024 * 1024;
    private static final long MAX_VIDEO_SIZE = 100 * 1024 * 1024;
    private static final java.util.Map<String, String> ALLOWED_TYPES = java.util.Map.of(
            "image/png", ".png", "image/jpeg", ".jpg", "image/gif", ".gif", "image/webp", ".webp",
            "image/bmp", ".bmp", "video/mp4", ".mp4", "video/webm", ".webm", "video/quicktime", ".mov");

    @PostMapping
    public R<String> upload(@RequestParam("file") MultipartFile file) {
        if (UserContext.getUserId() == null) {
            return R.unauthorized("请登录后上传文件");
        }
        if (file.isEmpty()) {
            return R.fail("请选择文件");
        }

        // 校验文件类型
        String contentType = file.getContentType();
        if (!ALLOWED_TYPES.containsKey(contentType)) {
            return R.fail("不支持的文件类型，支持常见图片、MP4、WebM 和 MOV");
        }

        try {
            if (!hasExpectedSignature(file, contentType)) return R.fail("文件内容与声明的类型不一致");
        } catch (IOException exception) {
            return R.fail("无法读取上传文件");
        }

        // 校验文件大小
        long maxSize = contentType != null && contentType.startsWith("video/") ? MAX_VIDEO_SIZE : MAX_IMAGE_SIZE;
        if (file.getSize() > maxSize) {
            return R.fail(contentType != null && contentType.startsWith("video/") ? "视频不能超过100MB" : "图片不能超过10MB");
        }

        try {
            // 确保上传目录存在
            Path uploadPath = Paths.get(uploadDir).toAbsolutePath().normalize();
            File dir = uploadPath.toFile();
            if (!dir.exists()) {
                dir.mkdirs();
            }

            // 生成唯一文件名
            String ext = ALLOWED_TYPES.get(contentType);
            String fileName = UUID.randomUUID().toString() + ext;

            // 保存文件
            Path filePath = uploadPath.resolve(fileName);
            Files.copy(file.getInputStream(), filePath);

            // 返回可访问的URL
            String url = "/uploads/" + fileName;
            return R.ok(url);
        } catch (IOException e) {
            return R.fail("上传失败: " + e.getMessage());
        }
    }

    private boolean hasExpectedSignature(MultipartFile file, String contentType) throws IOException {
        byte[] header;
        try (var input = file.getInputStream()) { header = input.readNBytes(16); }
        if (header.length < 4) return false;
        return switch (contentType) {
            case "image/png" -> matches(header, 0, 0x89, 0x50, 0x4E, 0x47);
            case "image/jpeg" -> matches(header, 0, 0xFF, 0xD8, 0xFF);
            case "image/gif" -> new String(header, 0, Math.min(6, header.length), java.nio.charset.StandardCharsets.US_ASCII).matches("GIF8[79]a");
            case "image/webp" -> matches(header, 0, 'R', 'I', 'F', 'F') && matches(header, 8, 'W', 'E', 'B', 'P');
            case "image/bmp" -> matches(header, 0, 'B', 'M');
            case "video/mp4", "video/quicktime" -> matches(header, 4, 'f', 't', 'y', 'p');
            case "video/webm" -> matches(header, 0, 0x1A, 0x45, 0xDF, 0xA3);
            default -> false;
        };
    }

    private boolean matches(byte[] data, int offset, int... expected) {
        if (data.length < offset + expected.length) return false;
        for (int index = 0; index < expected.length; index++) {
            if ((data[offset + index] & 0xFF) != (expected[index] & 0xFF)) return false;
        }
        return true;
    }
}
