/// <reference types="vite/client" />

declare const __APP_BUILD_VERSION__: string;

interface ImportMetaEnv {
  /** 后端 API 基础地址，留空则走 Vite 代理 /api */
  readonly VITE_API_BASE_URL?: string;
  /** 后端健康检查路径 */
  readonly VITE_HEALTH_URL?: string;
  /** 是否启用演示登录（true 时不调用后端登录接口，直接写入模拟 token） */
  readonly VITE_DEMO_AUTH?: string;
  /** 应用全名，与 index.html 的 %VITE_APP_TITLE% 同源 */
  readonly VITE_APP_TITLE: string;
  /** 集成冒烟测试用：被直连的后端地址（仅 test:integration 生效） */
  readonly INTEGRATION_API_BASE_URL?: string;
  /** 集成冒烟测试用：需要登录的只读接口所用 access token */
  readonly INTEGRATION_ACCESS_TOKEN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
