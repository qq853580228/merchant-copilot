package com.merchantcopilot.rag.service.impl;

import com.merchantcopilot.config.AiProperties;
import com.merchantcopilot.observability.ChatMetrics;
import com.merchantcopilot.rag.client.EmbeddingClient;
import com.merchantcopilot.rag.client.VectorStoreClient;
import com.merchantcopilot.rag.dto.RagDocumentInfo;
import com.merchantcopilot.rag.entity.RagChunk;
import com.merchantcopilot.rag.entity.RagDocument;
import com.merchantcopilot.rag.repository.mapper.RagChunkMapper;
import com.merchantcopilot.rag.repository.mapper.RagDocumentMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** T2.3 文档列表与删除（软删 + Qdrant 删点）；T2.5 租户隔离 */
@ExtendWith(MockitoExtension.class)
class RagServiceTest {

    @Mock
    private RagDocumentMapper documentMapper;
    @Mock
    private RagChunkMapper chunkMapper;
    @Mock
    private EmbeddingClient embeddingClient;
    @Mock
    private VectorStoreClient vectorStoreClient;
    @Mock
    private ChatMetrics chatMetrics;
    private RagServiceImpl ragService;

    /** AiProperties 用真实实例（构造器内即取 getRag()，@InjectMocks 传 null 会 NPE） */
    @BeforeEach
    void setUp() {
        ragService = new RagServiceImpl(documentMapper, chunkMapper, embeddingClient,
                vectorStoreClient, new AiProperties(), chatMetrics);
    }

    private static RagDocument doc(long id, String sourcePath) {
        RagDocument document = new RagDocument();
        document.setId(id);
        document.setSourcePath(sourcePath);
        document.setCreateTime(LocalDateTime.of(2026, 12, 18, 10, 0));
        return document;
    }

    @Test
    void listDocuments_mapsEntitiesToInfoList() {
        when(documentMapper.selectAll(1L)).thenReturn(List.of(doc(2, "b.md"), doc(1, "a.txt")));

        List<RagDocumentInfo> result = ragService.listDocuments(1L);

        assertThat(result).hasSize(2);
        assertThat(result.get(0).documentId()).isEqualTo(2L);
        assertThat(result.get(0).sourcePath()).isEqualTo("b.md");
        assertThat(result.get(0).createTime()).isEqualTo(LocalDateTime.of(2026, 12, 18, 10, 0));
        assertThat(result.get(1).sourcePath()).isEqualTo("a.txt");
    }

    @Test
    void getDocumentContent_dedupesOverlapAndNullWhenMissing() {
        when(documentMapper.selectById(99L, 1L)).thenReturn(null);
        assertThat(ragService.getDocumentContent(1L, 99L)).isNull();

        RagChunk first = new RagChunk();
        first.setContent("你好世界");
        RagChunk second = new RagChunk();
        second.setContent("世界这是第二段");
        when(documentMapper.selectById(7L, 1L)).thenReturn(doc(7, "a.txt"));
        when(chunkMapper.selectByDocumentId(7L)).thenReturn(List.of(first, second));

        Map<String, String> result = ragService.getDocumentContent(1L, 7L);

        assertThat(result.get("sourcePath")).isEqualTo("a.txt");
        assertThat(result.get("content")).isEqualTo("你好世界这是第二段");
    }

    @Test
    void deleteDocument_softDeletesAndDeletesVectorPoints() {
        when(documentMapper.selectById(42L, 1L)).thenReturn(doc(42, "a.txt"));

        ragService.deleteDocument(1L, 42L);

        verify(chunkMapper).softDeleteByDocumentId(42L);
        verify(documentMapper).softDeleteById(42L, 1L);
        verify(vectorStoreClient).deleteByDocumentId(42L);
    }

    /** T2.5：文档属商户 1，商户 2 删除为 no-op，不动 Qdrant */
    @Test
    void deleteDocument_crossTenant_noOp() {
        ragService.deleteDocument(2L, 42L);

        verify(documentMapper).selectById(42L, 2L);
        verify(vectorStoreClient, never()).deleteByDocumentId(42L);
    }
}
