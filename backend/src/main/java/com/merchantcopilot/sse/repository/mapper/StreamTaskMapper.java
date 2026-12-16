package com.merchantcopilot.sse.repository.mapper;

import com.merchantcopilot.sse.entity.StreamTask;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

import java.time.LocalDateTime;

@Mapper
public interface StreamTaskMapper {

    int insert(StreamTask task);

    StreamTask selectByConversationIdAndStatus(@Param("conversationId") String conversationId,
                                               @Param("status") String status);

    StreamTask selectLatestByConversationId(@Param("conversationId") String conversationId);

    int updateBuffer(@Param("id") Long id, @Param("buffer") String buffer);

    int updateStatus(@Param("id") Long id, @Param("status") String status);

    int markDeletedBefore(@Param("cutoff") LocalDateTime cutoff);
}