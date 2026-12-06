package com.merchantcopilot.persistence;

import com.merchantcopilot.model.SysRefreshToken;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface SysRefreshTokenMapper {

    @Insert("""
            INSERT INTO sys_refresh_token (user_id, token, expires_at, revoked, created_at)
            VALUES (#{userId}, #{token}, #{expiresAt}, #{revoked}, #{createdAt})
            """)
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(SysRefreshToken refreshToken);

    @Select("""
            SELECT id, user_id, token, expires_at, revoked, created_at
            FROM sys_refresh_token
            WHERE token = #{token}
            """)
    SysRefreshToken findByToken(String token);

    @Update("UPDATE sys_refresh_token SET revoked = 1 WHERE id = #{id}")
    int revokeById(Long id);

    @Update("UPDATE sys_refresh_token SET revoked = 1 WHERE user_id = #{userId} AND revoked = 0")
    int revokeAllByUserId(Long userId);
}
