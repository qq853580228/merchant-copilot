/** 后端统一响应信封（T4.1 起所有响应均为该结构） */
export interface ApiResponse<T> {
  code: number;
  data: T | null;
  message: string;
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
