package com.merchantcopilot.rag.repository.mapper;

import com.merchantcopilot.rag.entity.RagDocument;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

import java.util.List;

@Mapper
public interface RagDocumentMapper {

    int insert(RagDocument document);

    RagDocument selectById(@Param("id") Long id);

    List<RagDocument> selectAll();

    int softDeleteById(@Param("id") Long id);
}