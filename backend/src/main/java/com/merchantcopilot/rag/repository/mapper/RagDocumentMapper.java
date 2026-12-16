package com.merchantcopilot.rag.repository.mapper;

import com.merchantcopilot.rag.entity.RagDocument;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface RagDocumentMapper {

    int insert(RagDocument document);

    RagDocument selectById(@Param("id") Long id);
}