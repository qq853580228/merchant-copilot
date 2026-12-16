package com.merchantcopilot.service;

import com.merchantcopilot.dto.ImportResult;
import com.merchantcopilot.exception.AuthException;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.DateUtil;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.web.multipart.MultipartFile;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;

/**
 * Excel 导入解析（PRODUCT_PLAN 1.2）：模板生成 + 逐行读取校验。
 * 表头固定第 1 行，数据从第 2 行起；每行最多记一条错误，合法行进入入库清单。
 * 纯静态工具，无 Spring 依赖——事务与入库在 {@link ImportService}。
 */
final class ImportExcelParser {

    /** 模板列（表头固定，顺序即列序） */
    static final String[] HEADERS = {"日期", "门店名称", "商品名称", "数量", "销售额", "成本"};

    private static final int COLUMN_COUNT = HEADERS.length;
    private static final DateTimeFormatter DATE_FORMAT = DateTimeFormatter.ofPattern("yyyy-MM-dd");

    private ImportExcelParser() {
    }

    /** 空工作簿 + 表头行 */
    static byte[] template() {
        try (XSSFWorkbook workbook = new XSSFWorkbook()) {
            Row header = workbook.createSheet("数据").createRow(0);
            for (int i = 0; i < COLUMN_COUNT; i++) {
                header.createCell(i).setCellValue(HEADERS[i]);
            }
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            workbook.write(out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new IllegalStateException("生成导入模板失败", e);
        }
    }

    /** 解析上传文件：返回合法行清单与错误明细（错误行跳过，不进入清单） */
    static Parsed parse(MultipartFile file) {
        List<ImportResult.RowError> errors = new ArrayList<>();
        List<SalesRow> rows = parseRows(file, errors);
        return new Parsed(rows, errors);
    }

    private static List<SalesRow> parseRows(MultipartFile file, List<ImportResult.RowError> errors) {
        Workbook workbook = openWorkbook(file);
        try {
            List<SalesRow> rows = new ArrayList<>();
            Sheet sheet = workbook.getNumberOfSheets() == 0 ? null : workbook.getSheetAt(0);
            if (sheet == null) {
                return rows;
            }
            for (int index = 1; index <= sheet.getLastRowNum(); index++) {
                int excelRow = index + 1; // Excel 行号（表头占第 1 行）
                Cell[] cells = readCells(sheet.getRow(index));
                if (isBlankRow(cells)) {
                    continue;
                }
                SalesRow row = validateRow(excelRow, cells, errors);
                if (row != null) {
                    rows.add(row);
                }
            }
            return rows;
        } finally {
            try {
                workbook.close();
            } catch (IOException ignored) {
                // 数据已读完，关闭失败不影响导入
            }
        }
    }

    /** POI 对非 Excel 内容抛 IOException/InvalidFormatException/POIXMLException 等，统一转 400 */
    private static Workbook openWorkbook(MultipartFile file) {
        try (InputStream in = file.getInputStream()) {
            return WorkbookFactory.create(in);
        } catch (Exception e) {
            throw AuthException.badRequest("INVALID_EXCEL_FILE", "文件无法解析，请使用模板填写后上传 .xlsx 文件");
        }
    }

    private static Cell[] readCells(Row row) {
        Cell[] cells = new Cell[COLUMN_COUNT];
        if (row == null) {
            return cells;
        }
        for (int i = 0; i < COLUMN_COUNT; i++) {
            cells[i] = row.getCell(i);
        }
        return cells;
    }

    /** 全空（缺失/空串/空白单元格）的行静默跳过，不计入错误 */
    private static boolean isBlankRow(Cell[] cells) {
        for (Cell cell : cells) {
            CellType type = effectiveType(cell);
            if (type == CellType.STRING) {
                if (!cell.getStringCellValue().trim().isEmpty()) {
                    return false;
                }
            } else if (type != CellType.BLANK) {
                return false;
            }
        }
        return true;
    }

    /** 公式单元格取缓存结果类型（模板不含公式，但用户可能自行添加） */
    private static CellType effectiveType(Cell cell) {
        if (cell == null) {
            return CellType.BLANK;
        }
        return cell.getCellType() == CellType.FORMULA ? cell.getCachedFormulaResultType() : cell.getCellType();
    }

    /** 校验一行；失败记一条错误并返回 null（每行最多一个 reason） */
    private static SalesRow validateRow(int excelRow, Cell[] cells, List<ImportResult.RowError> errors) {
        try {
            LocalDate date = readDate(cells[0]);
            String storeName = readName(cells[1], "门店名称");
            String productName = readName(cells[2], "商品名称");
            int quantity = readInt(cells[3], "数量");
            BigDecimal salesAmount = readDecimal(cells[4], "销售额");
            BigDecimal costAmount = readDecimal(cells[5], "成本");
            return new SalesRow(excelRow, date, storeName, productName, quantity, salesAmount, costAmount);
        } catch (RowInvalidException e) {
            errors.add(new ImportResult.RowError(excelRow, e.getMessage()));
            return null;
        }
    }

    private static LocalDate readDate(Cell cell) {
        CellType type = effectiveType(cell);
        if (type == CellType.NUMERIC && DateUtil.isCellDateFormatted(cell)) {
            return cell.getLocalDateTimeCellValue().toLocalDate();
        }
        if (type == CellType.STRING) {
            try {
                return LocalDate.parse(cell.getStringCellValue().trim(), DATE_FORMAT);
            } catch (DateTimeParseException e) {
                throw new RowInvalidException("日期格式应为 yyyy-MM-dd");
            }
        }
        if (type == CellType.BLANK) {
            throw new RowInvalidException("日期不能为空");
        }
        throw new RowInvalidException("日期格式应为 yyyy-MM-dd");
    }

    private static String readName(Cell cell, String field) {
        CellType type = effectiveType(cell);
        if (type == CellType.STRING) {
            String text = cell.getStringCellValue().trim();
            if (!text.isEmpty()) {
                return text;
            }
            throw new RowInvalidException(field + "不能为空");
        }
        if (type == CellType.NUMERIC) {
            double value = cell.getNumericCellValue();
            return value == Math.rint(value) ? String.valueOf((long) value) : String.valueOf(value);
        }
        throw new RowInvalidException(field + "不能为空");
    }

    private static int readInt(Cell cell, String field) {
        CellType type = effectiveType(cell);
        if (type == CellType.NUMERIC) {
            double value = cell.getNumericCellValue();
            if (value == Math.rint(value) && value >= Integer.MIN_VALUE && value <= Integer.MAX_VALUE) {
                return (int) value;
            }
            throw new RowInvalidException(field + "必须为整数");
        }
        if (type == CellType.STRING) {
            String text = cell.getStringCellValue().trim();
            if (text.isEmpty()) {
                throw new RowInvalidException(field + "不能为空");
            }
            try {
                return Integer.parseInt(text);
            } catch (NumberFormatException e) {
                throw new RowInvalidException(field + "必须为整数");
            }
        }
        throw new RowInvalidException(field + "不能为空");
    }

    private static BigDecimal readDecimal(Cell cell, String field) {
        CellType type = effectiveType(cell);
        if (type == CellType.NUMERIC) {
            return BigDecimal.valueOf(cell.getNumericCellValue()).setScale(2, RoundingMode.HALF_UP);
        }
        if (type == CellType.STRING) {
            String text = cell.getStringCellValue().trim();
            if (text.isEmpty()) {
                throw new RowInvalidException(field + "不能为空");
            }
            try {
                return new BigDecimal(text).setScale(2, RoundingMode.HALF_UP);
            } catch (NumberFormatException e) {
                throw new RowInvalidException(field + "必须为数字");
            }
        }
        throw new RowInvalidException(field + "不能为空");
    }

    /** 行内校验失败：携带用户可读原因，由 {@link #validateRow} 转成 errors 项 */
    private static final class RowInvalidException extends RuntimeException {

        RowInvalidException(String reason) {
            super(reason);
        }
    }

    /** 一行校验结果（excelRow 为 1 起的 Excel 行号） */
    record SalesRow(int excelRow, LocalDate date, String storeName, String productName,
            int quantity, BigDecimal salesAmount, BigDecimal costAmount) {
    }

    /** 解析产物：合法行 + 错误明细 */
    record Parsed(List<SalesRow> rows, List<ImportResult.RowError> errors) {
    }
}
