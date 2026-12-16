package com.merchantcopilot.tool.service.contract;

import java.lang.reflect.Method;
import java.util.Map;

/** Function Calling 契约：工具注册、Schema 生成、tool-call 执行与结果回灌 */
public interface ToolRegistry {

    void register(Method method, String name, String description);

    /** 自动生成供模型使用的 JSON Schema 列表 */
    String toolsSchemaJson();

    /** 解析模型 tool-call 并执行，返回结构化结果（供 ECharts 渲染） */
    Map<String, Object> execute(String toolName, Map<String, Object> arguments);
}