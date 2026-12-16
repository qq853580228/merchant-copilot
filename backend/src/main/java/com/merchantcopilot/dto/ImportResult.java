package com.merchantcopilot.dto;

import java.util.List;

/** 导入结果（PRODUCT_PLAN 1.2：{inserted, errors:[{row, reason}]}；row 为 Excel 表头行=1 的行号） */
public record ImportResult(int inserted, List<RowError> errors) {

    public record RowError(int row, String reason) {
    }
}
