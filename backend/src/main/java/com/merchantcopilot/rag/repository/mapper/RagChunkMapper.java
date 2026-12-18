package com.merchantcopilot.rag.repository.mapper;

import com.merchantcopilot.rag.entity.RagChunk;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

import java.util.List;

@Mapper
public interface RagChunkMapper {

    int insert(RagChunk chunk);

    List<RagChunk> selectByDocumentId(@Param("documentId") Long documentId);

    int softDeleteByDocumentId(@Param("documentId") Long documentId);
}