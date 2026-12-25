package com.merchantcopilot.persistence;

import com.merchantcopilot.model.BizImportBatch;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

/**
 * Excel 导入相关持久化（PRODUCT_PLAN 1.2）：
 * 门店/商品按名称匹配（租户内），不存在则新建；批次记录整批一个事务。
 */
@Mapper
public interface ImportMapper {

    @Select("SELECT id FROM biz_store WHERE merchant_id = #{merchantId} AND store_name = #{storeName} LIMIT 1")
    Long findStoreId(@Param("merchantId") Long merchantId, @Param("storeName") String storeName);

    @Insert("INSERT INTO biz_store (merchant_id, store_code, store_name) "
            + "VALUES (#{merchantId}, #{storeCode}, #{storeName})")
    int insertStore(@Param("merchantId") Long merchantId, @Param("storeCode") String storeCode,
            @Param("storeName") String storeName);

    @Select("SELECT id FROM biz_product WHERE merchant_id = #{merchantId} AND product_name = #{productName} LIMIT 1")
    Long findProductId(@Param("merchantId") Long merchantId, @Param("productName") String productName);

    @Insert("INSERT INTO biz_product (merchant_id, sku_code, product_name) "
            + "VALUES (#{merchantId}, #{skuCode}, #{productName})")
    int insertProduct(@Param("merchantId") Long merchantId, @Param("skuCode") String skuCode,
            @Param("productName") String productName);

    @Select("SELECT id FROM biz_sales_daily "
            + "WHERE store_id = #{storeId} AND product_id = #{productId} AND sales_date = #{salesDate} LIMIT 1")
    Long findSalesId(@Param("storeId") Long storeId, @Param("productId") Long productId,
            @Param("salesDate") LocalDate salesDate);

    /** order_count 固定 0：模板无订单数列，导入数据不伪造订单数 */
    @Insert("INSERT INTO biz_sales_daily (merchant_id, store_id, product_id, sales_date, "
            + "sales_quantity, sales_amount, cost_amount, order_count) "
            + "VALUES (#{merchantId}, #{storeId}, #{productId}, #{salesDate}, "
            + "#{quantity}, #{salesAmount}, #{costAmount}, 0)")
    int insertSales(@Param("merchantId") Long merchantId, @Param("storeId") Long storeId,
            @Param("productId") Long productId, @Param("salesDate") LocalDate salesDate,
            @Param("quantity") int quantity, @Param("salesAmount") BigDecimal salesAmount,
            @Param("costAmount") BigDecimal costAmount);

    @Insert("INSERT INTO biz_import_batch (merchant_id, filename, inserted, error_count, errors_json, created_by) "
            + "VALUES (#{merchantId}, #{filename}, #{inserted}, #{errorCount}, #{errorsJson}, #{createdBy})")
    int insertBatch(@Param("merchantId") Long merchantId, @Param("filename") String filename,
            @Param("inserted") int inserted, @Param("errorCount") int errorCount,
            @Param("errorsJson") String errorsJson, @Param("createdBy") Long createdBy);

    @Select("""
            <script>
            SELECT id, merchant_id, filename, inserted, error_count, errors_json, created_by, created_at
            FROM biz_import_batch
            <where>
                <if test="merchantId != null">merchant_id = #{merchantId}</if>
                <if test="keyword != null and keyword != ''">AND filename LIKE CONCAT('%', #{keyword}, '%')</if>
                <if test="createdFrom != null">AND created_at &gt;= CAST(#{createdFrom} AS timestamp)</if>
                <if test="createdTo != null">AND created_at &lt;= CAST(#{createdTo} AS timestamp)</if>
            </where>
            ORDER BY id DESC
            LIMIT #{limit} OFFSET #{offset}
            </script>
            """)
    List<BizImportBatch> findPageByMerchant(@Param("merchantId") Long merchantId,
            @Param("keyword") String keyword, @Param("createdFrom") String createdFrom,
            @Param("createdTo") String createdTo,
            @Param("limit") int limit, @Param("offset") int offset);

    @Select("""
            <script>
            SELECT COUNT(*) FROM biz_import_batch
            <where>
                <if test="merchantId != null">merchant_id = #{merchantId}</if>
                <if test="keyword != null and keyword != ''">AND filename LIKE CONCAT('%', #{keyword}, '%')</if>
                <if test="createdFrom != null">AND created_at &gt;= CAST(#{createdFrom} AS timestamp)</if>
                <if test="createdTo != null">AND created_at &lt;= CAST(#{createdTo} AS timestamp)</if>
            </where>
            </script>
            """)
    long countByMerchant(@Param("merchantId") Long merchantId,
            @Param("keyword") String keyword, @Param("createdFrom") String createdFrom,
            @Param("createdTo") String createdTo);
}
