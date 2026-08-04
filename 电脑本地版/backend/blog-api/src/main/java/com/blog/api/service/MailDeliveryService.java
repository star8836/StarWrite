package com.blog.api.service;

import com.blog.common.exception.BlogException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;

/**
 * Mail delivery boundary.
 *
 * <p>Local development may use the explicit {@code console} mode. Production
 * must use {@code smtp}; a missing SMTP configuration fails visibly and never
 * pretends that a message was sent.</p>
 */
@Service
public class MailDeliveryService {
    private static final Logger log = LoggerFactory.getLogger(MailDeliveryService.class);

    private final ObjectProvider<JavaMailSender> mailSenderProvider;

    @Value("${app.email.delivery-mode:console}")
    private String deliveryMode;
    @Value("${app.email.from:}")
    private String from;

    public MailDeliveryService(ObjectProvider<JavaMailSender> mailSenderProvider) {
        this.mailSenderProvider = mailSenderProvider;
    }

    public DeliveryResult sendVerificationCode(String email, String code, String purposeLabel, int expiresMinutes) {
        if ("console".equalsIgnoreCase(deliveryMode)) {
            log.info("LOCAL_EMAIL_CODE purpose={} recipient={} code={}",
                    purposeLabel, mask(email), code);
            return new DeliveryResult(true, code);
        }
        if (!"smtp".equalsIgnoreCase(deliveryMode)) {
            throw new BlogException(503, "邮件服务配置无效，请联系管理员");
        }
        JavaMailSender sender = mailSenderProvider.getIfAvailable();
        if (sender == null || from == null || from.isBlank()) {
            throw new BlogException(503, "邮件服务尚未配置，请联系管理员");
        }
        try {
            SimpleMailMessage message = new SimpleMailMessage();
            message.setFrom(from);
            message.setTo(email);
            message.setSubject("StarWrite " + purposeLabel + "验证码");
            message.setText("""
                    您正在进行%s。

                    验证码：%s

                    验证码 %d 分钟内有效，仅可使用一次。请勿向任何人泄露。
                    如果不是您本人操作，请忽略本邮件。
                    """.formatted(purposeLabel, code, expiresMinutes));
            sender.send(message);
            return new DeliveryResult(true, null);
        } catch (Exception exception) {
            log.warn("SMTP delivery failed for {}: {}", mask(email), exception.getClass().getSimpleName());
            throw new BlogException(503, "验证码邮件发送失败，请稍后重试");
        }
    }

    public boolean isConsoleMode() {
        return "console".equalsIgnoreCase(deliveryMode);
    }

    public static String mask(String email) {
        if (email == null || !email.contains("@")) return "未绑定邮箱";
        String[] parts = email.split("@", 2);
        String local = parts[0];
        String visible = local.length() <= 2 ? local.substring(0, 1) : local.substring(0, 2);
        return visible + "***@" + parts[1];
    }

    public record DeliveryResult(boolean delivered, String developmentCode) {}
}
