package com.merchantcopilot.persistence;

import com.merchantcopilot.model.Conversation;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.time.Instant;
import java.util.List;

@Mapper
public interface ConversationMapper {

    @Select("""
            SELECT id, owner_id, title, created_at, updated_at
            FROM ai_conversation
            WHERE owner_id = #{ownerId}
            ORDER BY updated_at DESC, id DESC
            """)
    List<Conversation> findAllByOwner(String ownerId);

    @Select("""
            SELECT id, owner_id, title, created_at, updated_at
            FROM ai_conversation
            WHERE id = #{id} AND owner_id = #{ownerId}
            """)
    Conversation findByIdAndOwner(@Param("id") String id, @Param("ownerId") String ownerId);

    @Insert("""
            INSERT INTO ai_conversation (id, owner_id, title, created_at, updated_at)
            VALUES (#{id}, #{ownerId}, #{title}, #{createdAt}, #{updatedAt})
            """)
    int insert(Conversation conversation);

    @Delete("DELETE FROM ai_conversation WHERE id = #{id} AND owner_id = #{ownerId}")
    int deleteByIdAndOwner(@Param("id") String id, @Param("ownerId") String ownerId);

    @Update("""
            UPDATE ai_conversation
            SET title = #{title}, updated_at = #{updatedAt}
            WHERE id = #{id} AND owner_id = #{ownerId}
            """)
    int updateTitle(@Param("id") String id, @Param("ownerId") String ownerId,
            @Param("title") String title, @Param("updatedAt") Instant updatedAt);

    @Update("""
            UPDATE ai_conversation SET updated_at = #{updatedAt}
            WHERE id = #{id} AND owner_id = #{ownerId}
            """)
    int touch(@Param("id") String id, @Param("ownerId") String ownerId,
            @Param("updatedAt") Instant updatedAt);
}
