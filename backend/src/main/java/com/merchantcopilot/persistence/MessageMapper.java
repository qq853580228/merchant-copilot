package com.merchantcopilot.persistence;

import java.time.Instant;
import java.util.List;

import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import com.merchantcopilot.model.Message;
import com.merchantcopilot.model.MessageStatus;

@Mapper
public interface MessageMapper {

    String COLUMNS = """
            id, conversation_id, message_role AS role, content, message_status AS status,
            model, created_at, regenerated_at, duration_ms, ttft_ms, reasoning_ms, reasoning, attachments, rag_refs,
            tool_calls, error_message, deleted
            """;

    @Select("SELECT " + COLUMNS + " FROM ai_message WHERE conversation_id = #{conversationId} "
            + "ORDER BY created_at ASC, message_role DESC, id ASC")
    List<Message> findByConversationId(String conversationId);

    @Select("SELECT " + COLUMNS + " FROM ai_message WHERE conversation_id = #{conversationId} "
            + "AND deleted = 0 ORDER BY created_at DESC, message_role ASC, id DESC LIMIT #{limit}")
    List<Message> findRecent(@Param("conversationId") String conversationId, @Param("limit") int limit);

    @Select("SELECT " + COLUMNS + " FROM ai_message WHERE conversation_id = #{conversationId} "
            + "ORDER BY created_at DESC, message_role ASC, id DESC LIMIT #{limit}")
    List<Message> findLatestPage(@Param("conversationId") String conversationId, @Param("limit") int limit);

    /** 指定时间点（含）之前的最近消息：重新生成时只取目标轮次及之前的内容，保留的后续消息不进上下文 */
    @Select("SELECT " + COLUMNS + " FROM ai_message WHERE conversation_id = #{conversationId} "
            + "AND deleted = 0 AND created_at <= #{createdAt} "
            + "ORDER BY created_at DESC, message_role ASC, id DESC LIMIT #{limit}")
    List<Message> findRecentUpTo(@Param("conversationId") String conversationId,
            @Param("createdAt") Instant createdAt, @Param("limit") int limit);

    @Select("SELECT " + COLUMNS + " FROM ai_message WHERE conversation_id = #{conversationId} "
            + "AND (created_at < #{createdAt} OR (created_at = #{createdAt} AND id < #{id})) "
            + "ORDER BY created_at DESC, message_role ASC, id DESC LIMIT #{limit}")
    List<Message> findPageBefore(@Param("conversationId") String conversationId,
            @Param("createdAt") Instant createdAt, @Param("id") String id, @Param("limit") int limit);

    @Select("SELECT " + COLUMNS + " FROM ai_message WHERE conversation_id = #{conversationId} "
            + "AND message_role = 'USER' AND deleted = 0 ORDER BY created_at DESC, id DESC LIMIT 1")
    Message findLatestUser(String conversationId);

    @Select("SELECT " + COLUMNS + " FROM ai_message WHERE id = #{id}")
    Message findById(String id);

    /** 批量软删除会话内指定 id 的消息：保留行以记录删除痕迹，同时清空正文与附件 */
    @Delete("""
            <script>
            UPDATE ai_message
            SET deleted = 1, content = '', attachments = NULL,
                model = NULL, reasoning = NULL, reasoning_ms = NULL, duration_ms = NULL, ttft_ms = NULL,
                rag_refs = NULL, tool_calls = NULL, error_message = NULL
            WHERE conversation_id = #{conversationId}
              AND id IN
              <foreach collection='ids' item='id' open='(' separator=',' close=')'>
                #{id}
              </foreach>
            </script>
            """)
    int deleteByIds(@Param("conversationId") String conversationId, @Param("ids") List<String> ids);

    @Select("SELECT " + COLUMNS + " FROM ai_message WHERE conversation_id = #{conversationId} "
            + "AND message_role = 'USER' AND created_at <= #{createdAt} AND deleted = 0 "
            + "ORDER BY created_at DESC, id DESC LIMIT 1")
    Message findLatestUserAtOrBefore(@Param("conversationId") String conversationId,
            @Param("createdAt") Instant createdAt);

    @Select("SELECT COUNT(*) FROM ai_message WHERE conversation_id = #{conversationId} AND deleted = 0")
    int countByConversationId(String conversationId);

    /** 所有仍被消息引用的附件元数据 JSON，用于清理上传目录中的孤儿文件 */
    @Select("SELECT attachments FROM ai_message WHERE attachments IS NOT NULL AND attachments <> ''")
    List<String> findAttachmentJson();

    @Insert("""
            INSERT INTO ai_message (id, conversation_id, message_role, content, message_status,
                model, created_at, duration_ms, ttft_ms, reasoning_ms, reasoning, attachments)
            VALUES (#{id}, #{conversationId}, #{role}, #{content}, #{status},
                #{model}, #{createdAt}, #{durationMs}, #{ttftMs}, #{reasoningMs}, #{reasoning}, #{attachments})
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

    /**
     * 重新生成：原地清空目标助手消息的旧内容并回到生成中。
     * 保留原 id 与 created_at 以维持排序和分页，regenerated_at 记录本轮生成时间。
     */
    @Update("""
            UPDATE ai_message
            SET content = '', message_status = 'streaming', model = #{model}, regenerated_at = #{regeneratedAt},
                duration_ms = NULL, ttft_ms = NULL, reasoning_ms = NULL, reasoning = NULL,
                rag_refs = NULL, tool_calls = NULL, error_message = NULL
            WHERE id = #{id} AND message_role = 'ASSISTANT'
            """)
    int resetForRegeneration(@Param("id") String id, @Param("model") String model,
            @Param("regeneratedAt") Instant regeneratedAt);

    @Update("""
            UPDATE ai_message
            SET content = #{content}, message_status = #{status}, model = #{model},
                duration_ms = #{durationMs}, ttft_ms = #{ttftMs}, reasoning_ms = #{reasoningMs},
                reasoning = #{reasoning}, error_message = #{errorMessage}
            WHERE id = #{id} AND message_role = 'ASSISTANT' AND message_status = 'streaming'
            """)
    int completeStreaming(@Param("id") String id, @Param("content") String content,
            @Param("status") MessageStatus status, @Param("model") String model,
            @Param("durationMs") Long durationMs, @Param("ttftMs") Long ttftMs,
            @Param("reasoningMs") Long reasoningMs, @Param("reasoning") String reasoning,
            @Param("errorMessage") String errorMessage);

    /** 写入本轮 RAG 引用 JSON（无命中传 null，重新生成时清掉上一轮残留） */
    @Update("UPDATE ai_message SET rag_refs = #{ragRefs} "
            + "WHERE id = #{id} AND message_role = 'ASSISTANT'")
    int updateRagRefs(@Param("id") String id, @Param("ragRefs") String ragRefs);

    /** 写入本轮工具调用轨迹 JSON（无调用传 null，重新生成时清掉上一轮残留） */
    @Update("UPDATE ai_message SET tool_calls = #{toolCalls} "
            + "WHERE id = #{id} AND message_role = 'ASSISTANT'")
    int updateToolCalls(@Param("id") String id, @Param("toolCalls") String toolCalls);
}
