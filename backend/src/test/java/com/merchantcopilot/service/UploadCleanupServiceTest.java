package com.merchantcopilot.service;

import com.merchantcopilot.persistence.MessageMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.time.Duration;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class UploadCleanupServiceTest {

    @TempDir
    Path uploadDir;

    private final MessageMapper messageMapper = mock(MessageMapper.class);

    @Test
    void removesOldUnreferencedFilesButKeepsReferencedAndFreshOnes() throws IOException {
        String referencedId = UUID.randomUUID().toString();
        String orphanId = UUID.randomUUID().toString();
        String freshId = UUID.randomUUID().toString();

        Path referencedImage = write(referencedId + ".png", "img");
        Path referencedMeta = write(referencedId + ".json", "{}");
        Path orphanImage = write(orphanId + ".png", "img");
        Path orphanMeta = write(orphanId + ".json", "{}");
        Path orphanText = write(orphanId + ".txt", "text");
        Path freshImage = write(freshId + ".png", "img");

        markOld(referencedImage, referencedMeta, orphanImage, orphanMeta, orphanText);
        when(messageMapper.findAttachmentJson()).thenReturn(List.of(
                "[{\"id\":\"" + referencedId + "\",\"url\":\"/api/files/" + referencedId
                        + "\",\"name\":\"a.png\",\"contentType\":\"image/png\",\"size\":3,\"kind\":\"image\"}]"));

        UploadCleanupService service = new UploadCleanupService(messageMapper, uploadDir.toString(), true, 60);

        assertThat(service.cleanup()).isEqualTo(3);

        assertThat(referencedImage).exists();
        assertThat(referencedMeta).exists();
        assertThat(orphanImage).doesNotExist();
        assertThat(orphanMeta).doesNotExist();
        assertThat(orphanText).doesNotExist();
        // 刚上传、尚未随消息入库的文件在保护期内不删除
        assertThat(freshImage).exists();
    }

    @Test
    void ignoresUnknownFilesAndUnreadableMetadata() throws IOException {
        Path other = write("README.txt", "keep me");
        Path noMetaImage = write(UUID.randomUUID().toString() + ".png", "img");
        markOld(other, noMetaImage);
        when(messageMapper.findAttachmentJson()).thenReturn(List.of("{not-json"));

        UploadCleanupService service = new UploadCleanupService(messageMapper, uploadDir.toString(), true, 60);

        assertThat(service.cleanup()).isEqualTo(1);
        assertThat(other).exists();
        assertThat(noMetaImage).doesNotExist();
    }

    private Path write(String name, String content) throws IOException {
        return Files.writeString(uploadDir.resolve(name), content);
    }

    private static void markOld(Path... files) throws IOException {
        FileTime old = FileTime.fromMillis(System.currentTimeMillis() - Duration.ofHours(2).toMillis());
        for (Path file : files) {
            Files.setLastModifiedTime(file, old);
        }
    }
}
