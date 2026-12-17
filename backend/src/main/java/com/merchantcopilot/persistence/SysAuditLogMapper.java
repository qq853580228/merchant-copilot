package com.merchantcopilot.persistence;

import com.merchantcopilot.model.SysAuditLog;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

/** 审计日志（T3.2） */
@Mapper
public interface SysAuditLogMapper {

    @Insert("INSERT INTO sys_audit_log (merchant_id, user_id, username, action, detail, created_at) "
            + "VALUES (#{merchantId}, #{userId}, #{username}, #{action}, #{detail}, #{createdAt})")
    void insert(SysAuditLog entry);

    @Select("SELECT id, merchant_id AS merchantId, user_id AS userId, username, action, detail, "
            + "created_at AS createdAt FROM sys_audit_log ORDER BY id DESC LIMIT #{limit} OFFSET #{offset}")
    List<SysAuditLog> selectRecent(@Param("limit") int limit, @Param("offset") int offset);
}
