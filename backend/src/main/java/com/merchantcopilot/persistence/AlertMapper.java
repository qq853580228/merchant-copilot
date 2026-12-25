package com.merchantcopilot.persistence;

import com.merchantcopilot.dto.AlertRuleResponse;
import com.merchantcopilot.dto.NotificationResponse;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.math.BigDecimal;
import java.util.List;

/**
 * 告警规则与站内通知持久化（PRODUCT_PLAN 1.5，T2.1）：
 * 规则与通知一律按 merchant_id 限定租户；通知按 id 倒序取最近 100 条。
 */
@Mapper
public interface AlertMapper {

    @Select("SELECT id, merchant_id, metric, threshold, direction, enabled, created_at "
            + "FROM biz_alert_rule WHERE merchant_id = #{merchantId} ORDER BY id")
    List<AlertRuleResponse> listRules(@Param("merchantId") Long merchantId);

    @Select("SELECT id, merchant_id, metric, threshold, direction, enabled, created_at "
            + "FROM biz_alert_rule WHERE merchant_id = #{merchantId} AND enabled = TRUE ORDER BY id")
    List<AlertRuleResponse> listEnabledRules(@Param("merchantId") Long merchantId);

    @Select("SELECT id, merchant_id, metric, threshold, direction, enabled, created_at "
            + "FROM biz_alert_rule WHERE merchant_id = #{merchantId} AND id = #{id} LIMIT 1")
    AlertRuleResponse findRuleById(@Param("merchantId") Long merchantId, @Param("id") Long id);

    @Insert("INSERT INTO biz_alert_rule (merchant_id, metric, threshold, direction, enabled) "
            + "VALUES (#{merchantId}, #{metric}, #{threshold}, #{direction}, #{enabled})")
    int insertRule(@Param("merchantId") Long merchantId, @Param("metric") String metric,
            @Param("threshold") BigDecimal threshold, @Param("direction") String direction,
            @Param("enabled") Boolean enabled);

    @Update("UPDATE biz_alert_rule SET metric = #{metric}, threshold = #{threshold}, "
            + "direction = #{direction}, enabled = #{enabled} "
            + "WHERE merchant_id = #{merchantId} AND id = #{id}")
    int updateRule(@Param("merchantId") Long merchantId, @Param("id") Long id,
            @Param("metric") String metric, @Param("threshold") BigDecimal threshold,
            @Param("direction") String direction, @Param("enabled") Boolean enabled);

    @Update("DELETE FROM biz_alert_rule WHERE merchant_id = #{merchantId} AND id = #{id}")
    int deleteRule(@Param("merchantId") Long merchantId, @Param("id") Long id);

    @Insert("INSERT INTO biz_notification (merchant_id, title, body) "
            + "VALUES (#{merchantId}, #{title}, #{body})")
    int insertNotification(@Param("merchantId") Long merchantId, @Param("title") String title,
            @Param("body") String body);

    @Select("SELECT id, title, body, read, created_at FROM biz_notification "
            + "WHERE merchant_id = #{merchantId} ORDER BY id DESC LIMIT 100")
    List<NotificationResponse> listNotifications(@Param("merchantId") Long merchantId);

    @Select("SELECT COUNT(*) FROM biz_notification "
            + "WHERE merchant_id = #{merchantId} AND title = #{title} AND read = FALSE")
    long countUnreadByTitle(@Param("merchantId") Long merchantId, @Param("title") String title);

    @Update("UPDATE biz_notification SET read = TRUE WHERE merchant_id = #{merchantId} AND read = FALSE")
    int markAllRead(@Param("merchantId") Long merchantId);
}
