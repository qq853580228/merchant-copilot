/// <reference types="vite/client" />

declare const __APP_BUILD_VERSION__: string;

interface ImportMetaEnv {
  /** 后端 API 基础地址，留空则走 Vite 代理 /api */
  readonly VITE_API_BASE_URL?: string;
  /** 是否启用演示登录（true 时不调用后端登录接口，直接写入模拟 token） */
  readonly VITE_DEMO_AUTH?: string;
  /** 应用全名，与 index.html 的 %VITE_APP_TITLE% 同源 */
  readonly VITE_APP_TITLE: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
