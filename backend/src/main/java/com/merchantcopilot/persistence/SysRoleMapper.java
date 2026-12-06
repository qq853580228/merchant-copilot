package com.merchantcopilot.persistence;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface SysRoleMapper {

    @Select("""
            SELECT r.role_code
            FROM sys_role r
            JOIN sys_user_role ur ON ur.role_id = r.id
            WHERE ur.user_id = #{userId} AND r.deleted = 0
            """)
    List<String> findRoleCodesByUserId(Long userId);

    @Select("SELECT id FROM sys_role WHERE role_code = #{roleCode} AND deleted = 0")
    Long findIdByCode(String roleCode);
}
