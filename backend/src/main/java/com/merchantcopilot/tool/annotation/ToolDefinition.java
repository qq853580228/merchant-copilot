package com.merchantcopilot.tool.annotation;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/** 注解驱动工具注册：扫描该方法自动生成 JSON Schema 供模型 tool-call */
@Target(ElementType.METHOD)
@Retention(RetentionPolicy.RUNTIME)
public @interface ToolDefinition {

    String name();

    String description();

    boolean requiresAuth() default true;
}