import { http, unwrap } from './http';
import { waitUntilBackendReady } from '@/api/warmup';
import { API_PATH } from '@/constants/api';
import type { ApiResponse } from '@/types/api';
import type {
  CaptchaResponse,
  LoginRequest,
  LoginResponse,
  RegisterRequest,
  User,
} from '@/types/auth';

/** 并发中的验证码请求：StrictMode 下 effect 会执行两次，合并为一次网络请求 */
let captchaInFlight: Promise<CaptchaResponse> | null = null;

export function fetchCaptcha(): Promise<CaptchaResponse> {
  if (!captchaInFlight) {
    // 冷启动期先等服务唤醒：验证码是登录页首屏请求，否则访客一进来就遇到失败
    captchaInFlight = waitUntilBackendReady()
      .then(() => http.get<CaptchaResponse>(API_PATH.captcha))
      .then(unwrap)
      .finally(() => {
        captchaInFlight = null;
      });
  }
  return captchaInFlight;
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
