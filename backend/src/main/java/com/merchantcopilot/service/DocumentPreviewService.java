package com.merchantcopilot.service;

import com.merchantcopilot.dto.MessageAttachment;
import jakarta.annotation.PreDestroy;
import org.jodconverter.core.document.DefaultDocumentFormatRegistry;
import org.jodconverter.core.office.OfficeException;
import org.jodconverter.local.JodConverter;
import org.jodconverter.local.office.LocalOfficeManager;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 文档转 PDF 预览：docx/xlsx 等经 LibreOffice（jodconverter）转成 PDF 并按附件缓存，
 * 前端用 react-pdf 统一渲染，排版由 LibreOffice 还原，避免前端 CSS 猜测 Word 样式。
 * <p>
 * 服务器未安装 LibreOffice 时转换不可用（UNAVAILABLE），由前端降级到本地转换；
 * 转换结果缓存为 {uuid}.preview.pdf，随附件清理逻辑一并回收。
 */
@Service
public class DocumentPreviewService {

    private static final Logger log = LoggerFactory.getLogger(DocumentPreviewService.class);

    public enum Status {
        /** 转换成功或缓存命中 */
        OK,
        /** 附件不存在或不是可预览的文档 */
        NOT_FOUND,
        /** LibreOffice 未安装/未配置，前端应降级 */
        UNAVAILABLE,
        /** 转换执行失败（文件损坏、超时等） */
        FAILED
    }

    public record Preview(Status status, byte[] pdf) {
    }

    private final FileStorageService fileStorageService;
    private final boolean enabled;
    private final String officeHome;

    private final Object officeLock = new Object();
    private volatile LocalOfficeManager officeManager;
    /** LibreOffice 缺失属持久状态，标记后不再反复尝试启动进程 */
    private volatile boolean officeUnavailable;
    /** 按附件 id 串行化转换，避免同一文件并发重复转换 */
    private final ConcurrentHashMap<String, Object> idLocks = new ConcurrentHashMap<>();

    public DocumentPreviewService(
            FileStorageService fileStorageService,
            @Value("${app.preview.enabled:true}") boolean enabled,
            @Value("${app.preview.office-home:}") String officeHome) {
        this.fileStorageService = fileStorageService;
        this.enabled = enabled;
        this.officeHome = officeHome == null ? "" : officeHome.trim();
    }

    /** 返回文档的 PDF 预览；缓存命中直接读取，否则经 LibreOffice 转换后落盘 */
    public Preview preview(String id) {
        if (!enabled) {
            return new Preview(Status.UNAVAILABLE, null);
        }
        Optional<Path> cache = fileStorageService.previewCacheFile(id);
        if (cache.isEmpty()) {
            // 原文件可能已删除但缓存仍在：仍可直接提供缓存
            Optional<Path> orphanCache = resolveOrphanCache(id);
            if (orphanCache.isPresent() && Files.isRegularFile(orphanCache.get())) {
                return readCache(orphanCache.get());
            }
            return new Preview(Status.NOT_FOUND, null);
        }
        Path cachePath = cache.get();
        synchronized (idLocks.computeIfAbsent(id, key -> new Object())) {
            if (Files.isRegularFile(cachePath)) {
                return readCache(cachePath);
            }
            FileStorageService.StoredFile file = fileStorageService.load(id).orElse(null);
            if (file == null) {
                return new Preview(Status.NOT_FOUND, null);
            }
            if (!MessageAttachment.KIND_DOCUMENT.equals(file.kind())) {
                return new Preview(Status.NOT_FOUND, null);
            }
            // PDF 原样返回，端点语义为「以 PDF 形式预览」
            if ("application/pdf".equals(file.contentType())) {
                return new Preview(Status.OK, file.data());
            }
            return convert(id, file.data(), cachePath);
        }
    }

    private Preview convert(String id, byte[] source, Path cachePath) {
        LocalOfficeManager manager = ensureOfficeManager();
        if (manager == null) {
            return new Preview(Status.UNAVAILABLE, null);
        }
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        try (InputStream input = new ByteArrayInputStream(source)) {
            JodConverter.convert(input)
                    .to(output)
                    .as(DefaultDocumentFormatRegistry.PDF)
                    .execute();
            byte[] pdf = output.toByteArray();
            if (pdf.length == 0) {
                return new Preview(Status.FAILED, null);
            }
            Files.write(cachePath, pdf);
            return new Preview(Status.OK, pdf);
        } catch (OfficeException | IOException exception) {
            log.warn("文档转 PDF 预览失败 id={}: {}", id, exception.getMessage());
            return new Preview(Status.FAILED, null);
        }
    }

    /** 懒启动 LibreOffice 进程池；未安装时返回 null 并标记不可用 */
    private LocalOfficeManager ensureOfficeManager() {
        if (officeUnavailable) {
            return null;
        }
        synchronized (officeLock) {
            if (officeManager != null) {
                return officeManager;
            }
            try {
                LocalOfficeManager.Builder builder = LocalOfficeManager.builder();
                if (!officeHome.isEmpty()) {
                    builder.officeHome(new File(officeHome));
                }
                LocalOfficeManager manager = builder.build();
                manager.start();
                officeManager = manager;
                log.info("LibreOffice 进程池已启动，文档转 PDF 预览可用");
                return manager;
            } catch (Exception exception) {
                officeUnavailable = true;
                log.warn("LibreOffice 不可用，文档转 PDF 预览降级（可安装后重启服务）: {}",
                        exception.getMessage());
                return null;
            }
        }
    }

    private static Preview readCache(Path cachePath) {
        try {
            return new Preview(Status.OK, Files.readAllBytes(cachePath));
        } catch (IOException exception) {
            log.warn("读取预览缓存失败 {}: {}", cachePath, exception.getMessage());
            return new Preview(Status.FAILED, null);
        }
    }

    /** 缓存文件只认 {uuid}.preview.pdf 形态，防止把任意 id 当路径拼接 */
    private static Optional<Path> resolveOrphanCache(String id) {
        if (id == null || !id.matches("[0-9a-fA-F-]{36}")) {
            return Optional.empty();
        }
        return Optional.of(Path.of(id + ".preview.pdf"));
    }

    @PreDestroy
    void shutdown() {
        synchronized (officeLock) {
            if (officeManager != null) {
                try {
                    officeManager.stop();
                } catch (OfficeException exception) {
                    log.debug("停止 LibreOffice 进程池失败: {}", exception.getMessage());
                }
                officeManager = null;
            }
        }
    }
}
