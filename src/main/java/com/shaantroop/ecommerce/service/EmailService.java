package com.shaantroop.ecommerce.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

@Service
public class EmailService {

    private static final Logger log = LoggerFactory.getLogger(EmailService.class);
    private final RestClient restClient = RestClient.create();

    @Value("${app.brevo.api-key:}")
    private String brevoApiKey;

    @Value("${app.brevo.sender-email:}")
    private String senderEmail;

    @Value("${app.brevo.sender-name:Shaant Roop}")
    private String senderName;

    @Value("${app.frontend-url:https://shaant-roop.vercel.app}")
    private String frontendUrl;

    public void sendPasswordResetEmail(String toEmail, String token) {
        String baseUrl = frontendUrl.split(",")[0].trim().replaceAll("/+$", "");
        String resetLink = baseUrl + "/reset-password?token=" + token;

        String html = """
                <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #222;">
                    <h2>Password Reset Request</h2>
                    <p>Hello,</p>
                    <p>Click the button below to reset your Shaant Roop password. This link is valid for <strong>15 minutes</strong>.</p>
                    <p style="margin: 24px 0;">
                        <a href="%s" style="background-color: #111; color: #fff; padding: 12px 20px; text-decoration: none; border-radius: 6px;">
                            Reset Password
                        </a>
                    </p>
                    <p>Or paste this link into your browser:<br>%s</p>
                    <p>If you did not request this, you can safely ignore this email.</p>
                </div>
                """
                .formatted(resetLink, resetLink);

        sendEmail(toEmail, "Shaant Roop - Password Reset Request", html);
    }

    public void sendOrderConfirmationEmail(String toEmail, String customerName, String orderNumber,
            BigDecimal totalAmount) {
        String safeName = (customerName != null && !customerName.isBlank()) ? customerName : "Customer";

        String html = """
                <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #222;">
                    <h2>Order Confirmed</h2>
                    <p>Hi %s,</p>
                    <p>Thank you for shopping with <strong>Shaant Roop</strong>. Your payment has been received and your order is confirmed.</p>
                    <p>
                        <strong>Order ID:</strong> %s<br>
                        <strong>Amount Paid:</strong> &#8377;%s
                    </p>
                    <p>We will start preparing your order shortly.</p>
                </div>
                """
                .formatted(safeName, orderNumber, totalAmount.toPlainString());

        try {
            sendEmail(toEmail, "Shaant Roop - Order Confirmed (#" + orderNumber + ")", html);
        } catch (Exception e) {
            // Never fail or roll back a paid order if the email API has a temporary hiccup
            log.error("Failed to send order confirmation email for order {} to {}", orderNumber, toEmail, e);
        }
    }

    private void sendEmail(String toEmail, String subject, String htmlContent) {
        if (brevoApiKey == null || brevoApiKey.isBlank() || senderEmail == null || senderEmail.isBlank()) {
            log.warn("Brevo credentials not configured. Skipping email '{}' to {}", subject, toEmail);
            return;
        }

        Map<String, Object> body = Map.of(
                "sender", Map.of("name", senderName, "email", senderEmail),
                "to", List.of(Map.of("email", toEmail)),
                "subject", subject,
                "htmlContent", htmlContent);

        restClient.post()
                .uri("https://api.brevo.com/v3/smtp/email")
                .header("api-key", brevoApiKey)
                .contentType(MediaType.APPLICATION_JSON)
                .accept(MediaType.APPLICATION_JSON)
                .body(body)
                .retrieve()
                .toBodilessEntity();
    }
}