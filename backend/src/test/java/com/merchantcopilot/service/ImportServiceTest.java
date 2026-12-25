package com.merchantcopilot.service;

import com.merchantcopilot.dto.ImportBatchPageResponse;
import com.merchantcopilot.dto.ImportResult;
import com.merchantcopilot.exception.AuthException;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Date;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * T0.4 Excel 导入（PRODUCT_PLAN 1.2）：
 * 合法 3 行 + 非法 1 行 → inserted=3、errors 含行号、非法日期不入库；
 * 另覆盖模板表头、重复行跳过、历史分页与批次记录。
 */
// 独立 H2 库名：schema.sql 对共享库重复执行会报表已存在（参照 TenantSchemaIntegrationTest）
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:t04_import_test;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1"
})
@ActiveProfiles("test")
class ImportServiceTest {

    private static final String[] HEADERS = {"日期", "门店名称", "商品名称", "数量", "销售额", "成本"};

    @Autowired
    private ImportService importService;
    @Autowired
    private JdbcTemplate jdbcTemplate;

    /** 验收：合法 3 行 + 非法 1 行 → inserted=3、errors 含行号；非法日期不入库 */
    @Test
    void validThreeRowsInsertedAndInvalidDateSkipped() throws Exception {
        long merchantId = 990001L;
        MockMultipartFile file = new MockMultipartFile("file", "data.xlsx",
                "application/octet-stream", workbookWithFourDataRows());

        ImportResult result = importService.importFile(file, merchantId, 1L);

        assertThat(result.inserted()).isEqualTo(3);
        assertThat(result.errors()).hasSize(1);
        assertThat(result.errors().get(0).row()).isEqualTo(5);
        assertThat(result.errors().get(0).reason()).contains("日期");

        // 非法日期不入库：该商户名下销售行恰为 3 条
        Integer salesRows = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM biz_sales_daily WHERE merchant_id = ?", Integer.class, merchantId);
        assertThat(salesRows).isEqualTo(3);

        // 门店/商品按名称新建（甲店 2 条、乙店 1 条 → 2 个门店，2 个商品）
        Integer stores = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM biz_store WHERE merchant_id = ?", Integer.class, merchantId);
        assertThat(stores).isEqualTo(2);

        // 批次记录：inserted=3、error_count=1、errors_json 含行号 5
        Integer batchInserted = jdbcTemplate.queryForObject(
                "SELECT inserted FROM biz_import_batch WHERE merchant_id = ?", Integer.class, merchantId);
        Integer batchErrors = jdbcTemplate.queryForObject(
                "SELECT error_count FROM biz_import_batch WHERE merchant_id = ?", Integer.class, merchantId);
        String errorsJson = jdbcTemplate.queryForObject(
                "SELECT errors_json FROM biz_import_batch WHERE merchant_id = ?", String.class, merchantId);
        assertThat(batchInserted).isEqualTo(3);
        assertThat(batchErrors).isEqualTo(1);
        assertThat(errorsJson).contains("\"row\":5");

        // 历史分页可查到该批次
        ImportBatchPageResponse history = importService.listImports(merchantId, 0, 10, null, null, null);
        assertThat(history.total()).isEqualTo(1);
        assertThat(history.items().get(0).filename()).isEqualTo("data.xlsx");
        assertThat(history.items().get(0).inserted()).isEqualTo(3);
        assertThat(history.items().get(0).errorCount()).isEqualTo(1);
    }

    /** T3.4：filename LIKE + created_at 闭区间过滤 */
    @Test
    void importHistoryFiltersByFilenameAndTime() throws Exception {
        long merchantId = 990003L;
        MockMultipartFile file = new MockMultipartFile("file", "t34_filter.xlsx",
                "application/octet-stream", workbookWithFourDataRows());
        importService.importFile(file, merchantId, 1L);

        assertThat(importService.listImports(merchantId, 0, 10, "t34_filter", null, null).total()).isEqualTo(1);
        assertThat(importService.listImports(merchantId, 0, 10, "no_such_file", null, null).total()).isZero();

        assertThat(importService.listImports(merchantId, 0, 10, null,
                "2000-01-01 00:00:00", "2100-01-01 00:00:00").total()).isEqualTo(1);
        assertThat(importService.listImports(merchantId, 0, 10, null,
                "2100-01-01 00:00:00", null).total()).isZero();
    }

    /** 模板：空工作簿 + 第 1 行固定表头 */
    @Test
    void templateContainsFixedHeaderRow() throws IOException {
        byte[] bytes = importService.generateTemplate();
        try (Workbook workbook = WorkbookFactory.create(new ByteArrayInputStream(bytes))) {
            Row header = workbook.getSheetAt(0).getRow(0);
            assertThat(header).isNotNull();
            for (int i = 0; i < HEADERS.length; i++) {
                assertThat(header.getCell(i).getStringCellValue()).isEqualTo(HEADERS[i]);
            }
            assertThat(header.getLastCellNum()).isEqualTo((short) HEADERS.length);
        }
    }

    /** 重复导入同一文件：同门店同商品同日期记为错误行跳过，不触发唯一键回滚 */
    @Test
    void duplicateRowsSkippedAsErrors() throws Exception {
        long merchantId = 990002L;
        byte[] bytes = workbookWithFourDataRows();

        ImportResult first = importService.importFile(
                new MockMultipartFile("file", "data.xlsx", "application/octet-stream", bytes),
                merchantId, 1L);
        ImportResult second = importService.importFile(
                new MockMultipartFile("file", "data.xlsx", "application/octet-stream", bytes),
                merchantId, 1L);

        assertThat(first.inserted()).isEqualTo(3);
        assertThat(second.inserted()).isEqualTo(0);
        // 3 条重复（行 2~4）+ 1 条非法日期（行 5），按行号排序
        assertThat(second.errors()).hasSize(4);
        assertThat(second.errors().subList(0, 3)).allSatisfy(error -> {
            assertThat(error.row()).isBetween(2, 4);
            assertThat(error.reason()).contains("已有记录");
        });
        assertThat(second.errors().get(3).row()).isEqualTo(5);
        assertThat(second.errors().get(3).reason()).contains("日期");
        Integer salesRows = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM biz_sales_daily WHERE merchant_id = ?", Integer.class, merchantId);
        assertThat(salesRows).isEqualTo(3);
    }

    /** 平台管理员（merchantId=null）无商户可导入，拒绝而非落到公共租户 */
    @Test
    void platformAdminImportRejected() throws Exception {
        MockMultipartFile file = new MockMultipartFile("file", "data.xlsx",
                "application/octet-stream", workbookWithFourDataRows());
        assertThatThrownBy(() -> importService.importFile(file, null, 1L))
                .isInstanceOf(AuthException.class)
                .hasMessageContaining("平台管理员");
    }

    /**
     * 表头 + 4 行数据：行2/3/4 合法（覆盖字符串与数值/日期格式单元格），行5 非法日期。
     * Excel 行号（1 起）：表头=1，数据=2..5。
     */
    private static byte[] workbookWithFourDataRows() throws IOException {
        try (XSSFWorkbook workbook = new XSSFWorkbook()) {
            Sheet sheet = workbook.createSheet();
            Row header = sheet.createRow(0);
            for (int i = 0; i < HEADERS.length; i++) {
                header.createCell(i).setCellValue(HEADERS[i]);
            }

            // 行 2：全字符串单元格
            Row row2 = sheet.createRow(1);
            row2.createCell(0).setCellValue("2026-12-01");
            row2.createCell(1).setCellValue("导入甲店");
            row2.createCell(2).setCellValue("导入拿铁");
            row2.createCell(3).setCellValue("2");
            row2.createCell(4).setCellValue("100.5");
            row2.createCell(5).setCellValue("40");

            // 行 3：日期格式单元格 + 数值单元格
            CellStyle dateStyle = workbook.createCellStyle();
            dateStyle.setDataFormat(workbook.getCreationHelper().createDataFormat().getFormat("yyyy-mm-dd"));
            Row row3 = sheet.createRow(2);
            Cell dateCell = row3.createCell(0);
            dateCell.setCellValue(Date.from(LocalDate.of(2026, 12, 1)
                    .atStartOfDay(ZoneId.systemDefault()).toInstant()));
            dateCell.setCellStyle(dateStyle);
            row3.createCell(1).setCellValue("导入甲店");
            row3.createCell(2).setCellValue("导入蛋挞");
            row3.createCell(3).setCellValue(3);
            row3.createCell(4).setCellValue(60);
            row3.createCell(5).setCellValue(20);

            // 行 4：另一门店另一日期
            Row row4 = sheet.createRow(3);
            row4.createCell(0).setCellValue("2026-12-02");
            row4.createCell(1).setCellValue("导入乙店");
            row4.createCell(2).setCellValue("导入拿铁");
            row4.createCell(3).setCellValue(1);
            row4.createCell(4).setCellValue(50);
            row4.createCell(5).setCellValue(20);

            // 行 5：非法日期（错误行）
            Row row5 = sheet.createRow(4);
            row5.createCell(0).setCellValue("不是日期");
            row5.createCell(1).setCellValue("导入乙店");
            row5.createCell(2).setCellValue("导入拿铁");
            row5.createCell(3).setCellValue(1);
            row5.createCell(4).setCellValue(50);
            row5.createCell(5).setCellValue(20);

            ByteArrayOutputStream out = new ByteArrayOutputStream();
            workbook.write(out);
            return out.toByteArray();
        }
    }
}
