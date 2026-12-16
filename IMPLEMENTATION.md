## backend/src/main/resources/sql/sse_stream_task.sql
```sql
CREATE TABLE sse_stream_task (
    id UUID PRIMARY KEY,
    conversation_id UUID NOT NULL,
    status VARCHAR(20) NOT NULL,
    buffer TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_sse_conversation ON sse_stream_task(conversation_id);
```

## backend/src/main/resources/sql/rag_document.sql
```sql
CREATE TABLE rag_document (
    id UUID PRIMARY KEY,
    source_path VARCHAR(500) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE rag_chunk (
    id UUID PRIMARY KEY,
    document_id UUID NOT NULL REFERENCES rag_document(id),
    content TEXT NOT NULL,
    chunk_index INT NOT NULL
);

CREATE INDEX idx_rag_document ON rag_chunk(document_id);
```

## backend/src/main/java/com/merchantcopilot/sse/entity/StreamTask.java
```java
package com.merchantcopilot.sse.entity;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonProperty;

public class StreamTask {
    private final UUID id;
    private final UUID conversationId;
    private String status;
    private String buffer;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    @JsonCreator
    public StreamTask(
            @JsonProperty("id") UUID id,
            @JsonProperty("conversationId") UUID conversationId,
            @JsonProperty("status") String status,
            @JsonProperty("buffer") String buffer,
            @JsonProperty("createdAt") LocalDateTime createdAt,
            @JsonProperty("updatedAt") LocalDateTime updatedAt) {
        this.id = id != null ? id : UUID.randomUUID();
        this.conversationId = conversationId;
        this.status = status;
        this.buffer = buffer;
        this.createdAt = createdAt != null ? createdAt : LocalDateTime.now();
        this.updatedAt = updatedAt != null ? updatedAt : this.createdAt;
    }

    public StreamTask(UUID conversationId) {
        this(null, conversationId, "PENDING", "[]", null, null);
    }

    public void addChunk(String chunk) {
        List<String> chunks = parseBuffer();
        chunks.add(chunk);
        this.buffer = toJson(chunks);
        this.updatedAt = LocalDateTime.now();
    }

    private List<String> parseBuffer() {
        try {
            return new ObjectMapper().readValue(buffer, new TypeReference<>() {});
        } catch (Exception e) {
            return new ArrayList<>();
        }
    }

    private String toJson(List<String> chunks) {
        try {
            return new ObjectMapper().writeValueAsString(chunks);
        } catch (Exception e) {
            return "[]";
        }
    }

    // Getters
    public UUID getId() { return id; }
    public UUID getConversationId() { return conversationId; }
    public String getStatus() { return status; }
    public String getBuffer() { return buffer; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public LocalDateTime getUpdatedAt() { return updatedAt; }
}
```

## backend/src/main/java/com/merchantcopilot/sse/repository/mapper/StreamTaskMapper.java
```java
package com.merchantcopilot.sse.repository.mapper;

import com.merchantcopilot.sse.entity.StreamTask;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

import java.time.LocalDateTime;
import java.util.Optional;
import java.util.UUID;

@Mapper
public interface StreamTaskMapper {
    void insert(StreamTask task);
    
    Optional<StreamTask> selectByConversationIdAndStatus(
        @Param("conversationId") UUID conversationId, 
        @Param("status") String status
    );
    
    void updateBuffer(
        @Param("id") UUID id, 
        @Param("buffer") String buffer, 
        @Param("updatedAt") LocalDateTime updatedAt
    );
    
    void deleteByUpdatedAtBefore(@Param("cutoff") LocalDateTime cutoff);
}
```

## backend/src/main/java/com/merchantcopilot/sse/repository/impl/StreamTaskRepositoryImpl.java
```java
package com.merchantcopilot.sse.repository.impl;

import com.merchantcopilot.sse.entity.StreamTask;
import com.merchantcopilot.sse.repository.StreamTaskRepository;
import com.merchantcopilot.sse.repository.mapper.StreamTaskMapper;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.Optional;
import java.util.UUID;

@Repository
public class StreamTaskRepositoryImpl implements StreamTaskRepository {
    private final StreamTaskMapper mapper;

    public StreamTaskRepositoryImpl(StreamTaskMapper mapper) {
        this.mapper = mapper;
    }

    @Override
    public void save(StreamTask task) {
        if (task.getId() == null) {
            mapper.insert(task);
        } else {
            mapper.updateBuffer(task.getId(), task.getBuffer(), task.getUpdatedAt());
        }
    }

    @Override
    public Optional<StreamTask> findByConversationIdAndStatus(
            UUID conversationId, String status) {
        return mapper.selectByConversationIdAndStatus(conversationId, status);
    }

    @Override
    public void deleteByUpdatedAtBefore(LocalDateTime cutoff) {
        mapper.deleteByUpdatedAtBefore(cutoff);
    }
}
```

## backend/src/main/java/com/merchantcopilot/sse/service/contract/StreamTaskService.java
```java
package com.merchantcopilot.sse.service.contract;

import com.merchantcopilot.sse.entity.StreamTask;

import java.util.Optional;
import java.util.UUID;

public interface StreamTaskService {
    void bufferChunk(UUID conversationId, String chunk);
    Optional<StreamTask> getPendingTask(UUID conversationId);
}
```

## backend/src/main/java/com/merchantcopilot/sse/service/impl/StreamTaskServiceImpl.java
```java
package com.merchantcopilot.sse.service.impl;

import com.github.benmanes.caffeine.cache.Cache;
import com.merchantcopilot.sse.entity.StreamTask;
import com.merchantcopilot.sse.service.contract.StreamTaskService;
import com.merchantcopilot.sse.repository.StreamTaskRepository;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;

@Service
public class StreamTaskServiceImpl implements StreamTaskService {
    private final Cache<UUID, StreamTask> cache;
    private final StreamTaskRepository repository;
    private final AiProperties.Sse config;

    public StreamTaskServiceImpl(Cache<UUID, StreamTask> cache, 
                               StreamTaskRepository repository,
                               AiProperties.Sse config) {
        this.cache = cache;
        this.repository = repository;
        this.config = config;
    }

    @Override
    public void bufferChunk(UUID conversationId, String chunk) {
        StreamTask task = cache.getIfPresent(conversationId);
        if (task == null) {
            task = repository.findByConversationIdAndStatus(
                conversationId, "PENDING")
                .orElseGet(() -> new StreamTask(conversationId));
        }

        task.addChunk(chunk);
        cache.put(conversationId, task);

        CompletableFuture.runAsync(() -> repository.save(task));
    }

    @Override
    public Optional<StreamTask> getPendingTask(UUID conversationId) {
        return Optional.ofNullable(cache.getIfPresent(conversationId))
            .or(() -> repository.findByConversationIdAndStatus(
                conversationId, "PENDING"));
    }

    @Scheduled(fixedDelayString = "${ai.sse.task-ttl-minutes} * 60000")
    public void cleanupExpiredTasks() {
        LocalDateTime cutoff = LocalDateTime.now()
            .minusMinutes(config.getTaskTtlMinutes());
        repository.deleteByUpdatedAtBefore(cutoff);
        cache.asMap().entrySet().removeIf(entry -> 
            entry.getValue().getUpdatedAt().isBefore(cutoff)
        );
    }
}
```

## backend/src/main/java/com/merchantcopilot/sse/controller/SseController.java
```java
package com.merchantcopilot.sse.controller;

import com.merchantcopilot.sse.entity.StreamTask;
import com.merchantcopilot.sse.service.contract.StreamTaskService;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.*;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.UUID;

@RestController
@RequestMapping("/api/sse")
public class SseController {
    private final StreamTaskService streamTaskService;
    private final Map<UUID, List<SseEmitter>> activeEmitters = new ConcurrentHashMap<>();

    public SseController(StreamTaskService streamTaskService) {
        this.streamTaskService = streamTaskService;
    }

    @GetMapping(value = "/resume", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter resume(@RequestParam UUID conversationId) {
        SseEmitter emitter = new SseEmitter();
        activeEmitters.computeIfAbsent(conversationId, k -> new CopyOnWriteArrayList<>()).add(emitter);

        streamTaskService.getPendingTask(conversationId).ifPresent(task -> {
            try {
                List<String> chunks = new ObjectMapper().readValue(
                    task.getBuffer(), new TypeReference<>() {});
                for (String chunk : chunks) {
                    emitter.send(chunk);
                }
            } catch (Exception e) {
                emitter.completeWithError(e);
            }
        });

        emitter.onCompletion(() -> removeEmitter(conversationId, emitter));
        emitter.onError(e -> removeEmitter(conversationId, emitter));
        return emitter;
    }

    public void sendChunk(UUID conversationId, String chunk) {
        Optional.ofNullable(activeEmitters.get(conversationId)).ifPresent(emitters -> {
            for (SseEmitter emitter : emitters) {
                try {
                    emitter.send(chunk);
                } catch (Exception e) {
                    emitter.completeWithError(e);
                }
            }
        });
    }

    private void removeEmitter(UUID conversationId, SseEmitter emitter) {
        activeEmitters.computeIfPresent(conversationId, (k, v) -> {
            v.remove(emitter);
            return v.isEmpty() ? null : v;
        });
    }
}
```

## backend/src/main/java/com/merchantcopilot/rag/dto/RagDocument.java
```java
package com.merchantcopilot.rag.dto;

import java.time.LocalDateTime;
import java.util.UUID;

public record RagDocument(
    UUID id,
    String sourcePath,
    LocalDateTime createdAt
) {
    public RagDocument {
        if (id == null) id = UUID.randomUUID();
        if (createdAt == null) createdAt = LocalDateTime.now();
    }
}
```

## backend/src/main/java/com/merchantcopilot/rag/dto/RagChunk.java
```java
package com.merchantcopilot.rag.dto;

import java.util.UUID;

public record RagChunk(
    UUID id,
    UUID documentId,
    String content,
    float[] embedding,
    int chunkIndex
) {
    public RagChunk {
        if (id == null) id = UUID.randomUUID();
    }
}
```

## backend/src/main/java/com/merchantcopilot/rag/dto/RagSearchResult.java
```java
package com.merchantcopilot.rag.dto;

public record RagSearchResult(
    String content,
    String documentId,
    int chunkIndex,
    float score
) {}
```

## backend/src/main/java/com/merchantcopilot/rag/service/contract/RagService.java
```java
package com.merchantcopilot.rag.service.contract;

import java.util.List;

public interface RagService {
    void indexDocument(String sourcePath, String content);
    List<RagSearchResult> search(String query);
    String buildContextWithCitations(String query);
}
```

## backend/src/main/java/com/merchantcopilot/rag/service/impl/RagServiceImpl.java
```java
package com.merchantcopilot.rag.service.impl;

import com.merchantcopilot.rag.dto.*;
import com.merchantcopilot.rag.service.contract.RagService;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.stream.Collectors;

@Service
public class RagServiceImpl implements RagService {
    private final QdrantClient qdrantClient;
    private final OllamaClient ollamaClient;
    private final RagDocumentRepository documentRepository;
    private final RagChunkRepository chunkRepository;
    private final AiProperties.Rag config;

    public RagServiceImpl(QdrantClient qdrantClient,
                         OllamaClient ollamaClient,
                         RagDocumentRepository documentRepository,
                         RagChunkRepository chunkRepository,
                         AiProperties.Rag config) {
        this.qdrantClient = qdrantClient;
        this.ollamaClient = ollamaClient;
        this.documentRepository = documentRepository;
        this.chunkRepository = chunkRepository;
        this.config = config;
    }

    @Override
    public void indexDocument(String sourcePath, String content) {
        RagDocument document = new RagDocument(null, sourcePath, null);
        documentRepository.save(document);

        List<String> chunks = TextSplitter.split(
            content, config.getChunkSize(), config.getChunkOverlap());
        
        for (int i = 0; i < chunks.size(); i++) {
            float[] embedding = ollamaClient.embed(chunks.get(i));
            RagChunk chunk = new RagChunk(null, document.id(), chunks.get(i), embedding, i);
            chunkRepository.save(chunk);

            qdrantClient.upsert(config.getCollectionName(), Point.builder()
                .id(chunk.id().toString())
                .vector(embedding)
                .payload(Map.of(
                    "document_id", document.id().toString(),
                    "content", chunks.get(i),
                    "chunk_index", i
                ))
                .build());
        }
    }

    @Override
    public List<RagSearchResult> search(String query) {
        float[] queryEmbedding = ollamaClient.embed(query);
        SearchRequest request = SearchRequest.builder()
            .vector(queryEmbedding)
            .limit(config.getTopK())
            .build();

        return qdrantClient.search(config.getCollectionName(), request).getPoints().stream()
            .map(p -> new RagSearchResult(
                (String) p.getPayload().get("content"),
                (String) p.getPayload().get("document_id"),
                (Integer) p.getPayload().get("chunk_index"),
                p.getScore()
            ))
            .collect(Collectors.toList());
    }

    @Override
    public String buildContextWithCitations(String query) {
        List<RagSearchResult> results = search(query);
        return results.stream()
            .map(r -> r.content() + " [引用:" + r.documentId() + "#" + r.chunkIndex() + "]")
            .collect(Collectors.joining("\n"));
    }
}
```

## backend/src/main/java/com/merchantcopilot/rag/repository/QdrantClient.java
```java
package com.merchantcopilot.rag.repository;

import qdrant.client.grpc.Points;

public interface QdrantClient {
    void upsert(String collectionName, Points.PointStruct point);
    Points.SearchResponse search(String collectionName, float[] queryVector, int limit);
}
```

## backend/src/main/java/com/merchantcopilot/rag/repository/OllamaClient.java
```java
package com.merchantcopilot.rag.repository;

public interface OllamaClient {
    float[] embed(String text);
}
```

## backend/src/main/java/com/merchantcopilot/tool/service/contract/ToolRegistry.java
```java
package com.merchantcopilot.tool.service.contract;

import java.lang.reflect.Method;

public interface ToolRegistry {
    void registerTool(Method method, ToolDefinition annotation);
    String generateSchema(String toolName);
}
```

## backend/src/main/java/com/merchantcopilot/tool/service/impl/ToolRegistryImpl.java
```java
package com.merchantcopilot.tool.service.impl;

import com.merchantcopilot.tool.service.contract.ToolRegistry;
import org.springframework.stereotype.Service;

import java.lang.reflect.Method;

@Service
public class ToolRegistryImpl implements ToolRegistry {
    @Override
    public void registerTool(Method method, ToolDefinition annotation) {
        // TODO: Implement tool registration
    }

    @Override
    public String generateSchema(String toolName) {
        // TODO: Generate JSON schema for tool
        return "";
    }
}
```

## backend/src/main/java/com/merchantcopilot/memory/service/contract/MemoryService.java
```java
package com.merchantcopilot.memory.service.contract;

import java.util.List;

public interface MemoryService {
    String compressHistory(List<Message> messages);
}
```

## backend/src/main/java/com/merchantcopilot/feedback/controller/FeedbackController.java
```java
package com.merchantcopilot.feedback.controller;

import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/feedback")
public class FeedbackController {
    @PostMapping
    public void submitFeedback(@RequestBody FeedbackRequest request) {
        // TODO: Implement feedback submission
    }
}
```

## backend/src/main/java/com/merchantcopilot/aitone/service/contract/ToneFilterService.java
```java
package com.merchantcopilot.aitone.service.contract;

public interface ToneFilterService {
    String filter(String text);
}
```

## frontend/src/services/sseService.ts
```typescript
import { SseEmitter } from '../types/sse';

export const resumeConversation = (conversationId: string): SseEmitter => {
  // TODO: Implement SSE resume logic
  return new SseEmitter();
};
```

## frontend/src/services/ragService.ts
```typescript
export const getRagReferences = (conversationId: string) => {
  // TODO: Fetch RAG references for conversation
  return [];
};
```

## frontend/src/hooks/useSseChat.ts
```typescript
import { useEffect, useState } from 'react';

export const useSseChat = (conversationId: string) => {
  const [messages, setMessages] = useState<string[]>([]);

  useEffect(() => {
    // TODO: Implement SSE connection and message handling
    return () => {
      // Cleanup
    };
  }, [conversationId]);

  return { messages };
};
```

## frontend/src/components/rag/ReferenceCitation.tsx
```tsx
import React from 'react';

interface ReferenceProps {
  documentId: string;
  chunkIndex: number;
}

export const ReferenceCitation: React.FC<ReferenceProps> = ({
  documentId,
  chunkIndex
}) => {
  // TODO: Implement reference citation UI
  return <div className="reference">[Document: {documentId}#{chunkIndex}]</div>;
};
```
