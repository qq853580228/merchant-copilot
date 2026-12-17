package com.merchantcopilot.controller;

import com.merchantcopilot.dto.MessageAttachment;
import com.merchantcopilot.service.DocumentPreviewService;
import com.merchantcopilot.service.FileStorageService;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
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
    private final DocumentPreviewService documentPreviewService;

    public FileUploadController(FileStorageService fileStorageService,
            DocumentPreviewService documentPreviewService) {
        this.fileStorageService = fileStorageService;
        this.documentPreviewService = documentPreviewService;
    }

    /** 通用附件上传：图片、PDF、Word、Excel、CSV */
    @PostMapping(path = "/files", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAuthority('ai_conversation')")
    public MessageAttachment uploadFile(@RequestParam("file") MultipartFile file) {
        return fileStorageService.store(file);
    }

    /** 兼容旧版图片上传入口 */
    @PostMapping(path = "/images", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAuthority('ai_conversation')")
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

    /**
     * 文档预览：返回服务端提取的纯文本（与模型读取的内容一致），
     * 供前端在对话侧边 aside 内联预览，替代直接下载。图片与无文本内容返回 404。
     */
    @GetMapping("/{id}/text")
    public ResponseEntity<String> previewText(@PathVariable String id) {
        String text = fileStorageService.loadText(id).orElse(null);
        if (text == null) {
            return ResponseEntity.notFound().build();
        }
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType("text/plain;charset=UTF-8"))
                .cacheControl(CacheControl.maxAge(Duration.ofDays(7)).cachePublic())
                .body(text);
    }

    /**
     * 文档预览：office 文档经 LibreOffice 转成 PDF 返回（按附件缓存），
     * 前端用 react-pdf 统一渲染 Word/Excel。未安装 LibreOffice 返回 503，前端降级处理。
     */
    @GetMapping("/{id}/preview")
    public ResponseEntity<byte[]> previewPdf(@PathVariable String id) {
        DocumentPreviewService.Preview result = documentPreviewService.preview(id);
        return switch (result.status()) {
            case OK -> ResponseEntity.ok()
                    .contentType(MediaType.APPLICATION_PDF)
                    .cacheControl(CacheControl.maxAge(Duration.ofDays(7)).cachePublic())
                    .body(result.pdf());
            case UNAVAILABLE -> ResponseEntity.status(503)
                    .contentType(MediaType.TEXT_PLAIN)
                    .body("文档转换服务不可用".getBytes(StandardCharsets.UTF_8));
            case FAILED -> ResponseEntity.status(500)
                    .contentType(MediaType.TEXT_PLAIN)
                    .body("文档转换失败".getBytes(StandardCharsets.UTF_8));
            case NOT_FOUND -> ResponseEntity.notFound().build();
        };
    }
}
