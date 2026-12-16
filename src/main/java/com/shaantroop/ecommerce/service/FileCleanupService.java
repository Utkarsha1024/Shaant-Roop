package com.shaantroop.ecommerce.service;

import com.shaantroop.ecommerce.repository.ProductRepository;
import org.springframework.stereotype.Service;

import java.io.File;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

@Service
public class FileCleanupService {

    private final ProductRepository productRepository;
    private final CloudinaryService cloudinaryService;
    private final Path uploadDir;

    public FileCleanupService(
            ProductRepository productRepository,
            CloudinaryService cloudinaryService) {
        this.productRepository = productRepository;
        this.cloudinaryService = cloudinaryService;
        this.uploadDir = Paths.get("uploads");
    }

    public int cleanupOrphanedImages() {
        List<String> databaseUrls = productRepository.findAllImageUrls();
        int deletedCount = 0;

        if (cloudinaryService.isEnabled()) {
            deletedCount += cloudinaryService.cleanupOrphanedImages(Set.copyOf(databaseUrls));
        }

        File folder = uploadDir.toFile();
        if (!folder.exists() || !folder.isDirectory()) {
            return deletedCount;
        }

        Set<String> localFilenames = databaseUrls.stream()
                .filter(url -> !url.startsWith("http://") && !url.startsWith("https://"))
                .map(url -> url.substring(url.lastIndexOf("/") + 1))
                .collect(Collectors.toSet());

        File[] files = folder.listFiles();
        if (files == null) {
            return deletedCount;
        }

        for (File file : files) {
            if (file.isFile() && !localFilenames.contains(file.getName())) {
                if (file.delete()) {
                    deletedCount++;
                }
            }
        }

        return deletedCount;
    }
}