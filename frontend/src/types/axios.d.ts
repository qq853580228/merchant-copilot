import 'axios';

declare module 'axios' {
  interface AxiosRequestConfig {
    /** 竞态去重标识：同 key 的新请求会取消未完成的旧请求 */
    requestKey?: string;
    /** 单请求最大重试次数，覆盖全局默认 */
    retry?: number;
  }

  interface InternalAxiosRequestConfig {
    requestKey?: string;
    retry?: number;
    retryCount?: number;
  }
}
