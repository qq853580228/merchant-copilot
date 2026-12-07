/**
 * 登录 / 注册表单校验规则。
 * 约束与后端 DTO 保持一致：账号 3-20、密码 6-20（注册）、验证码 4-8。
 */

/** 去除首尾空格，用于 normalize（避免 " admin " 这类输入） */
export const trimValue = (value?: string) =>
  typeof value === 'string' ? value.trim() : value;

export const usernameRules = [
  { required: true, whitespace: true, message: '请输入账号' },
  { min: 3, max: 20, message: '账号长度需为 3-20 个字符' },
  { pattern: /^\S+$/, message: '账号不能包含空格' },
];

export const loginPasswordRules = [
  { required: true, whitespace: true, message: '请输入密码' },
  { max: 64, message: '密码长度不能超过 64 个字符' },
  { pattern: /\S/, message: '密码不能全为空格' },
];

export const registerPasswordRules = [
  { required: true, whitespace: true, message: '请输入密码' },
  { min: 6, max: 20, message: '密码长度需为 6-20 个字符' },
  { pattern: /\S/, message: '密码不能全为空格' },
];

export const nicknameRules = [{ max: 20, message: '昵称最多 20 个字符' }];

export const captchaRules = [
  { required: true, whitespace: true, message: '请输入验证码' },
  { pattern: /^[A-Za-z0-9]{4,8}$/, message: '验证码为 4-8 位字母或数字' },
];
