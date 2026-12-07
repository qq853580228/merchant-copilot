// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App as AntApp } from 'antd';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginPage } from './LoginPage';
import { useAuthStore } from '@/store/auth';

const mocks = vi.hoisted(() => ({
  fetchCaptcha: vi.fn(),
  login: vi.fn(),
}));

vi.mock('@/api/auth', () => ({
  fetchCaptcha: mocks.fetchCaptcha,
  login: mocks.login,
  register: vi.fn(),
  fetchMe: vi.fn(),
  logout: vi.fn(),
}));

let setTokensSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  useAuthStore.setState({ accessToken: null, refreshToken: null, user: null });
  setTokensSpy = vi.spyOn(useAuthStore.getState(), 'setTokens');
  mocks.fetchCaptcha.mockReset();
  mocks.login.mockReset();
});

afterEach(() => {
  setTokensSpy.mockRestore();
});

function renderLogin() {
  return render(
    <MemoryRouter>
      <AntApp>
        <LoginPage />
      </AntApp>
    </MemoryRouter>,
  );
}

describe('<LoginPage />', () => {
  it('加载并渲染验证码图片，账号默认填充 admin', async () => {
    mocks.fetchCaptcha.mockResolvedValue({ captchaId: 'c1', image: 'data:image/png;base64,AAAA' });
    renderLogin();

    const img = await screen.findByAltText('验证码');
    expect(img).toHaveAttribute('src', 'data:image/png;base64,AAAA');
    expect(screen.getByDisplayValue('admin')).toBeInTheDocument();
    expect(mocks.fetchCaptcha).toHaveBeenCalledTimes(1);
  });

  it('点击验证码图片会刷新验证码', async () => {
    mocks.fetchCaptcha.mockResolvedValue({ captchaId: 'c1', image: 'data:image/png;base64,AAAA' });
    renderLogin();
    const img = await screen.findByAltText('验证码');

    await userEvent.click(img);
    expect(mocks.fetchCaptcha).toHaveBeenCalledTimes(2);
  });

  it('验证码过期登录失败后清空输入并移除校验提示', async () => {
    mocks.fetchCaptcha.mockResolvedValue({ captchaId: 'c1', image: 'data:image/png;base64,AAAA' });
    mocks.login.mockRejectedValue(new Error('验证码已过期'));
    renderLogin();
    await screen.findByAltText('验证码');

    await userEvent.type(screen.getByPlaceholderText('请输入验证码'), '6666');
    await userEvent.click(screen.getByRole('button', { name: /登\s*录/ }));

    await waitFor(() => expect(mocks.login).toHaveBeenCalledTimes(1));
    await waitFor(() => {
      expect(screen.getByPlaceholderText('请输入验证码')).toHaveValue('');
    });
    // 输入框已清空且不应残留「请输入验证码」的错误提示
    expect(screen.queryByText('请输入验证码')).not.toBeInTheDocument();
    expect(mocks.fetchCaptcha).toHaveBeenCalledTimes(2);
  });

  it('提交登录成功后写入 token', async () => {
    mocks.fetchCaptcha.mockResolvedValue({ captchaId: 'c1', image: 'data:image/png;base64,AAAA' });
    mocks.login.mockResolvedValue({
      accessToken: 'at',
      refreshToken: 'rt',
      user: { id: 1, username: 'admin', permissions: ['*'] },
    });
    renderLogin();
    await screen.findByAltText('验证码');

    await userEvent.type(screen.getByPlaceholderText('请输入密码'), '666666');
    await userEvent.type(screen.getByPlaceholderText('请输入验证码'), '6666');
    await userEvent.click(screen.getByRole('button', { name: /登\s*录/ }));

    await waitFor(() => {
      expect(mocks.login).toHaveBeenCalledWith(
        expect.objectContaining({
          username: 'admin',
          captchaId: 'c1',
          captchaCode: '6666',
        }),
      );
    });
    expect(setTokensSpy).toHaveBeenCalledWith('at', 'rt');
  });
});
