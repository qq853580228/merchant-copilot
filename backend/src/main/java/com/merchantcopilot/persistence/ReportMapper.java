package com.merchantcopilot.persistence;

import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** 用户举报持久化：ai_report 表；分享页允许匿名举报，userId 可空 */
@Mapper
public interface ReportMapper {

    @Insert("""
            INSERT INTO ai_report (target_type, target_id, category, detail, user_id)
            VALUES (#{targetType}, #{targetId}, #{category}, #{detail}, #{userId})
            """)
    int insert(@Param("targetType") String targetType, @Param("targetId") String targetId,
            @Param("category") String category, @Param("detail") String detail,
            @Param("userId") Long userId);
}
