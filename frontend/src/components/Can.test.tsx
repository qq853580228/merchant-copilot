// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { Can } from './Can';
import { useAuthStore } from '@/store/auth';
import type { User } from '@/types/auth';

function setPermissions(permissions: string[] | null) {
  useAuthStore.setState({ user: permissions ? ({ permissions } as User) : null });
}

beforeEach(() => {
  setPermissions(null);
});

describe('<Can />', () => {
  it('拥有权限时渲染 children', () => {
    setPermissions(['biz_analytics']);
    render(
      <Can permission="biz_analytics">
        <button>导出报表</button>
      </Can>,
    );
    expect(screen.getByRole('button', { name: '导出报表' })).toBeInTheDocument();
  });

  it('无权限时渲染 fallback（默认 null）', () => {
    setPermissions(['ai_conversation']);
    render(
      <Can permission="biz_analytics" fallback={<span>无权限查看</span>}>
        <button>导出报表</button>
      </Can>,
    );
    expect(screen.queryByRole('button', { name: '导出报表' })).not.toBeInTheDocument();
    expect(screen.getByText('无权限查看')).toBeInTheDocument();
  });

  it('未登录（无 user）时不渲染', () => {
    setPermissions(null);
    render(
      <Can permission="biz_analytics">
        <button>导出报表</button>
      </Can>,
    );
    expect(screen.queryByRole('button', { name: '导出报表' })).not.toBeInTheDocument();
  });

  it('通配符 * 放行所有权限', () => {
    setPermissions(['*']);
    render(
      <Can permission="any:permission">
        <button>管理后台</button>
      </Can>,
    );
    expect(screen.getByRole('button', { name: '管理后台' })).toBeInTheDocument();
  });
});
