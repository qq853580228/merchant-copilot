import 'axios';

declare module 'axios' {
  interface AxiosRequestConfig {
    /** 竞态去重标识：同 key 的新请求会取消未完成的旧请求 */
    requestKey?: string;
    /** 静默请求：失败不弹错误提示（供后台轮询等可恢复场景使用） */
    silent?: boolean;
  }

  interface InternalAxiosRequestConfig {
    requestKey?: string;
    silent?: boolean;
  }
}
