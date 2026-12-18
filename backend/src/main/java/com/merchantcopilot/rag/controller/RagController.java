package com.merchantcopilot.rag.controller;

import com.merchantcopilot.rag.dto.IndexDocumentRequest;
import com.merchantcopilot.rag.dto.RagDocumentInfo;
import com.merchantcopilot.rag.dto.RagSearchResult;
import com.merchantcopilot.rag.service.contract.RagService;
import com.merchantcopilot.security.MerchantContext;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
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
        Long documentId = ragService.indexDocument(MerchantContext.current(), request.sourcePath(), request.content());
        return Map.of("documentId", documentId);
    }

    /** 文档列表：未删除文档，供前端管理区展示 */
    @GetMapping("/documents")
    public List<RagDocumentInfo> list() {
        return ragService.listDocuments(MerchantContext.current());
    }

    /** 删除文档：MySQL 软删 + Qdrant 删点；id 不存在或跨租户同样返回 204（幂等） */
    @DeleteMapping("/documents/{id}")
    public ResponseEntity<Void> delete(@PathVariable("id") Long id) {
        ragService.deleteDocument(MerchantContext.current(), id);
        return ResponseEntity.noContent().build();
    }

    /** 文档预览：分块拼接原文；不存在或已删直接 404，不进异常兜底 */
    @GetMapping("/documents/{id}/content")
    public ResponseEntity<Map<String, String>> content(@PathVariable("id") Long id) {
        Map<String, String> body = ragService.getDocumentContent(MerchantContext.current(), id);
        if (body == null) {
            return ResponseEntity.notFound().build();
        }
        return ResponseEntity.ok(body);
    }

    /** 向量检索：返回来源文档 + 原文片段，供前端引用展示 */
    @GetMapping("/search")
    public List<RagSearchResult> search(@RequestParam("q") String query) {
        return ragService.search(MerchantContext.current(), query);
    }
}
