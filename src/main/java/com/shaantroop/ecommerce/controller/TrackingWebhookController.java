package com.shaantroop.ecommerce.controller;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.shaantroop.ecommerce.enums.OrderStatus;
import com.shaantroop.ecommerce.model.Order;
import com.shaantroop.ecommerce.repository.OrderRepository;
import com.shaantroop.ecommerce.service.OrderService;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

@RestController
@RequestMapping("/api/webhooks")
@RequiredArgsConstructor
public class TrackingWebhookController {

    private static final Logger log = LoggerFactory.getLogger(TrackingWebhookController.class);

    private final OrderRepository orderRepository;
    private final OrderService orderService;
    private final ObjectMapper objectMapper;

    @Value("${app.nimbuspost.webhook-secret:}")
    private String webhookSecret;

    @PostMapping("/nimbuspost")
    public ResponseEntity<?> handleNimbusPostWebhook(
            @RequestHeader(value = "x-nimbus-signature", required = false) String signature,
            @RequestHeader(value = "x-nimbus-event", required = false) String eventType,
            @RequestBody byte[] rawBody) {

        if (!isValidSignature(rawBody, signature)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("message", "Invalid webhook signature"));
        }

        if ("order.created".equalsIgnoreCase(eventType)) {
            return ResponseEntity.ok(Map.of("message", "Ignored order.created"));
        }

        Map<String, Object> payload;
        try {
            payload = objectMapper.readValue(rawBody, new TypeReference<>() {
            });
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("message", "Invalid JSON payload"));
        }

        String awb = str(payload.get("awb_number"));
        String statusCode = str(payload.get("status_code")).toUpperCase(Locale.ROOT);
        String status = str(payload.get("status")).toLowerCase(Locale.ROOT);

        if (awb.isEmpty()) {
            return ResponseEntity.ok(Map.of("message", "No AWB in event"));
        }

        // Also returns 200 OK for NimbusPost's test event (TEST123456789)
        Optional<Order> orderOpt = orderRepository.findByAwbNumber(awb);
        if (orderOpt.isEmpty()) {
            return ResponseEntity.ok(Map.of("message", "No matching order for AWB"));
        }

        Order order = orderOpt.get();
        OrderStatus current = order.getStatus();

        // Never overwrite finalized orders
        if (current == OrderStatus.DELIVERED
                || current == OrderStatus.DELIVERY_FAILED
                || current == OrderStatus.CANCELLED) {
            return ResponseEntity.ok(Map.of("message", "Order already finalized"));
        }

        Optional<OrderStatus> mapped = mapB2CStatus(statusCode, status);
        if (mapped.isEmpty()) {
            log.info("NimbusPost webhook ignored/unmapped for AWB {}: status_code='{}', status='{}'",
                    awb, statusCode, status);
            return ResponseEntity.ok(Map.of("message", "No status transition required"));
        }

        OrderStatus target = mapped.get();

        // Prevent delayed transit scans from downgrading an out-for-delivery order
        if (current == OrderStatus.OUT_FOR_DELIVERY && target == OrderStatus.SHIPPED) {
            return ResponseEntity.ok(Map.of("message", "Skipped out-of-order transit scan"));
        }

        if (current != target) {
            orderService.updateOrderStatus(order.getId(), target);
        }

        return ResponseEntity.ok(Map.of("message", "Processed"));
    }

    private Optional<OrderStatus> mapB2CStatus(String code, String status) {
        // 1. Pre-pickup & unmapped states -> keep PROCESSING
        if ("UNK".equals(code) || "unknown".equals(status)
                || "PP".equals(code) || "PF".equals(code) || "PEX".equals(code)
                || (code.isEmpty() && status.isEmpty())
                || "booked".equals(status)
                || "pickup pending".equals(status)
                || "pending pickup".equals(status)
                || "pickup failed".equals(status)
                || "pickup exception".equals(status)) {
            return Optional.empty();
        }

        // 2. Picked up / moving in transit -> SHIPPED
        if ("PKD".equals(code) || "IT".equals(code) || "RAD".equals(code)
                || "picked".equals(status)
                || "pickup completed".equals(status)
                || "shipped".equals(status)
                || "in transit".equals(status)
                || "rad".equals(status)) {
            return Optional.of(OrderStatus.SHIPPED);
        }

        // 3. Out for delivery -> OUT_FOR_DELIVERY
        if ("OFD".equals(code) || "out for delivery".equals(status)) {
            return Optional.of(OrderStatus.OUT_FOR_DELIVERY);
        }

        // 4. Delivered -> DELIVERED
        if ("DL".equals(code) || "delivered".equals(status)) {
            return Optional.of(OrderStatus.DELIVERED);
        }

        // 5. Failed delivery / NDR / RTO / Damaged / Lost -> DELIVERY_FAILED
        if ("EX".equals(code) || "DG".equals(code) || "LT".equals(code)
                || code.startsWith("RT")
                || "exception".equals(status)
                || "failed".equals(status)
                || "damaged".equals(status)
                || "lost".equals(status)
                || status.startsWith("rto")) {
            return Optional.of(OrderStatus.DELIVERY_FAILED);
        }

        // 6. Cancelled -> CANCELLED
        if ("CAN".equals(code) || "cancelled".equals(status)) {
            return Optional.of(OrderStatus.CANCELLED);
        }

        return Optional.empty();
    }

    private boolean isValidSignature(byte[] rawBody, String signatureHeader) {
        if (webhookSecret == null || webhookSecret.isBlank() || signatureHeader == null) {
            return false;
        }
        String normalized = signatureHeader.trim().toLowerCase(Locale.ROOT);
        if (!normalized.startsWith("sha256=")) {
            return false;
        }
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(webhookSecret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            String expected = "sha256=" + HexFormat.of().formatHex(mac.doFinal(rawBody));
            return MessageDigest.isEqual(
                    expected.getBytes(StandardCharsets.UTF_8),
                    normalized.getBytes(StandardCharsets.UTF_8));
        } catch (Exception e) {
            return false;
        }
    }

    private String str(Object val) {
        return val == null ? "" : val.toString().trim();
    }
}