package com.shaantroop.ecommerce.controller;

import com.shaantroop.ecommerce.service.CloudinaryService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@RestController
@RequestMapping("/api/upload")
public class FileUploadController {

    private static final Set<String> ALLOWED_MIME_TYPES = Set.of(
            "image/jpeg",
            "image/png",
            "image/webp");

    private static final Set<String> ALLOWED_EXTENSIONS = Set.of(
            ".jpg", ".jpeg", ".png", ".webp");

    private final CloudinaryService cloudinaryService;
    private final Path fileStorageLocation = Paths.get("uploads").toAbsolutePath().normalize();

    public FileUploadController(CloudinaryService cloudinaryService) {
        this.cloudinaryService = cloudinaryService;
        try {
            Files.createDirectories(this.fileStorageLocation);
        } catch (Exception ex) {
            throw new RuntimeException(
                    "Could not create the directory where the uploaded files will be stored.", ex);
        }
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Map<String, String>> uploadFile(@RequestParam("file") MultipartFile file) {
        try {
            if (file.isEmpty()) {
                return ResponseEntity.badRequest().body(
                        Map.of("error", "Uploaded file is empty."));
            }

            // 1. Validate MIME type
            String rawContentType = file.getContentType();
            String contentType = rawContentType != null ? rawContentType.toLowerCase(Locale.ROOT) : "";
            if (!ALLOWED_MIME_TYPES.contains(contentType)) {
                return ResponseEntity.badRequest().body(
                        Map.of("error", "Invalid file type. Only JPEG, PNG, and WebP images are allowed."));
            }

            // 2. Validate file extension against strict allowlist
            String originalFileName = file.getOriginalFilename();
            String fileExtension = "";
            if (originalFileName != null && originalFileName.contains(".")) {
                fileExtension = originalFileName
                        .substring(originalFileName.lastIndexOf("."))
                        .toLowerCase(Locale.ROOT);
            }

            if (!ALLOWED_EXTENSIONS.contains(fileExtension)) {
                return ResponseEntity.badRequest().body(
                        Map.of("error", "Invalid file extension. Only .jpg, .jpeg, .png, and .webp are allowed."));
            }

            // 3. Validate actual file magic bytes against declared MIME type
            byte[] fileBytes = file.getBytes();
            if (!hasValidImageSignature(fileBytes, contentType)) {
                return ResponseEntity.badRequest().body(
                        Map.of("error", "File contents do not match the declared image format."));
            }

            // 4. Upload to Cloudinary if configured (Production)
            if (cloudinaryService.isEnabled()) {
                String secureUrl = cloudinaryService.uploadProductImage(file);
                return ResponseEntity.ok(Map.of("imageUrl", secureUrl));
            }

            // 5. Local disk fallback (Development without Cloudinary keys)
            String safeExtension = switch (contentType) {
                case "image/jpeg" -> ".jpg";
                case "image/png"  -> ".png";
                case "image/webp" -> ".webp";
                default           -> "";
            };

            String uniqueFileName = UUID.randomUUID() + safeExtension;
            Path targetLocation = this.fileStorageLocation.resolve(uniqueFileName).normalize();

            if (!targetLocation.startsWith(this.fileStorageLocation)) {
                return ResponseEntity.badRequest().body(
                        Map.of("error", "Invalid file path."));
            }

            Files.write(targetLocation, fileBytes);

            Map<String, String> response = new HashMap<>();
            response.put("imageUrl", "/uploads/" + uniqueFileName);
            return ResponseEntity.ok(response);
        } catch (Exception ex) {
            return ResponseEntity.internalServerError().body(
                    Map.of("error", "Failed to upload image."));
        }
    }

    private boolean hasValidImageSignature(byte[] bytes, String contentType) {
        if (bytes == null || bytes.length < 12) {
            return false;
        }
        return switch (contentType) {
            case "image/jpeg" ->
                (bytes[0] & 0xFF) == 0xFF
                        && (bytes[1] & 0xFF) == 0xD8
                        && (bytes[2] & 0xFF) == 0xFF;
            case "image/png" ->
                (bytes[0] & 0xFF) == 0x89
                        && bytes[1] == 0x50
                        && bytes[2] == 0x4E
                        && bytes[3] == 0x47
                        && bytes[4] == 0x0D
                        && bytes[5] == 0x0A
                        && bytes[6] == 0x1A
                        && bytes[7] == 0x0A;
            case "image/webp" ->
                bytes[0] == 'R' && bytes[1] == 'I' && bytes[2] == 'F' && bytes[3] == 'F'
                        && bytes[8] == 'W' && bytes[9] == 'E' && bytes[10] == 'B' && bytes[11] == 'P';
            default -> false;
        };
    }
}