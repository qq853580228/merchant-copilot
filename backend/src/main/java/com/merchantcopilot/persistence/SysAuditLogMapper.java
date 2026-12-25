package com.merchantcopilot.persistence;

import java.time.LocalDateTime;
import java.util.List;

import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import com.merchantcopilot.model.SysAuditLog;

/** 审计日志（T3.2） */
@Mapper
public interface SysAuditLogMapper {

    @Insert("INSERT INTO sys_audit_log (merchant_id, user_id, username, action, detail, created_at) "
            + "VALUES (#{merchantId}, #{userId}, #{username}, #{action}, #{detail}, #{createdAt})")
    void insert(SysAuditLog entry);

    @Select("""
            <script>
            SELECT id, merchant_id AS merchantId, user_id AS userId, username, action, detail,
                   created_at AS createdAt FROM sys_audit_log
            <where>
                <if test="keyword != null and keyword != ''">username LIKE CONCAT('%', #{keyword}, '%')</if>
                <if test="createdFrom != null">AND created_at &gt;= #{createdFrom}</if>
                <if test="createdTo != null">AND created_at &lt;= #{createdTo}</if>
            </where>
            ORDER BY id DESC LIMIT #{limit} OFFSET #{offset}
            </script>
            """)
    List<SysAuditLog> selectRecent(@Param("limit") int limit, @Param("offset") int offset,
                                   @Param("keyword") String keyword,
                                   @Param("createdFrom") LocalDateTime createdFrom,
                                   @Param("createdTo") LocalDateTime createdTo);

    @Select("""
            <script>
            SELECT COUNT(*) FROM sys_audit_log
            <where>
                <if test="keyword != null and keyword != ''">username LIKE CONCAT('%', #{keyword}, '%')</if>
                <if test="createdFrom != null">AND created_at &gt;= #{createdFrom}</if>
                <if test="createdTo != null">AND created_at &lt;= #{createdTo}</if>
            </where>
            </script>
            """)
    long countRecent(@Param("keyword") String keyword,
                     @Param("createdFrom") LocalDateTime createdFrom,
                     @Param("createdTo") LocalDateTime createdTo);
}
