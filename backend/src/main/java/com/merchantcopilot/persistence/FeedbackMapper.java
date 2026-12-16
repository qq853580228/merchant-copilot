package com.merchantcopilot.persistence;

import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Update;

/** AI 消息反馈（点赞/点踩）持久化：ai_message_feedback 表，(message_id, user_id) 唯一 */
@Mapper
public interface FeedbackMapper {

    @Update("""
            UPDATE ai_message_feedback SET rating = #{rating}, comment = #{comment}
            WHERE message_id = #{messageId} AND user_id = #{userId}
            """)
    int update(@Param("messageId") String messageId, @Param("userId") Long userId,
            @Param("rating") int rating, @Param("comment") String comment);

    @Insert("""
            INSERT INTO ai_message_feedback (message_id, user_id, rating, comment)
            VALUES (#{messageId}, #{userId}, #{rating}, #{comment})
            """)
    int insert(@Param("messageId") String messageId, @Param("userId") Long userId,
            @Param("rating") int rating, @Param("comment") String comment);

    @Delete("DELETE FROM ai_message_feedback WHERE message_id = #{messageId} AND user_id = #{userId}")
    int delete(@Param("messageId") String messageId, @Param("userId") Long userId);
}
