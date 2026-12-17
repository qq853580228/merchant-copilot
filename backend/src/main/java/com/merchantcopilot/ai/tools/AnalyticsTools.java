package com.merchantcopilot.ai.tools;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.json.JsonMapper;
import com.merchantcopilot.security.MerchantContext;
import com.merchantcopilot.service.AnalyticsService;
import org.springframework.ai.tool.ToolCallback;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.ai.tool.method.MethodToolCallbackProvider;
import org.springframework.stereotype.Component;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.List;

/**
 * 经营分析工具集（PRODUCT_PLAN 1.4）：Spring AI 原生 @Tool 注册 4 个工具，
 * 供模型按需查询本商户数据。租户一律取自 MerchantContext，不接受模型传入 merchantId。
 * 日期参数为 yyyy-MM-dd 字符串，解析失败/区间倒置以错误 JSON 返回给模型自行纠正。
 */
@Component
public class AnalyticsTools {

    private static final Logger log = LoggerFactory.getLogger(AnalyticsTools.class);

    private static final ObjectMapper MAPPER = JsonMapper.builder().findAndAddModules()
            .disable(com.fasterxml.jackson.databind.SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)
            .build();

    /** 排行工具固定返回条数（与看板默认 limit 一致） */
    private static final int RANKING_LIMIT = 10;

    private final AnalyticsService analyticsService;
    private final List<ToolCallback> callbacks;

    public AnalyticsTools(AnalyticsService analyticsService) {
        this.analyticsService = analyticsService;
        this.callbacks = List.of(MethodToolCallbackProvider.builder().toolObjects(this).build().getToolCallbacks());
    }

    /** 暴露给模型的工具定义（名称/描述/参数 schema 由 @Tool 元数据生成） */
    public List<ToolCallback> callbacks() {
        return callbacks;
    }

    /**
     * 执行一次工具调用：按名称匹配回调并调用。
     * 任何失败（未知工具/参数非法/内部异常）都转为 {"error": "..."} 结果回传模型，让模型自行纠正，不中断流式链路。
     */
    public String execute(String toolName, String argumentsJson) {
        ToolCallback callback = callbacks.stream()
                .filter(candidate -> candidate.getToolDefinition().name().equals(toolName))
                .findFirst()
                .orElse(null);
        if (callback == null) {
            log.warn("模型请求了未知工具: {}", toolName);
            return errorJson("未知工具: " + toolName);
        }
        try {
            return callback.call(argumentsJson == null ? "{}" : argumentsJson);
        } catch (Exception e) {
            log.warn("工具执行失败: {} - {}", toolName, e.getMessage());
            return errorJson(e.getMessage() == null ? "工具执行失败" : e.getMessage());
        }
    }

    /** 错误信息转为合法 JSON：剥离引号/换行，避免破坏结果结构 */
    private static String errorJson(String message) {
        String safe = message.replaceAll("[\"\\\n\r\t]", " ").trim();
        return "{\"error\":\"" + safe + "\"}";
    }

    @Tool(name = "get_sales_summary",
          description = "查询指定日期区间的销售汇总：销售额、订单数、客单价、成本、毛利")
    public String getSalesSummary(@ToolParam(description = "开始日期 yyyy-MM-dd") String dateFrom,
            @ToolParam(description = "结束日期 yyyy-MM-dd") String dateTo) {
        Range range = parseRange(dateFrom, dateTo);
        return toJson(analyticsService.getSummary(range.from, range.to, MerchantContext.current()));
    }

    @Tool(name = "get_sales_trend", description = "查询指定日期区间的按日销售趋势")
    public String getSalesTrend(@ToolParam(description = "开始日期 yyyy-MM-dd") String dateFrom,
            @ToolParam(description = "结束日期 yyyy-MM-dd") String dateTo) {
        Range range = parseRange(dateFrom, dateTo);
        return toJson(analyticsService.getTrend(range.from, range.to, MerchantContext.current()));
    }

    @Tool(name = "get_store_ranking", description = "查询指定日期区间内各门店销售额排名")
    public String getStoreRanking(@ToolParam(description = "开始日期 yyyy-MM-dd") String dateFrom,
            @ToolParam(description = "结束日期 yyyy-MM-dd") String dateTo) {
        Range range = parseRange(dateFrom, dateTo);
        return toJson(analyticsService.getStores(range.from, range.to, RANKING_LIMIT, MerchantContext.current()));
    }

    @Tool(name = "get_product_ranking", description = "查询指定日期区间内各商品销售额排名")
    public String getProductRanking(@ToolParam(description = "开始日期 yyyy-MM-dd") String dateFrom,
            @ToolParam(description = "结束日期 yyyy-MM-dd") String dateTo) {
        Range range = parseRange(dateFrom, dateTo);
        return toJson(analyticsService.getProducts(range.from, range.to, RANKING_LIMIT, MerchantContext.current()));
    }

    /** 工具结果统一序列化为 JSON 字符串返回 */
    private static String toJson(Object value) {
        try {
            return MAPPER.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            return errorJson("结果序列化失败: " + e.getMessage());
        }
    }

    private record Range(LocalDate from, LocalDate to) {
    }

    /** 解析并校验日期区间；非法输入抛出，由 ChatService 转为错误 JSON 回传模型 */
    private static Range parseRange(String dateFrom, String dateTo) {
        if (dateFrom == null || dateFrom.isBlank() || dateTo == null || dateTo.isBlank()) {
            throw new IllegalArgumentException("date_from 与 date_to 均为必填，格式 yyyy-MM-dd");
        }
        LocalDate from;
        LocalDate to;
        try {
            from = LocalDate.parse(dateFrom.trim());
            to = LocalDate.parse(dateTo.trim());
        } catch (DateTimeParseException e) {
            throw new IllegalArgumentException("日期格式错误，应为 yyyy-MM-dd: " + dateFrom + " ~ " + dateTo);
        }
        if (from.isAfter(to)) {
            throw new IllegalArgumentException("date_from 不能晚于 date_to: " + dateFrom + " > " + dateTo);
        }
        return new Range(from, to);
    }
}
