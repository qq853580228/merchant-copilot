package com.merchantcopilot.rag.controller;

import com.merchantcopilot.rag.dto.IndexDocumentRequest;
import com.merchantcopilot.rag.dto.RagSearchResult;
import com.merchantcopilot.rag.service.contract.RagService;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/rag")
@PreAuthorize("hasAuthority('ai_assistant')")
@ConditionalOnProperty(prefix = "app.ai.rag", name = "enabled", havingValue = "true", matchIfMissing = true)
public class RagController {

    private final RagService ragService;

    public RagController(RagService ragService) {
        this.ragService = ragService;
    }

    /** 文档入库：切片 → embedding → Qdrant */
    @PostMapping("/documents")
    public Map<String, Object> index(@Valid @RequestBody IndexDocumentRequest request) {
        Long documentId = ragService.indexDocument(request.sourcePath(), request.content());
        return Map.of("documentId", documentId);
    }

    /** 向量检索：返回来源文档 + 原文片段，供前端引用展示 */
    @GetMapping("/search")
    public List<RagSearchResult> search(@RequestParam("q") String query) {
        return ragService.search(query);
    }
}