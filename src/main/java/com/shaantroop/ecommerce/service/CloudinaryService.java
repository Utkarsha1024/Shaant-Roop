package com.shaantroop.ecommerce.service;

import com.cloudinary.Cloudinary;
import com.cloudinary.utils.ObjectUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Service
public class CloudinaryService {

    private static final Logger log = LoggerFactory.getLogger(CloudinaryService.class);
    private static final String PRODUCT_FOLDER = "shaantroop/products";

    private final Cloudinary cloudinary;

    public CloudinaryService(
            @Value("${app.cloudinary.cloud-name:}") String cloudName,
            @Value("${app.cloudinary.api-key:}") String apiKey,
            @Value("${app.cloudinary.api-secret:}") String apiSecret) {

        if (!cloudName.isBlank() && !apiKey.isBlank() && !apiSecret.isBlank()) {
            this.cloudinary = new Cloudinary(ObjectUtils.asMap(
                    "cloud_name", cloudName.trim(),
                    "api_key", apiKey.trim(),
                    "api_secret", apiSecret.trim(),
                    "secure", true));
            log.info("Cloudinary image storage enabled (cloud: {})", cloudName.trim());
        } else {
            this.cloudinary = null;
            log.info("Cloudinary credentials not set — using local /uploads storage");
        }
    }

    public boolean isEnabled() {
        return cloudinary != null;
    }

    public String uploadProductImage(MultipartFile file) throws IOException {
        Map<?, ?> result = cloudinary.uploader().upload(
                file.getBytes(),
                ObjectUtils.asMap(
                        "folder", PRODUCT_FOLDER,
                        "resource_type", "image",
                        "allowed_formats", List.of("jpg", "jpeg", "png", "webp"),
                        "unique_filename", true,
                        "overwrite", false));
        return String.valueOf(result.get("secure_url"));
    }

    public int cleanupOrphanedImages(Set<String> activeUrls) {
        if (cloudinary == null) {
            return 0;
        }

        int deletedCount = 0;
        try {
            Map<?, ?> response = cloudinary.api().resources(ObjectUtils.asMap(
                    "type", "upload",
                    "prefix", PRODUCT_FOLDER + "/",
                    "max_results", 500));

            Object rawResources = response.get("resources");
            if (!(rawResources instanceof List<?> resources)) {
                return 0;
            }

            for (Object item : resources) {
                if (!(item instanceof Map<?, ?> resource))
                    continue;
                String publicId = String.valueOf(resource.get("public_id"));
                String secureUrl = String.valueOf(resource.get("secure_url"));

                boolean inUse = activeUrls.contains(secureUrl)
                        || activeUrls.stream().anyMatch(url -> url.contains(publicId));

                if (!inUse) {
                    cloudinary.uploader().destroy(publicId, ObjectUtils.emptyMap());
                    deletedCount++;
                }
            }
        } catch (Exception ex) {
            log.warn("Cloudinary orphan cleanup failed: {}", ex.getMessage());
        }

        return deletedCount;
    }
}