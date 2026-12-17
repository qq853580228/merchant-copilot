// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadDataUrl, downloadFile, toCsv } from '../exportCsv';

describe('toCsv', () => {
  it('首行表头，CRLF 拼接数据行', () => {
    expect(toCsv(['日期', '销售额'], [['2026-01-01', 100]])).toBe('日期,销售额\r\n2026-01-01,100');
  });

  it('转义引号、逗号与换行', () => {
    expect(toCsv(['a'], [['x,"y"\nz']])).toBe('a\r\n"x,""y""\nz"');
  });
});

/** 捕获下载用的 <a> 元素并替换其 click */
function mockAnchorClick() {
  const anchors: HTMLAnchorElement[] = [];
  const click = vi.fn();
  const originalCreate = document.createElement.bind(document);
  vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
    const el = originalCreate(tag) as HTMLAnchorElement;
    if (tag === 'a') {
      el.click = click;
      anchors.push(el);
    }
    return el;
  });
  return { anchors, click };
}

describe('downloadFile', () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  afterEach(() => {
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    vi.restoreAllMocks();
  });

  it('创建 blob URL、触发点击并释放', () => {
    const createObjectURL = vi.fn(() => 'blob:mock');
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const { anchors, click } = mockAnchorClick();

    downloadFile('t.csv', 'hello');

    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    expect(anchors[0]?.getAttribute('download')).toBe('t.csv');
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock');
  });
});

describe('downloadDataUrl', () => {
  it('把 data URL 写入 a[href][download] 并点击', () => {
    const { anchors, click } = mockAnchorClick();

    downloadDataUrl('chart.png', 'data:image/png;base64,xx');

    expect(click).toHaveBeenCalledTimes(1);
    expect(anchors[0]?.href).toContain('data:image/png;base64,xx');
    expect(anchors[0]?.getAttribute('download')).toBe('chart.png');
    vi.restoreAllMocks();
  });
});
