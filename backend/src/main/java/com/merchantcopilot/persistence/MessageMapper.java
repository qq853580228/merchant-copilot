package com.merchantcopilot.persistence;

import com.merchantcopilot.model.Message;
import com.merchantcopilot.model.MessageStatus;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.time.Instant;
import java.util.List;

@Mapper
public interface MessageMapper {

    String COLUMNS = """
            id, conversation_id, message_role AS role, content, message_status AS status,
            model, created_at, duration_ms, ttft_ms
            """;

    @Select("SELECT " + COLUMNS + " FROM ai_message WHERE conversation_id = #{conversationId} "
            + "ORDER BY created_at ASC, id ASC")
    List<Message> findByConversationId(String conversationId);

    @Select("SELECT " + COLUMNS + " FROM ai_message WHERE conversation_id = #{conversationId} "
            + "ORDER BY created_at DESC, id DESC LIMIT #{limit}")
    List<Message> findRecent(@Param("conversationId") String conversationId, @Param("limit") int limit);

    @Select("SELECT " + COLUMNS + " FROM ai_message WHERE conversation_id = #{conversationId} "
            + "AND message_role = 'USER' ORDER BY created_at DESC, id DESC LIMIT 1")
    Message findLatestUser(String conversationId);

    @Select("SELECT COUNT(*) FROM ai_message WHERE conversation_id = #{conversationId}")
    int countByConversationId(String conversationId);

    @Insert("""
            INSERT INTO ai_message (id, conversation_id, message_role, content, message_status,
                model, created_at, duration_ms, ttft_ms)
            VALUES (#{id}, #{conversationId}, #{role}, #{content}, #{status},
                #{model}, #{createdAt}, #{durationMs}, #{ttftMs})
            """)
    int insert(Message message);

    @Delete("""
            DELETE FROM ai_message
            WHERE conversation_id = #{conversationId}
              AND message_role = 'ASSISTANT'
              AND created_at >= #{createdAt}
            """)
    int deleteAssistantTail(@Param("conversationId") String conversationId,
            @Param("createdAt") Instant createdAt);

    @Update("""
            UPDATE ai_message
            SET content = #{content}, message_status = #{status}, model = #{model},
                duration_ms = #{durationMs}, ttft_ms = #{ttftMs}
            WHERE id = #{id} AND message_role = 'ASSISTANT' AND message_status = 'streaming'
            """)
    int completeStreaming(@Param("id") String id, @Param("content") String content,
            @Param("status") MessageStatus status, @Param("model") String model,
            @Param("durationMs") Long durationMs, @Param("ttftMs") Long ttftMs);
}
