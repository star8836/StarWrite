package com.blog.api.controller;

import com.blog.api.service.AbusePreventionService;
import com.blog.api.service.RateLimitService;
import com.blog.api.service.VideoInspectionService;
import com.blog.common.context.UserContext;
import com.blog.common.result.R;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.Duration;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * 图片和视频上传入口。
 *
 * <p>上传依次执行身份/配额、MIME 与文件签名、磁盘余量、视频时长/编码检查，
 * 最终以随机文件名落盘。后续任一步失败都会删除半成品，避免伪装媒体和临时文件占满磁盘。</p>
 */
@RestController
@RequestMapping("/api/v1/upload")
@RequiredArgsConstructor
public class UploadController {

    private final RateLimitService rateLimitService;
    private final AbusePreventionService abusePreventionService;
    private final VideoInspectionService videoInspectionService;

    @Value("${app.upload-dir:uploads}")
    private String uploadDir;
    @Value("${app.upload.max-image-mb:8}")
    private long maxImageMb;
    @Value("${app.upload.max-video-mb:80}")
    private long maxVideoMb;
    @Value("${app.upload.admin-max-image-mb:20}")
    private long adminMaxImageMb;
    @Value("${app.upload.admin-max-video-mb:120}")
    private long adminMaxVideoMb;
    @Value("${app.upload.max-per-hour:12}")
    private int maxPerHour;
    @Value("${app.upload.min-free-disk-mb:5120}")
    private long minFreeDiskMb;

    private static final Map<String, String> ALLOWED_TYPES = Map.ofEntries(
            Map.entry("image/png", ".png"),
            Map.entry("image/jpeg", ".jpg"),
            Map.entry("image/gif", ".gif"),
            Map.entry("image/webp", ".webp"),
            Map.entry("image/bmp", ".bmp"),
            Map.entry("video/mp4", ".mp4"),
            Map.entry("video/x-m4v", ".m4v"),
            Map.entry("video/webm", ".webm"),
            Map.entry("video/quicktime", ".mov"),
            Map.entry("video/x-matroska", ".mkv"),
            Map.entry("application/x-matroska", ".mkv"),
            Map.entry("video/x-msvideo", ".avi"),
            Map.entry("video/avi", ".avi"),
            Map.entry("video/msvideo", ".avi"),
            Map.entry("video/mpeg", ".mpeg"),
            Map.entry("video/ogg", ".ogv"),
            Map.entry("video/x-flv", ".flv"),
            Map.entry("video/x-ms-wmv", ".wmv"),
            Map.entry("video/x-ms-asf", ".asf"),
            Map.entry("video/3gpp", ".3gp"),
            Map.entry("video/3gpp2", ".3g2"),
            Map.entry("video/mp2t", ".ts")
    );
    private static final Map<String, String> EXTENSION_TYPES = Map.ofEntries(
            Map.entry("mp4", "video/mp4"),
            Map.entry("m4v", "video/x-m4v"),
            Map.entry("mov", "video/quicktime"),
            Map.entry("webm", "video/webm"),
            Map.entry("mkv", "video/x-matroska"),
            Map.entry("avi", "video/x-msvideo"),
            Map.entry("mpeg", "video/mpeg"),
            Map.entry("mpg", "video/mpeg"),
            Map.entry("ogv", "video/ogg"),
            Map.entry("flv", "video/x-flv"),
            Map.entry("wmv", "video/x-ms-wmv"),
            Map.entry("asf", "video/x-ms-asf"),
            Map.entry("3gp", "video/3gpp"),
            Map.entry("3g2", "video/3gpp2"),
            Map.entry("ts", "video/mp2t"),
            Map.entry("m2ts", "video/mp2t"),
            Map.entry("mts", "video/mp2t")
    );

    @PostMapping
    public R<String> upload(@RequestParam("file") MultipartFile file) {
        return uploadInternal(file, false);
    }

    @PostMapping("/admin")
    public R<String> uploadAsAdministrator(@RequestParam("file") MultipartFile file) {
        if (!"admin".equals(UserContext.getRole())) return R.forbidden("仅管理员可使用管理员上传");
        return uploadInternal(file, true);
    }

    private R<String> uploadInternal(MultipartFile file, boolean administratorEndpoint) {
        if (UserContext.getUserId() == null) return R.unauthorized("请登录后上传文件");
        Long userId = UserContext.getUserId();
        boolean administrator = administratorEndpoint && "admin".equals(UserContext.getRole());
        if (!administrator) rateLimitService.check("upload", String.valueOf(userId), maxPerHour, Duration.ofHours(1));
        if (file.isEmpty()) return R.fail("请选择文件");

        // 浏览器声明的 Content-Type 不可信，下面还会读取 magic bytes 做第二次确认。
        String contentType = resolveContentType(file);
        if (!ALLOWED_TYPES.containsKey(contentType)) {
            return R.fail("不支持的文件类型，支持常见图片及 MP4、M4V、MOV、WebM、MKV、AVI、MPEG、OGV、FLV、WMV、3GP、TS 视频");
        }
        try {
            if (!hasExpectedSignature(file, contentType)) return R.fail("文件内容与声明的类型不一致");
        } catch (IOException exception) {
            return R.fail("无法读取上传文件");
        }

        boolean video = contentType.startsWith("video/") || contentType.equals("application/x-matroska");
        long applicableLimitMb = administrator
                ? (video ? adminMaxVideoMb : adminMaxImageMb)
                : (video ? maxVideoMb : maxImageMb);
        if (applicableLimitMb <= 0 || file.getSize() > megabytes(applicableLimitMb)) {
            return R.fail((video ? "视频" : "图片") + "不能超过 " + applicableLimitMb + "MB");
        }
        if (!administrator) {
            try {
                abusePreventionService.checkUpload(userId, file.getSize());
            } catch (AbusePreventionService.QuotaExceededException exception) {
                return R.fail(429, exception.getMessage());
            }
        }

        Path filePath = null;
        try {
            Path uploadPath = Paths.get(uploadDir).toAbsolutePath().normalize();
            Files.createDirectories(uploadPath);
            makeWorldReadable(uploadPath, true);
            long usableSpace = Files.getFileStore(uploadPath).getUsableSpace();
            if (minFreeDiskMb > 0 && usableSpace - file.getSize() < megabytes(minFreeDiskMb)) {
                return R.fail(507, "服务器存储空间不足，请清理空间后再试");
            }

            // 随机服务端文件名既防重名覆盖，也避免把用户提供的路径片段带入磁盘。
            String fileName = userId + "_" + UUID.randomUUID() + ALLOWED_TYPES.get(contentType);
            filePath = uploadPath.resolve(fileName);
            // 纵深防御：即使将来文件名生成规则变化，也不能逃出 uploadPath。
            if (!filePath.normalize().startsWith(uploadPath)) return R.fail("上传路径无效");
            Files.copy(file.getInputStream(), filePath);
            if (video) filePath = videoInspectionService.inspectAndOptimize(filePath, normalizeVideoType(contentType), administrator);
            makeWorldReadable(filePath, false);

            fileName = filePath.getFileName().toString();
            String storedType = fileName.toLowerCase(Locale.ROOT).endsWith(".mp4") ? "video/mp4" : contentType;
            abusePreventionService.recordUpload(userId, fileName, storedType, Files.size(filePath));
            return R.ok("/uploads/" + fileName);
        } catch (IOException exception) {
            deleteQuietly(filePath);
            String message = exception.getMessage();
            return R.fail(message != null && !message.isBlank() ? message : "上传失败，请稍后重试");
        } catch (RuntimeException exception) {
            deleteQuietly(filePath);
            return R.fail("上传记录保存失败，请稍后重试");
        }
    }

    private String resolveContentType(MultipartFile file) {
        String declared = file.getContentType();
        if (declared != null) {
            declared = declared.toLowerCase(Locale.ROOT).split(";")[0].trim();
            if (ALLOWED_TYPES.containsKey(declared)) return declared;
        }
        String name = file.getOriginalFilename();
        if (name == null) return declared == null ? "" : declared;
        int dot = name.lastIndexOf('.');
        return dot >= 0 ? EXTENSION_TYPES.getOrDefault(name.substring(dot + 1).toLowerCase(Locale.ROOT), declared == null ? "" : declared) : "";
    }

    private String normalizeVideoType(String contentType) {
        return "application/x-matroska".equals(contentType) ? "video/x-matroska" : contentType;
    }

    private long megabytes(long value) {
        return Math.multiplyExact(value, 1024L * 1024L);
    }

    private void deleteQuietly(Path file) {
        if (file == null) return;
        try {
            Files.deleteIfExists(file);
        } catch (IOException ignored) {
        }
    }

    /**
     * 上传目录和文件统一设为 Nginx 可读的权限，避免 Java 进程 umask
     * 生成 600/700 后，网页无法加载封面或视频。
     */
    private void makeWorldReadable(Path path, boolean directory) {
        if (path == null) return;
        try {
            Files.setPosixFilePermissions(path,
                    java.nio.file.attribute.PosixFilePermissions.fromString(directory ? "rwxr-xr-x" : "rw-r--r--"));
        } catch (Exception ignored) {
            // Windows 或非 POSIX 文件系统不需要该处理。
        }
    }

    private boolean hasExpectedSignature(MultipartFile file, String contentType) throws IOException {
        byte[] header;
        try (var input = file.getInputStream()) {
            header = input.readNBytes(16);
        }
        if (header.length < 4) return false;
        return switch (contentType) {
            case "image/png" -> matches(header, 0, 0x89, 0x50, 0x4E, 0x47);
            case "image/jpeg" -> matches(header, 0, 0xFF, 0xD8, 0xFF);
            case "image/gif" -> new String(header, 0, Math.min(6, header.length), StandardCharsets.US_ASCII).matches("GIF8[79]a");
            case "image/webp" -> matches(header, 0, 'R', 'I', 'F', 'F') && matches(header, 8, 'W', 'E', 'B', 'P');
            case "image/bmp" -> matches(header, 0, 'B', 'M');
            case "video/mp4", "video/x-m4v", "video/quicktime", "video/3gpp", "video/3gpp2" ->
                    matches(header, 4, 'f', 't', 'y', 'p');
            case "video/webm", "video/x-matroska", "application/x-matroska" -> matches(header, 0, 0x1A, 0x45, 0xDF, 0xA3);
            case "video/x-msvideo", "video/avi", "video/msvideo" ->
                    matches(header, 0, 'R', 'I', 'F', 'F') && matches(header, 8, 'A', 'V', 'I', ' ');
            case "video/mpeg" -> matches(header, 0, 0x00, 0x00, 0x01, 0xBA)
                    || matches(header, 0, 0x00, 0x00, 0x01, 0xB3);
            case "video/ogg" -> matches(header, 0, 'O', 'g', 'g', 'S');
            case "video/x-flv" -> matches(header, 0, 'F', 'L', 'V');
            case "video/x-ms-wmv", "video/x-ms-asf" ->
                    matches(header, 0, 0x30, 0x26, 0xB2, 0x75, 0x8E, 0x66, 0xCF, 0x11,
                            0xA6, 0xD9, 0x00, 0xAA, 0x00, 0x62, 0xCE, 0x6C);
            case "video/mp2t" -> matches(header, 0, 0x47) || matches(header, 4, 0x47);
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
