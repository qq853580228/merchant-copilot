package com.merchantcopilot.rag.service.impl;

import com.merchantcopilot.config.AiProperties;
import com.merchantcopilot.rag.client.EmbeddingClient;
import com.merchantcopilot.rag.client.VectorStoreClient;
import com.merchantcopilot.rag.dto.RagDocumentInfo;
import com.merchantcopilot.rag.dto.RagSearchResult;
import com.merchantcopilot.rag.dto.VectorHit;
import com.merchantcopilot.rag.entity.RagChunk;
import com.merchantcopilot.rag.entity.RagDocument;
import com.merchantcopilot.rag.repository.mapper.RagChunkMapper;
import com.merchantcopilot.rag.repository.mapper.RagDocumentMapper;
import com.merchantcopilot.rag.service.contract.RagService;
import com.merchantcopilot.rag.util.TextSplitter;
import com.merchantcopilot.security.MerchantContext;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import com.merchantcopilot.observability.ChatMetrics;

@Service
@ConditionalOnProperty(prefix = "app.ai.rag", name = "enabled", havingValue = "true", matchIfMissing = true)
public class RagServiceImpl implements RagService {

    private final RagDocumentMapper documentMapper;
    private final RagChunkMapper chunkMapper;
    private final EmbeddingClient embeddingClient;
    private final VectorStoreClient vectorStoreClient;
    private final AiProperties.Rag config;
    private final ChatMetrics chatMetrics;

    public RagServiceImpl(RagDocumentMapper documentMapper, RagChunkMapper chunkMapper,
                          EmbeddingClient embeddingClient, VectorStoreClient vectorStoreClient,
                          AiProperties properties, ChatMetrics chatMetrics) {
        this.documentMapper = documentMapper;
        this.chunkMapper = chunkMapper;
        this.embeddingClient = embeddingClient;
        this.vectorStoreClient = vectorStoreClient;
        this.config = properties.getRag();
        this.chatMetrics = chatMetrics;
    }

    @Override
    public Long indexDocument(Long merchantId, String sourcePath, String content) {
        RagDocument document = new RagDocument();
        document.setSourcePath(sourcePath);
        document.setMerchantId(merchantId);
        documentMapper.insert(document);

        List<String> pieces = TextSplitter.split(content, config.getChunkSize(), config.getChunkOverlap());
        for (int i = 0; i < pieces.size(); i++) {
            String piece = pieces.get(i);
            RagChunk chunk = new RagChunk();
            chunk.setDocumentId(document.getId());
            chunk.setContent(piece);
            chunk.setChunkIndex(i);
            chunkMapper.insert(chunk);

            float[] vector = embeddingClient.embed(piece);
            vectorStoreClient.upsert(UUID.randomUUID().toString(), vector, Map.of(
                    "document_id", document.getId(),
                    "chunk_id", chunk.getId(),
                    "chunk_index", i,
                    "source_path", sourcePath,
                    "content", piece));
        }
        return document.getId();
    }

    @Override
    public List<RagDocumentInfo> listDocuments(Long merchantId) {
        return documentMapper.selectAll(merchantId).stream()
                .map(d -> new RagDocumentInfo(d.getId(), d.getSourcePath(), d.getCreateTime()))
                .collect(Collectors.toList());
    }

    @Override
    public Map<String, String> getDocumentContent(Long merchantId, Long documentId) {
        RagDocument document = documentMapper.selectById(documentId, merchantId);
        if (document == null) {
            return null;
        }
        List<RagChunk> chunks = chunkMapper.selectByDocumentId(documentId);
        StringBuilder sb = new StringBuilder();
        String prev = null;
        for (RagChunk chunk : chunks) {
            String piece = chunk.getContent();
            if (prev == null) {
                sb.append(piece);
            } else {
                int limit = Math.min(config.getChunkOverlap(), Math.min(prev.length(), piece.length()));
                int k = 0;
                for (int j = limit; j > 0; j--) {
                    if (prev.endsWith(piece.substring(0, j))) {
                        k = j;
                        break;
                    }
                }
                sb.append(piece, k, piece.length());
            }
            prev = piece;
        }
        return Map.of("sourcePath", document.getSourcePath(), "content", sb.toString());
    }

    @Override
    public void deleteDocument(Long merchantId, Long documentId) {
        if (documentMapper.selectById(documentId, merchantId) == null) {
            return;
        }
        chunkMapper.softDeleteByDocumentId(documentId);
        documentMapper.softDeleteById(documentId, merchantId);
        vectorStoreClient.deleteByDocumentId(documentId);
    }

    @Override
    public List<RagSearchResult> search(Long merchantId, String query) {
        float[] queryVector = embeddingClient.embed(query);
        int topK = config.getTopK();
        List<RagSearchResult> candidates = vectorStoreClient.search(queryVector, topK * 3).stream()
                .map(this::toSearchResult)
                .collect(Collectors.toList());
        Set<Long> allowed = candidates.isEmpty() ? Set.of()
                : documentMapper.selectByIds(
                        candidates.stream().map(RagSearchResult::documentId).distinct().collect(Collectors.toList()),
                        merchantId).stream().map(RagDocument::getId).collect(Collectors.toSet());
        List<RagSearchResult> results = candidates.stream()
                .filter(r -> allowed.contains(r.documentId()))
                .limit(topK)
                .collect(Collectors.toList());
        chatMetrics.countRagSearch(results.size());
        return results;
    }

    @Override
    public String buildContextWithCitations(String query) {
        List<RagSearchResult> results = search(MerchantContext.current(), query);
        if (results.isEmpty()) {
            return "";
        }
        return results.stream()
                .map(r -> r.content() + " [来源:" + r.sourcePath() + "#片段" + r.chunkIndex() + "]")
                .collect(Collectors.joining("\n"));
    }

    private RagSearchResult toSearchResult(VectorHit hit) {
        Map<String, Object> payload = hit.payload();
        return new RagSearchResult(
                String.valueOf(payload.get("content")),
                ((Number) payload.get("document_id")).longValue(),
                String.valueOf(payload.get("source_path")),
                ((Number) payload.get("chunk_index")).intValue(),
                hit.score());
    }
}
