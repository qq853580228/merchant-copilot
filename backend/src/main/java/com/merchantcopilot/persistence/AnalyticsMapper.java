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

@Mapper
public interface AnalyticsMapper {

    @Select("""
            SELECT COALESCE(SUM(sales_amount), 0) AS sales_amount,
                   COALESCE(SUM(cost_amount), 0) AS cost_amount,
                   COALESCE(SUM(sales_amount - cost_amount), 0) AS profit,
                   COALESCE(SUM(order_count), 0) AS order_count,
                   COUNT(DISTINCT store_id) AS store_count,
                   COUNT(DISTINCT product_id) AS product_count
            FROM biz_sales_daily
            WHERE sales_date BETWEEN #{startDate} AND #{endDate}
            """)
    SalesAggregate summary(@Param("startDate") LocalDate startDate, @Param("endDate") LocalDate endDate);

    @Select("""
            SELECT sales_date AS date,
                   COALESCE(SUM(sales_amount), 0) AS sales_amount,
                   COALESCE(SUM(sales_amount - cost_amount), 0) AS profit,
                   COALESCE(SUM(order_count), 0) AS order_count
            FROM biz_sales_daily
            WHERE sales_date BETWEEN #{startDate} AND #{endDate}
            GROUP BY sales_date
            ORDER BY sales_date ASC
            """)
    List<TrendPoint> trend(@Param("startDate") LocalDate startDate, @Param("endDate") LocalDate endDate);

    @Select("""
            SELECT s.id AS store_id, s.store_name AS store_name, s.region AS region,
                   COALESCE(SUM(d.sales_amount), 0) AS sales_amount,
                   COALESCE(SUM(d.sales_amount - d.cost_amount), 0) AS profit,
                   COALESCE(SUM(d.order_count), 0) AS order_count
            FROM biz_store s
            LEFT JOIN biz_sales_daily d
                   ON d.store_id = s.id AND d.sales_date BETWEEN #{startDate} AND #{endDate}
            GROUP BY s.id, s.store_name, s.region
            ORDER BY sales_amount DESC
            LIMIT #{limit}
            """)
    List<StoreRankingItem> stores(@Param("startDate") LocalDate startDate,
                                  @Param("endDate") LocalDate endDate,
                                  @Param("limit") int limit);

    @Select("""
            SELECT p.id AS product_id, p.product_name AS product_name, p.category AS category,
                   COALESCE(SUM(d.sales_quantity), 0) AS sales_quantity,
                   COALESCE(SUM(d.sales_amount), 0) AS sales_amount,
                   COALESCE(SUM(d.sales_amount - d.cost_amount), 0) AS profit
            FROM biz_product p
            LEFT JOIN biz_sales_daily d
                   ON d.product_id = p.id AND d.sales_date BETWEEN #{startDate} AND #{endDate}
            GROUP BY p.id, p.product_name, p.category
            ORDER BY sales_amount DESC
            LIMIT #{limit}
            """)
    List<ProductRankingItem> products(@Param("startDate") LocalDate startDate,
                                      @Param("endDate") LocalDate endDate,
                                      @Param("limit") int limit);

    @Select("""
            SELECT s.region AS region,
                   COALESCE(SUM(d.sales_amount), 0) AS sales_amount,
                   COALESCE(SUM(d.sales_amount - d.cost_amount), 0) AS profit
            FROM biz_store s
            LEFT JOIN biz_sales_daily d
                   ON d.store_id = s.id AND d.sales_date BETWEEN #{startDate} AND #{endDate}
            WHERE s.region IS NOT NULL
            GROUP BY s.region
            ORDER BY sales_amount DESC
            """)
    List<RegionItem> regions(@Param("startDate") LocalDate startDate, @Param("endDate") LocalDate endDate);
}
