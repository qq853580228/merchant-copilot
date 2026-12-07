package com.merchantcopilot.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.json.JsonMapper;
import com.merchantcopilot.dto.MessageAttachment;
import com.merchantcopilot.persistence.MessageMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.attribute.FileTime;
import java.time.Duration;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * 定时清理上传目录中的孤儿文件。
 * 消息或会话被删除后，磁盘上的原文件、元数据 JSON、文档提取文本会残留；
 * 这里以数据库中仍被引用的附件 id 为准，删除其余超过 minAge 的文件。
 */
@Service
public class UploadCleanupService {

    private static final Logger log = LoggerFactory.getLogger(UploadCleanupService.class);

    private static final ObjectMapper MAPPER = JsonMapper.builder()
            .findAndAddModules()
            .configure(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, false)
            .build();

    /** 落盘文件名固定为 <uuid>.<ext>，原文件 / 元数据 / 提取文本共用同一个 uuid */
    private static final Pattern STORED_FILE = Pattern.compile("([0-9a-fA-F-]{36})\\.[A-Za-z0-9]+");

    private final MessageMapper messageMapper;
    private final Path root;
    private final boolean enabled;
    private final long minAgeMinutes;

    public UploadCleanupService(MessageMapper messageMapper,
            @Value("${app.upload.dir:./data/uploads}") String directory,
            @Value("${app.upload.cleanup.enabled:true}") boolean enabled,
            @Value("${app.upload.cleanup.min-age-minutes:60}") long minAgeMinutes) {
        this.messageMapper = messageMapper;
        this.root = Paths.get(directory).toAbsolutePath().normalize();
        this.enabled = enabled;
        this.minAgeMinutes = Math.max(minAgeMinutes, 0);
    }

    @Scheduled(cron = "${app.upload.cleanup.cron:0 30 3 * * *}")
    public void scheduledCleanup() {
        if (!enabled) {
            return;
        }
        try {
            int removed = cleanup();
            if (removed > 0) {
                log.info("Upload cleanup removed {} orphan file(s) under {}", removed, root);
            }
        } catch (Exception exception) {
            log.warn("Upload cleanup failed under {}: {}", root, exception.getMessage());
        }
    }

    /** 执行一次清理，返回删除的文件数（同一附件的原文件、元数据、提取文本分别计数） */
    public int cleanup() throws IOException {
        if (!Files.isDirectory(root)) {
            return 0;
        }
        Set<String> referenced = referencedAttachmentIds();
        long cutoff = System.currentTimeMillis() - Duration.ofMinutes(minAgeMinutes).toMillis();
        int removed = 0;
        try (Stream<Path> files = Files.list(root)) {
            for (Path file : files.toList()) {
                if (isOrphan(file, referenced, cutoff)) {
                    try {
                        Files.deleteIfExists(file);
                        removed += 1;
                    } catch (IOException exception) {
                        log.warn("Failed to delete orphan upload file {}: {}", file, exception.getMessage());
                    }
                }
            }
        }
        return removed;
    }

    private boolean isOrphan(Path file, Set<String> referenced, long cutoff) {
        if (!Files.isRegularFile(file)) {
            return false;
        }
        Matcher matcher = STORED_FILE.matcher(file.getFileName().toString());
        // 非本服务生成的文件一律不动，避免误删目录中的其它内容
        if (!matcher.matches() || referenced.contains(matcher.group(1))) {
            return false;
        }
        try {
            FileTime modified = Files.getLastModifiedTime(file);
            return modified.toMillis() < cutoff;
        } catch (IOException exception) {
            return false;
        }
    }

    private Set<String> referencedAttachmentIds() {
        Set<String> ids = new HashSet<>();
        for (String json : messageMapper.findAttachmentJson()) {
            if (json == null || json.isBlank()) {
                continue;
            }
            try {
                List<MessageAttachment> attachments = MAPPER.readValue(json,
                        new TypeReference<List<MessageAttachment>>() {
                        });
                for (MessageAttachment attachment : attachments) {
                    if (attachment != null && attachment.id() != null) {
                        ids.add(attachment.id());
                    }
                }
            } catch (Exception exception) {
                log.debug("Skip unreadable attachment metadata: {}", exception.getMessage());
            }
        }
        return ids;
    }
}
