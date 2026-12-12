// 「减少动态效果」在 JS 里的唯一读取口 (T82)。三条动画通道各有一个全站入口:
// - framer-motion: app/providers.tsx 的 MotionConfig reducedMotion="user"
// - CSS 动画: styles/tailwind.css 的 reduce 覆盖块 (浮层的在 styles/overlay.css 与 overlay-surface.css)
// - JS: 这个文件 (订阅式的读取是 hooks/useKunReducedMotion.ts, 建在它上面)。组件不自己写 matchMedia
//   (lint 的 kun/inv-motion-02), 平滑滚动的 behavior 只取 kunScrollBehavior() (kun/inv-motion-01)
export const KUN_REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

// 在事件处理里现读。服务端没有偏好可读、按「不减少」算: 服务端也会渲染的组件不要在渲染期间读它
// (渲染结果跟着它变, 水合对不上), 渲染或 effect 要跟着偏好变的用 useKunPrefersReducedMotion();
// 只在客户端挂载的 (打开之后才出现的菜单) 不受这条限制
export const kunPrefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' &&
  window.matchMedia(KUN_REDUCED_MOTION_QUERY).matches

// 偏好变了就调 onChange, 返回退订函数 (useSyncExternalStore 的 subscribe)
export const subscribeKunReducedMotion = (onChange: () => void) => {
  const query = window.matchMedia(KUN_REDUCED_MOTION_QUERY)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

// scrollTo / scrollBy / scrollIntoView 的 behavior。'auto' 跟随 CSS 的 scroll-behavior, 站点没有设它, 即瞬时
export const kunScrollBehavior = (): ScrollBehavior =>
  kunPrefersReducedMotion() ? 'auto' : 'smooth'
