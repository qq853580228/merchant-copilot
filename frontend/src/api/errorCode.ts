/** 错误码→定制文案策略（PRODUCT_PLAN §1.9）：注册表优先，未命中回退信封 message，再回退 fallback */
export class ErrorCodePromptStrategy {
  private readonly messages = new Map<number, string>([
    [20001, '密码错误，请重试'],
    [20007, '账号不存在，请检查后重试'],
    [20004, '验证码已过期，请重新获取'],
  ]);

  resolve(error: unknown, fallback: string): string {
    const data = (error as { response?: { data?: { code?: number; message?: string } } })?.response?.data;
    const custom = typeof data?.code === 'number' ? this.messages.get(data.code) : undefined;
    return custom ?? data?.message ?? fallback;
  }
}

export const errorCodePrompt = new ErrorCodePromptStrategy();
