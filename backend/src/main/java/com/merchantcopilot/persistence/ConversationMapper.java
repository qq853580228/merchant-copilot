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

    String COLUMNS = "id, owner_id, title, pinned, share_token, created_at, updated_at";

    @Select("SELECT " + COLUMNS + " FROM ai_conversation WHERE owner_id = #{ownerId} "
            + "ORDER BY pinned DESC, updated_at DESC, id DESC LIMIT #{limit} OFFSET #{offset}")
    List<Conversation> findPageByOwner(@Param("ownerId") String ownerId,
            @Param("limit") int limit, @Param("offset") int offset);

    @Select("SELECT COUNT(*) FROM ai_conversation WHERE owner_id = #{ownerId}")
    long countByOwner(String ownerId);

    @Select("SELECT " + COLUMNS + " FROM ai_conversation "
            + "WHERE id = #{id} AND owner_id = #{ownerId}")
    Conversation findByIdAndOwner(@Param("id") String id, @Param("ownerId") String ownerId);

    @Select("SELECT " + COLUMNS + " FROM ai_conversation WHERE id = #{id}")
    Conversation findById(String id);

    @Select("SELECT " + COLUMNS + " FROM ai_conversation WHERE share_token = #{token}")
    Conversation findByShareToken(String token);

    @Select("SELECT share_token FROM ai_conversation WHERE id = #{id} AND owner_id = #{ownerId}")
    String findShareToken(@Param("id") String id, @Param("ownerId") String ownerId);

    @Update("""
            UPDATE ai_conversation SET share_token = #{token}
            WHERE id = #{id} AND owner_id = #{ownerId}
            """)
    int updateShareToken(@Param("id") String id, @Param("ownerId") String ownerId,
            @Param("token") String token);

    @Update("""
            UPDATE ai_conversation SET share_token = NULL
            WHERE id = #{id} AND owner_id = #{ownerId}
            """)
    int clearShareToken(@Param("id") String id, @Param("ownerId") String ownerId);

    @Insert("""
            INSERT INTO ai_conversation (id, owner_id, title, pinned, created_at, updated_at)
            VALUES (#{id}, #{ownerId}, #{title}, #{pinned}, #{createdAt}, #{updatedAt})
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

    /** 手动重命名不改变会话的最近活跃时间 */
    @Update("""
            UPDATE ai_conversation SET title = #{title}
            WHERE id = #{id} AND owner_id = #{ownerId}
            """)
    int rename(@Param("id") String id, @Param("ownerId") String ownerId, @Param("title") String title);

    @Update("""
            UPDATE ai_conversation SET pinned = #{pinned}
            WHERE id = #{id} AND owner_id = #{ownerId}
            """)
    int updatePinned(@Param("id") String id, @Param("ownerId") String ownerId,
            @Param("pinned") boolean pinned);

    @Update("""
            UPDATE ai_conversation SET updated_at = #{updatedAt}
            WHERE id = #{id} AND owner_id = #{ownerId}
            """)
    int touch(@Param("id") String id, @Param("ownerId") String ownerId,
            @Param("updatedAt") Instant updatedAt);
}
