/** 移动端视口断点，与 styles/responsive.css 的 800px 布局切换保持一致 */
const MOBILE_BREAKPOINT = '(max-width: 800px)';

export function isMobileViewport(): boolean {
  return window.matchMedia(MOBILE_BREAKPOINT).matches;
}
