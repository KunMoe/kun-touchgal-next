// react-aria 的弹层 (HeroUI 的 Modal 等) 打开期间, ariaHideOutside 给弹层以外的 DOM 全部打上
// aria-hidden, useInteractOutside 把弹层以外的指针事件当成「点了外面」去关弹层。两者都只放过
// 带这个标记的子树 (以及 live-announcer 自己的节点)。不是 react-aria 渲染、又要叠在弹层之上的
// 东西 (toast、灯箱) 一律用这个对象登记, 不另写属性名
export const kunTopLayerProps = { 'data-react-aria-top-layer': 'true' } as const
