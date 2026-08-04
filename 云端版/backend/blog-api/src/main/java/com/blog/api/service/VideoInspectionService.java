package com.blog.api.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.time.Duration;
import java.util.Locale;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;

/**
 * 视频安全探测与 Web 兼容转码。
 *
 * <p>调用 ffprobe 校验时长、容器和编码；必要时使用 ffmpeg 优化 MP4 或转码。
 * 外部进程受超时控制并消费输出，防止恶意/损坏视频无限占用线程和子进程管道。</p>
 */
@Service
public class VideoInspectionService {
    private final Semaphore transcodeSlots = new Semaphore(1, true);

    @Value("${app.upload.video-probe-enabled:false}")
    private boolean probeEnabled;
    @Value("${app.upload.max-video-duration-seconds:300}")
    private double maxDurationSeconds;
    @Value("${app.upload.video-processing-timeout-seconds:900}")
    private long processingTimeoutSeconds;
    @Value("${app.upload.ffprobe-command:ffprobe}")
    private String ffprobeCommand;
    @Value("${app.upload.ffmpeg-command:ffmpeg}")
    private String ffmpegCommand;
    @Value("${app.upload.optimize-mp4:false}")
    private boolean optimizeMp4;

    /**
     * 检查真实视频流，并将浏览器不稳定支持的编码转换为 H.264/AAC MP4。
     * 返回最终文件路径，因为 MKV/AVI/HEVC 等输入可能会生成新的 .mp4 文件。
     */
    public Path inspectAndOptimize(Path file, String contentType, boolean administrator) throws IOException {
        if (!contentType.startsWith("video/") || !probeEnabled) return file;
        String details = run(Duration.ofSeconds(20), mediaToolCommand(ffprobeCommand, "ffprobe"),
                "-v", "error",
                "-select_streams", "v:0",
                "-show_entries", "stream=codec_type,codec_name:format=duration",
                "-of", "default=noprint_wrappers=1",
                file.toString());
        boolean hasVideo = false;
        String codecName = null;
        Double duration = null;
        for (String line : details.split("\\R")) {
            String value = line.trim();
            if ("codec_type=video".equalsIgnoreCase(value)) hasVideo = true;
            if (value.startsWith("codec_name=")) codecName = value.substring("codec_name=".length()).trim().toLowerCase(Locale.ROOT);
            if (value.startsWith("duration=")) {
                try {
                    duration = Double.parseDouble(value.substring("duration=".length()).trim());
                } catch (NumberFormatException ignored) {
                }
            }
        }
        if (!hasVideo || duration == null || !Double.isFinite(duration) || duration <= 0) {
            throw new IOException("无法解析视频内容，请上传有效的视频文件");
        }
        if (!administrator && maxDurationSeconds > 0 && duration > maxDurationSeconds) {
            throw new IOException("视频时长不能超过 " + Math.round(maxDurationSeconds / 60) + " 分钟");
        }

        if (isNativeWebVideo(contentType, codecName)) {
            if (optimizeMp4 && "video/mp4".equals(contentType)) optimizeMp4(file);
            return file;
        }
        return transcodeToMp4(file);
    }

    private boolean isNativeWebVideo(String contentType, String codecName) {
        if (codecName == null || codecName.isBlank()) return false;
        if ("video/webm".equals(contentType)) {
            return codecName.equals("vp8") || codecName.equals("vp9") || codecName.equals("av1");
        }
        return "video/mp4".equals(contentType) && codecName.equals("h264");
    }

    private void optimizeMp4(Path source) throws IOException {
        Path optimized = Files.createTempFile(source.getParent(), "faststart-", ".mp4");
        try {
            run(Duration.ofSeconds(Math.max(60, processingTimeoutSeconds)), mediaToolCommand(ffmpegCommand, "ffmpeg"),
                    "-y", "-v", "error", "-i", source.toString(),
                    "-map", "0", "-c", "copy", "-movflags", "+faststart", optimized.toString());
            Files.move(optimized, source, StandardCopyOption.REPLACE_EXISTING);
        } finally {
            Files.deleteIfExists(optimized);
        }
    }

    private Path transcodeToMp4(Path source) throws IOException {
        boolean acquired = false;
        Path temporary = null;
        try {
            acquired = transcodeSlots.tryAcquire(10, TimeUnit.SECONDS);
            if (!acquired) throw new IOException("服务器正在处理其他视频，请稍后重试");
            temporary = Files.createTempFile(source.getParent(), "transcoding-", ".mp4");
            run(Duration.ofSeconds(Math.max(60, processingTimeoutSeconds)), mediaToolCommand(ffmpegCommand, "ffmpeg"),
                    "-y", "-v", "error", "-i", source.toString(),
                    "-map", "0:v:0", "-map", "0:a:0?",
                    "-c:v", "libx264", "-preset", "veryfast", "-crf", "24",
                    "-pix_fmt", "yuv420p",
                    "-vf", "scale=1920:1080:force_original_aspect_ratio=decrease",
                    "-c:a", "aac", "-b:a", "128k",
                    "-threads", "1", "-movflags", "+faststart", temporary.toString());
            String sourceName = source.getFileName().toString();
            int dot = sourceName.lastIndexOf('.');
            String baseName = dot > 0 ? sourceName.substring(0, dot) : sourceName;
            Path target = source.resolveSibling(baseName + ".mp4");
            Files.move(temporary, target, StandardCopyOption.REPLACE_EXISTING);
            if (!target.equals(source)) Files.deleteIfExists(source);
            return target;
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new IOException("视频处理被中断，请重试", exception);
        } finally {
            if (temporary != null) Files.deleteIfExists(temporary);
            if (acquired) transcodeSlots.release();
        }
    }

    private String run(Duration timeout, String... command) throws IOException {
        Process process;
        try {
            process = new ProcessBuilder(command).redirectErrorStream(true).start();
        } catch (IOException exception) {
            throw new IOException("服务器视频处理组件不可用，请联系管理员", exception);
        }
        try {
            if (!process.waitFor(timeout.toMillis(), TimeUnit.MILLISECONDS)) {
                process.destroyForcibly();
                throw new IOException("视频处理超时，请压缩视频后重试");
            }
            String output = new String(process.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
            if (process.exitValue() != 0) {
                throw new IOException(output.isBlank() ? "视频文件无法解码" : "视频文件处理失败：" + output.trim());
            }
            return output;
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new IOException("视频处理被中断，请重试", exception);
        }
    }

    /**
     * Prefer the project-local binaries installed under backend/tools/ffmpeg.
     * Deployments can still override either command with an environment variable,
     * and PATH remains the final fallback.
     */
    private String mediaToolCommand(String configured, String tool) {
        String value = configured == null || configured.isBlank() ? tool : configured.trim();
        if (!value.equalsIgnoreCase(tool)) return value;

        String os = System.getProperty("os.name", "").toLowerCase(Locale.ROOT);
        String arch = System.getProperty("os.arch", "").toLowerCase(Locale.ROOT);
        String platform = os.contains("win") ? "win32" : os.contains("mac") ? "darwin" : "linux";
        String cpu = arch.contains("aarch64") || arch.contains("arm64") ? "arm64" : "x64";
        String packageOwner = tool.equals("ffprobe") ? "@ffprobe-installer" : "@ffmpeg-installer";
        String executable = tool + (platform.equals("win32") ? ".exe" : "");
        String relative = Paths.get("tools", "ffmpeg", "node_modules", packageOwner,
                platform + "-" + cpu, executable).toString();
        Path workingDirectory = Paths.get("").toAbsolutePath().normalize();
        Path[] candidates = {
                workingDirectory.resolve(relative),
                workingDirectory.resolve("backend").resolve(relative)
        };
        for (Path candidate : candidates) {
            if (Files.isRegularFile(candidate)) return candidate.toString();
        }
        return value;
    }
}
