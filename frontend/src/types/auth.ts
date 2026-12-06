export interface User {
  id: string | number;
  username: string;
  nickname: string;
  avatar?: string | null;
  roles: string[];
  permissions: string[];
}

export interface CaptchaResponse {
  captchaId: string;
  image: string;
}

export interface LoginRequest {
  username: string;
  password: string;
  captchaId: string;
  captchaCode: string;
}

export interface RegisterRequest {
  username: string;
  password: string;
  nickname?: string;
  captchaId: string;
  captchaCode: string;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn?: number;
}

export interface LoginResponse extends TokenPair {
  user: User;
}

export interface RefreshRequest {
  refreshToken: string;
}
