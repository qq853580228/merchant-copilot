package com.merchantcopilot.persistence;

import com.merchantcopilot.model.SysMerchant;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Options;

@Mapper
public interface SysMerchantMapper {

    @Insert("""
            INSERT INTO sys_merchant (name, status, created_at)
            VALUES (#{name}, #{status}, #{createdAt})
            """)
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(SysMerchant merchant);
}
