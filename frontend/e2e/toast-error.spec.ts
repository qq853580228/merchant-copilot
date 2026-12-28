import { expect, test, type Page } from '@playwright/test';

// dev profile 的图形验证码固定为 4 位 6666（application-dev.yml: app.auth.dev-verification-code）
const DEV_CAPTCHA = '6666';
/** antd message 节点：全局提示容器同一时间只应有一条 */
const NOTICE = '.ant-message-notice';
/** 看板页一次并发发起 5 个查询，用来制造“一次故障多接口同时失败”的场景 */
const ANALYTICS_API = '**/api/analytics/**';

async function login(page: Page): Promise<void> {
  await page.goto('/login');
  await expect(page.getByAltText('验证码')).toBeVisible();
  await page.getByPlaceholder('请输入验证码').fill(DEV_CAPTCHA);
  await page.getByRole('button', { name: /登\s*录/ }).click();
  await expect(page).toHaveURL(/\/chat$/);
}

test.describe('接口错误提示', () => {
  test('可重试错误（502）重试成功后不弹提示', async ({ page }) => {
    await login(page);

    let failing = true;
    await page.route(ANALYTICS_API, async (route) => {
      if (!failing) {
        await route.continue();
        return;
      }
      await route.fulfill({ status: 502, contentType: 'application/json', body: '{}' });
    });

    await page.goto('/analytics');
    // 首轮失败不应立即提示：提示会延后到 React Query 重试之后确认
    await expect(page.locator(NOTICE)).toHaveCount(0);
    // 1s 后恢复后端，让 3s 后的自动重试拿到真实数据
    await page.waitForTimeout(1_000);
    failing = false;
    // 覆盖重试间隔(3s) + 提示确认窗口(5s)，全程不应出现任何错误提示
    await page.waitForTimeout(8_000);
    await expect(page.locator(NOTICE)).toHaveCount(0);
  });

  test('可重试错误（502）持续失败：延迟后只提示一条', async ({ page }) => {
    await login(page);
    await page.route(ANALYTICS_API, (route) =>
      route.fulfill({ status: 502, contentType: 'application/json', body: '{}' }),
    );

    await page.goto('/analytics');
    // 首轮 5 个并发失败：仍在重试窗口内，不应提示
    await page.waitForTimeout(3_000);
    await expect(page.locator(NOTICE)).toHaveCount(0);
    // 重试仍失败 → 确认窗口结束后出现提示，且 5 个接口只合并成一条
    await expect(page.locator(NOTICE).first()).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(1_000);
    await expect(page.locator(NOTICE)).toHaveCount(1);
    await expect(page.locator(NOTICE)).toContainText('502');
  });

  test('不可重试错误（500）立即提示且只一条', async ({ page }) => {
    await login(page);
    await page.route(ANALYTICS_API, (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ message: '服务异常，请稍后重试' }),
      }),
    );

    await page.goto('/analytics');
    await expect(page.locator(NOTICE)).toHaveCount(1, { timeout: 5_000 });
    await expect(page.locator(NOTICE)).toContainText('服务异常，请稍后重试');
    // 并发 5 个接口同时 500，合并窗口内仍只有一条
    await page.waitForTimeout(1_000);
    await expect(page.locator(NOTICE)).toHaveCount(1);
  });

  test('鼠标悬浮提示时不自动消失', async ({ page }) => {
    await login(page);
    await page.route(ANALYTICS_API, (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ message: '服务异常，请稍后重试' }),
      }),
    );

    await page.goto('/analytics');
    const notice = page.locator(NOTICE).first();
    await expect(notice).toBeVisible({ timeout: 5_000 });
    await notice.hover();
    // 默认展示 2.5s；悬浮后应一直保留，方便读完内容
    await page.waitForTimeout(4_000);
    await expect(notice).toBeVisible();
  });
});
