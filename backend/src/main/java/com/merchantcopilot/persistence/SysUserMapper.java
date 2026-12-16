package com.merchantcopilot.persistence;

import com.merchantcopilot.model.SysUser;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.time.Instant;

@Mapper
public interface SysUserMapper {

    @Select("""
            SELECT id, merchant_id, username, password_hash, nickname, avatar, phone, email, status,
                   last_login_at, created_at, updated_at, deleted
            FROM sys_user
            WHERE username = #{username} AND deleted = 0
            """)
    SysUser findByUsername(String username);

    @Select("""
            SELECT id, merchant_id, username, password_hash, nickname, avatar, phone, email, status,
                   last_login_at, created_at, updated_at, deleted
            FROM sys_user
            WHERE id = #{id} AND deleted = 0
            """)
    SysUser findById(Long id);

    @Insert("""
            INSERT INTO sys_user (merchant_id, username, password_hash, nickname, avatar, phone, email,
                                  status, created_at, updated_at, deleted)
            VALUES (#{merchantId}, #{username}, #{passwordHash}, #{nickname}, #{avatar}, #{phone}, #{email},
                    #{status}, #{createdAt}, #{updatedAt}, #{deleted})
            """)
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(SysUser user);

    @Update("""
            UPDATE sys_user
            SET password_hash = #{passwordHash}, updated_at = #{updatedAt}
            WHERE id = #{id}
            """)
    int updatePassword(@Param("id") Long id,
                       @Param("passwordHash") String passwordHash,
                       @Param("updatedAt") Instant updatedAt);

    @Update("UPDATE sys_user SET last_login_at = #{lastLoginAt} WHERE id = #{id}")
    int updateLastLogin(@Param("id") Long id, @Param("lastLoginAt") Instant lastLoginAt);
}
