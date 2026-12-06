/** 后端统一响应信封：部分接口直接返回数据体，部分返回 { code, data } */
export interface ApiResponse<T> {
  code: number;
  data: T;
  message?: string;
}

export interface ApiPage<T> {
  list: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface RequestErrorDetail {
  message: string;
  status?: number;
  retryable?: boolean;
}
