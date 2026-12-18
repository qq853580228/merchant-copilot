package com.merchantcopilot.controller;

import com.merchantcopilot.dto.ImportBatchPageResponse;
import com.merchantcopilot.dto.ImportResult;
import com.merchantcopilot.security.CurrentUserService;
import com.merchantcopilot.security.MerchantContext;
import com.merchantcopilot.service.ImportService;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/**
 * Excel 导入接口（PRODUCT_PLAN 1.2）：模板下载 / multipart 导入 / 历史分页。
 * 类级 @PreAuthorize 复用 biz_sales（导入归销售数据管理）；
 * 租户从 MerchantContext 取，商户/批次一律限定当前 merchant_id。
 */
@RestController
@RequestMapping("/api/merchant")
@PreAuthorize("hasAuthority('biz_sales')")
public class MerchantImportController {

    private static final MediaType XLSX_MEDIA_TYPE =
            MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");

    private final ImportService importService;
    private final CurrentUserService currentUserService;

    public MerchantImportController(ImportService importService, CurrentUserService currentUserService) {
        this.importService = importService;
        this.currentUserService = currentUserService;
    }

    /** 下载导入模板（表头固定第 1 行） */
    @GetMapping("/import/template")
    public ResponseEntity<byte[]> downloadTemplate() {
        return ResponseEntity.ok()
                .contentType(XLSX_MEDIA_TYPE)
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename("import_template.xlsx").build().toString())
                .body(importService.generateTemplate());
    }

    /** 导入 .xlsx：合法行入库、错误行跳过，响应 {inserted, errors:[{row, reason}]} */
    @PostMapping(value = "/import", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ImportResult importFile(@RequestParam("file") MultipartFile file) {
        return importService.importFile(file, MerchantContext.current(), currentUserService.currentUserId());
    }

    /** 导入历史（分页） */
    @GetMapping("/imports")
    public ImportBatchPageResponse listImports(@RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String createdFrom,
            @RequestParam(required = false) String createdTo) {
        return importService.listImports(MerchantContext.current(), page, size, keyword, createdFrom, createdTo);
    }
}
