package com.merchantcopilot.persistence;

import com.merchantcopilot.dto.ProductRankingItem;
import com.merchantcopilot.dto.RegionItem;
import com.merchantcopilot.dto.SalesAggregate;
import com.merchantcopilot.dto.StoreRankingItem;
import com.merchantcopilot.dto.TrendPoint;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.time.LocalDate;
import java.util.List;

/**
 * 经营分析聚合查询（PRODUCT_PLAN 1.1 租户过滤）：
 * 每条 SQL 第一个过滤条件即 merchant_id = #{merchantId}；
 * merchantId 为 null（平台管理员）时该条件不拼入——仅 /api/analytics 且 admin 可走此分支。
 */
@Mapper
public interface AnalyticsMapper {

    @Select("""
            <script>
            SELECT COALESCE(SUM(sales_amount), 0) AS sales_amount,
                   COALESCE(SUM(cost_amount), 0) AS cost_amount,
                   COALESCE(SUM(sales_amount - cost_amount), 0) AS profit,
                   COALESCE(SUM(order_count), 0) AS order_count,
                   COUNT(DISTINCT store_id) AS store_count,
                   COUNT(DISTINCT product_id) AS product_count
            FROM biz_sales_daily
            <where>
                <if test="merchantId != null">merchant_id = #{merchantId} AND</if>
                sales_date BETWEEN #{startDate} AND #{endDate}
            </where>
            </script>
            """)
    SalesAggregate summary(@Param("merchantId") Long merchantId,
                           @Param("startDate") LocalDate startDate,
                           @Param("endDate") LocalDate endDate);

    @Select("""
            <script>
            SELECT sales_date AS date,
                   COALESCE(SUM(sales_amount), 0) AS sales_amount,
                   COALESCE(SUM(sales_amount - cost_amount), 0) AS profit,
                   COALESCE(SUM(order_count), 0) AS order_count
            FROM biz_sales_daily
            <where>
                <if test="merchantId != null">merchant_id = #{merchantId} AND</if>
                sales_date BETWEEN #{startDate} AND #{endDate}
            </where>
            GROUP BY sales_date
            ORDER BY sales_date ASC
            </script>
            """)
    List<TrendPoint> trend(@Param("merchantId") Long merchantId,
                           @Param("startDate") LocalDate startDate,
                           @Param("endDate") LocalDate endDate);

    @Select("""
            <script>
            SELECT s.id AS store_id, s.store_name AS store_name, s.region AS region,
                   COALESCE(SUM(d.sales_amount), 0) AS sales_amount,
                   COALESCE(SUM(d.sales_amount - d.cost_amount), 0) AS profit,
                   COALESCE(SUM(d.order_count), 0) AS order_count
            FROM biz_store s
            LEFT JOIN biz_sales_daily d
                   ON d.store_id = s.id AND d.sales_date BETWEEN #{startDate} AND #{endDate}
            <where>
                <if test="merchantId != null">s.merchant_id = #{merchantId}</if>
            </where>
            GROUP BY s.id, s.store_name, s.region
            ORDER BY sales_amount DESC
            LIMIT #{limit}
            </script>
            """)
    List<StoreRankingItem> stores(@Param("merchantId") Long merchantId,
                                  @Param("startDate") LocalDate startDate,
                                  @Param("endDate") LocalDate endDate,
                                  @Param("limit") int limit);

    @Select("""
            <script>
            SELECT p.id AS product_id, p.product_name AS product_name, p.category AS category,
                   COALESCE(SUM(d.sales_quantity), 0) AS sales_quantity,
                   COALESCE(SUM(d.sales_amount), 0) AS sales_amount,
                   COALESCE(SUM(d.sales_amount - d.cost_amount), 0) AS profit
            FROM biz_product p
            LEFT JOIN biz_sales_daily d
                   ON d.product_id = p.id AND d.sales_date BETWEEN #{startDate} AND #{endDate}
            <where>
                <if test="merchantId != null">p.merchant_id = #{merchantId}</if>
            </where>
            GROUP BY p.id, p.product_name, p.category
            ORDER BY sales_amount DESC
            LIMIT #{limit}
            </script>
            """)
    List<ProductRankingItem> products(@Param("merchantId") Long merchantId,
                                      @Param("startDate") LocalDate startDate,
                                      @Param("endDate") LocalDate endDate,
                                      @Param("limit") int limit);

    @Select("""
            <script>
            SELECT s.region AS region,
                   COALESCE(SUM(d.sales_amount), 0) AS sales_amount,
                   COALESCE(SUM(d.sales_amount - d.cost_amount), 0) AS profit
            FROM biz_store s
            LEFT JOIN biz_sales_daily d
                   ON d.store_id = s.id AND d.sales_date BETWEEN #{startDate} AND #{endDate}
            <where>
                <if test="merchantId != null">s.merchant_id = #{merchantId} AND</if>
                s.region IS NOT NULL
            </where>
            GROUP BY s.region
            ORDER BY sales_amount DESC
            </script>
            """)
    List<RegionItem> regions(@Param("merchantId") Long merchantId,
                             @Param("startDate") LocalDate startDate,
                             @Param("endDate") LocalDate endDate);
}
