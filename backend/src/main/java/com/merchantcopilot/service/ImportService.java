package com.merchantcopilot.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.json.JsonMapper;
import com.merchantcopilot.dto.ImportBatchPageResponse;
import com.merchantcopilot.dto.ImportBatchResponse;
import com.merchantcopilot.dto.ImportResult;
import com.merchantcopilot.exception.AuthException;
import com.merchantcopilot.model.BizImportBatch;
import com.merchantcopilot.persistence.ImportMapper;
import com.merchantcopilot.service.ImportExcelParser.Parsed;
import com.merchantcopilot.service.ImportExcelParser.SalesRow;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * Excel 数据导入（PRODUCT_PLAN 1.2）：合法行入库、错误行跳过，
 * 有效行与批次记录整批一个事务；门店/商品按名称匹配，不存在则在该 merchant_id 下新建。
 */
@Service
public class ImportService {

    private static final int MAX_PAGE_SIZE = 100;

    // Spring Boot 4 默认消息转换器是 Jackson 3，容器无 Jackson 2 ObjectMapper Bean，按项目惯例自建
    private static final ObjectMapper MAPPER = JsonMapper.builder().findAndAddModules().build();

    private final ImportMapper importMapper;
    private final AlertService alertService;
    private final AuditLogService auditLogService;

    public ImportService(ImportMapper importMapper, AlertService alertService, AuditLogService auditLogService) {
        this.importMapper = importMapper;
        this.alertService = alertService;
        this.auditLogService = auditLogService;
    }

    /** 模板：空工作簿 + 固定表头行 */
    public byte[] generateTemplate() {
        return ImportExcelParser.template();
    }

    /**
     * 导入一个文件：解析校验 → 合法行入库（含门店/商品自动新建与重复跳过）→ 记批次。
     *
     * @param merchantId 当前租户；null（平台管理员）无商户可导入，拒绝
     * @param createdBy  操作用户 ID（批次审计）
     */
    @Transactional
    public ImportResult importFile(MultipartFile file, Long merchantId, Long createdBy) {
        if (merchantId == null) {
            throw AuthException.badRequest("IMPORT_NO_MERCHANT", "平台管理员无商户数据，请使用商户账号导入");
        }
        Parsed parsed = ImportExcelParser.parse(file);
        List<ImportResult.RowError> errors = new ArrayList<>(parsed.errors());
        int inserted = insertValidRows(parsed.rows(), merchantId, errors);
        errors.sort(Comparator.comparingInt(ImportResult.RowError::row));
        recordBatch(merchantId, sanitizeFilename(file.getOriginalFilename()), inserted, errors, createdBy);
        alertService.checkAndNotify(merchantId);
        auditLogService.record(merchantId, createdBy, null, "IMPORT",
                sanitizeFilename(file.getOriginalFilename()) + "：成功 " + inserted + " 行，失败 " + errors.size() + " 行");
        return new ImportResult(inserted, errors);
    }

    /** 导入历史（分页，按批次倒序）；merchantId 为 null 时不过滤（平台管理员，见 1.1） */
    @Transactional(readOnly = true)
    public ImportBatchPageResponse listImports(Long merchantId, int page, int size,
                                               String keyword, String createdFrom, String createdTo) {
        int safePage = Math.max(page, 0);
        int safeSize = Math.min(Math.max(size, 1), MAX_PAGE_SIZE);
        List<BizImportBatch> rows = importMapper.findPageByMerchant(
                merchantId, keyword, createdFrom, createdTo, safeSize + 1, safePage * safeSize);
        boolean hasMore = rows.size() > safeSize;
        List<BizImportBatch> pageRows = hasMore ? rows.subList(0, safeSize) : rows;
        List<ImportBatchResponse> items = pageRows.stream().map(this::toResponse).toList();
        return new ImportBatchPageResponse(items, safePage, safeSize,
                importMapper.countByMerchant(merchantId, keyword, createdFrom, createdTo), hasMore);
    }

    /** 合法行逐行入库；重复（同门店同商品同日期）记为错误行跳过，避免唯一键冲突整批回滚 */
    private int insertValidRows(List<SalesRow> rows, Long merchantId, List<ImportResult.RowError> errors) {
        Map<String, Long> storeCache = new HashMap<>();
        Map<String, Long> productCache = new HashMap<>();
        int inserted = 0;
        for (SalesRow row : rows) {
            Long storeId = resolveStore(merchantId, row.storeName(), storeCache);
            Long productId = resolveProduct(merchantId, row.productName(), productCache);
            if (importMapper.findSalesId(storeId, productId, row.date()) != null) {
                errors.add(new ImportResult.RowError(row.excelRow(), "该门店该商品当日已有记录，跳过"));
                continue;
            }
            importMapper.insertSales(merchantId, storeId, productId, row.date(),
                    row.quantity(), row.salesAmount(), row.costAmount());
            inserted++;
        }
        return inserted;
    }

    /** 门店按名称匹配，不存在则新建（缓存避免同批重复查询） */
    private Long resolveStore(Long merchantId, String storeName, Map<String, Long> cache) {
        Long cached = cache.get(storeName);
        if (cached != null) {
            return cached;
        }
        Long id = importMapper.findStoreId(merchantId, storeName);
        if (id == null) {
            importMapper.insertStore(merchantId, uniqueCode("IMP"), storeName);
            id = importMapper.findStoreId(merchantId, storeName);
        }
        cache.put(storeName, id);
        return id;
    }

    /** 商品按名称匹配，不存在则新建 */
    private Long resolveProduct(Long merchantId, String productName, Map<String, Long> cache) {
        Long cached = cache.get(productName);
        if (cached != null) {
            return cached;
        }
        Long id = importMapper.findProductId(merchantId, productName);
        if (id == null) {
            importMapper.insertProduct(merchantId, uniqueCode("SKU"), productName);
            id = importMapper.findProductId(merchantId, productName);
        }
        cache.put(productName, id);
        return id;
    }

    private void recordBatch(Long merchantId, String filename, int inserted,
            List<ImportResult.RowError> errors, Long createdBy) {
        importMapper.insertBatch(merchantId, filename, inserted, errors.size(),
                toJson(errors), createdBy);
    }

    private String toJson(List<ImportResult.RowError> errors) {
        try {
            return MAPPER.writeValueAsString(errors);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("序列化导入错误明细失败", e);
        }
    }

    private ImportBatchResponse toResponse(BizImportBatch batch) {
        return new ImportBatchResponse(batch.getId(), batch.getFilename(), batch.getInserted(),
                batch.getErrorCount(), batch.getCreatedAt());
    }

    /** store_code / sku_code 全局唯一（MySQL NOT NULL UNIQUE），用随机码避免跨租户撞号 */
    private static String uniqueCode(String prefix) {
        return prefix + UUID.randomUUID().toString().replace("-", "").substring(0, 16)
                .toUpperCase(Locale.ROOT);
    }

    /** 去除路径成分并截断到列宽，空名兜底 */
    private static String sanitizeFilename(String original) {
        String name = original == null ? "" : original;
        int slash = Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\'));
        if (slash >= 0) {
            name = name.substring(slash + 1);
        }
        if (name.isBlank()) {
            name = "upload.xlsx";
        }
        return name.length() > 255 ? name.substring(0, 255) : name;
    }
}
