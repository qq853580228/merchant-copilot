package com.merchantcopilot.rag.repository.mapper;

import com.merchantcopilot.rag.entity.RagDocument;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

import java.util.List;

@Mapper
public interface RagDocumentMapper {

    int insert(RagDocument document);

    RagDocument selectById(@Param("id") Long id, @Param("merchantId") Long merchantId);

    List<RagDocument> selectAll(@Param("merchantId") Long merchantId);

    int softDeleteById(@Param("id") Long id, @Param("merchantId") Long merchantId);

    List<RagDocument> selectByIds(@Param("ids") List<Long> ids, @Param("merchantId") Long merchantId);
}
