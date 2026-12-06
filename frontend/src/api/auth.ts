import { http, unwrap } from './http';
import { API_PATH } from '@/constants/api';
import type { ApiResponse } from '@/types/api';
import type {
  CaptchaResponse,
  LoginRequest,
  LoginResponse,
  RegisterRequest,
  User,
} from '@/types/auth';

export function fetchCaptcha(): Promise<CaptchaResponse> {
  return http.get<CaptchaResponse>(API_PATH.captcha).then(unwrap);
}

export function login(payload: LoginRequest): Promise<LoginResponse> {
  return http.post<LoginResponse>(API_PATH.login, payload).then(unwrap);
}

export function register(payload: RegisterRequest): Promise<LoginResponse> {
  return http.post<LoginResponse>(API_PATH.register, payload).then(unwrap);
}

export function fetchMe(): Promise<User> {
  return http.get<User>(API_PATH.me).then(unwrap);
}

export function logout(): Promise<void> {
  return http.post<void>(API_PATH.logout).then(() => undefined);
}

export type { ApiResponse };
