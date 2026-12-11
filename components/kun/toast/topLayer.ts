import type { HTMLAttributes } from 'react'

// react-aria 的弹层 (components/ui/Modal 等) 打开期间, ariaHideOutside 给弹层以外的 DOM 全部设成
// inert (不支持时打 aria-hidden), useInteractOutside 把弹层以外的指针事件当成「点了外面」去关弹层。
// 两者都只放过带这个标记的子树 (以及 live-announcer 自己的节点)。不是 react-aria 渲染、又要叠在弹层之上的
// 东西 (toast、灯箱) 一律用这个对象登记, 不另写属性名。类型带上 HTMLAttributes: 只有一个 data-*
// 键的对象交给 HTMLAttributes 类型的参数 (yarl 的 portal.container) 会被当成毫无共同属性而报错
export const kunTopLayerProps: HTMLAttributes<HTMLElement> & {
  'data-react-aria-top-layer': 'true'
} = { 'data-react-aria-top-layer': 'true' }
