import { useSyncExternalStore } from 'react'
import {
  kunPrefersReducedMotion,
  subscribeKunReducedMotion
} from '~/utils/kunMotion'

const getServerSnapshot = () => false

// 「减少动态效果」的订阅式读取 (T82): 渲染结果或 effect 要跟着偏好变的组件用它, 用户在系统设置里一改就
// 重渲染; 事件处理里读一次就够的仍用 kunPrefersReducedMotion()。服务端与水合那一次按「不减少」算, 水合
// 之后才换成真实值: 只拿它决定水合之后才起作用的东西 (定时器、aria 属性), 不拿它决定首屏的结构与样式
export const useKunPrefersReducedMotion = (): boolean =>
  useSyncExternalStore(
    subscribeKunReducedMotion,
    kunPrefersReducedMotion,
    getServerSnapshot
  )
