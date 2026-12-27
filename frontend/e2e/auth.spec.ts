import { expect, test } from '@playwright/test';

// dev profile 的图形验证码固定为 4 位 6666（application-dev.yml: app.auth.dev-verification-code）
const DEV_CAPTCHA = '6666';

test.describe('登录与鉴权', () => {
  test('未登录访问工作台重定向到登录页', async ({ page }) => {
    await page.goto('/chat');

    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: '登录商家工作台' })).toBeVisible();
  });

  test('dev 账号登录后落地对话页', async ({ page }) => {
    await page.goto('/login');
    // 验证码由后端一次性签发，等图片渲染完成再提交，避免"验证码尚未加载"
    await expect(page.getByAltText('验证码')).toBeVisible();
    await page.getByPlaceholder('请输入验证码').fill(DEV_CAPTCHA);
    await page.getByRole('button', { name: /登\s*录/ }).click();

    await expect(page).toHaveURL(/\/chat$/);
    const authStorage = await page.evaluate(() => localStorage.getItem('mc_auth'));
    expect(authStorage).toContain('accessToken');
  });
});
