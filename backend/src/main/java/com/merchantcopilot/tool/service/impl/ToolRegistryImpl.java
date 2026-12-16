package com.merchantcopilot.tool.service.impl;

import com.merchantcopilot.tool.service.contract.ToolRegistry;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;

import java.lang.reflect.Method;
import java.util.Map;

/** 骨架：后续接入 AnalyticsService 经营分析工具 */
@Service
@ConditionalOnProperty(prefix = "app.ai.tool", name = "enabled", havingValue = "true", matchIfMissing = true)
public class ToolRegistryImpl implements ToolRegistry {

    @Override
    public void register(Method method, String name, String description) {
        // TODO: 反射解析参数类型，生成 JSON Schema 并缓存
    }

    @Override
    public String toolsSchemaJson() {
        // TODO: 汇总已注册工具的 JSON Schema
        return "[]";
    }

    @Override
    public Map<String, Object> execute(String toolName, Map<String, Object> arguments) {
        // TODO: 校验参数 → 调用 AnalyticsService → 结果回灌消息上下文
        return Map.of();
    }
}