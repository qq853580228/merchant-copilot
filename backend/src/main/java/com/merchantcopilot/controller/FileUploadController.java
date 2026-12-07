package com.merchantcopilot.controller;

import com.merchantcopilot.dto.MessageAttachment;
import com.merchantcopilot.service.FileStorageService;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.nio.charset.StandardCharsets;
import java.time.Duration;

@RestController
@RequestMapping("/api/uploads")
public class FileUploadController {

    private final FileStorageService fileStorageService;

    public FileUploadController(FileStorageService fileStorageService) {
        this.fileStorageService = fileStorageService;
    }

    /** 通用附件上传：图片、PDF、Word、Excel、CSV */
    @PostMapping(path = "/files", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public MessageAttachment uploadFile(@RequestParam("file") MultipartFile file) {
        return fileStorageService.store(file);
    }

    /** 兼容旧版图片上传入口 */
    @PostMapping(path = "/images", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public MessageAttachment uploadImage(@RequestParam("file") MultipartFile file) {
        return fileStorageService.store(file);
    }

    @GetMapping("/{id}")
    public ResponseEntity<ByteArrayResource> download(@PathVariable String id) {
        FileStorageService.StoredFile file = fileStorageService.load(id).orElse(null);
        if (file == null) {
            return ResponseEntity.notFound().build();
        }
        ResponseEntity.BodyBuilder builder = ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(file.contentType()))
                .cacheControl(CacheControl.maxAge(Duration.ofDays(7)).cachePublic());
        if (MessageAttachment.KIND_DOCUMENT.equals(file.kind())) {
            builder.header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment()
                    .filename(file.fileName(), StandardCharsets.UTF_8)
                    .build()
                    .toString());
        }
        return builder.body(new ByteArrayResource(file.data()));
    }
}
