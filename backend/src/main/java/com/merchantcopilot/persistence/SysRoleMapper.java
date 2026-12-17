package com.merchantcopilot.persistence;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;

import java.util.List;
import java.util.Map;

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

    @Select("SELECT id, role_code AS code, role_name AS name FROM sys_role WHERE deleted = 0 ORDER BY id")
    List<Map<String, Object>> findAllRoles();
}
