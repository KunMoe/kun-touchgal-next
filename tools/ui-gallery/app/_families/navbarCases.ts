// 顶栏一个地址一种 (/navbar?case=<id>), 截的是视口: 顶栏铺满视口宽 (sm / lg 断点看视口),
// 打开的菜单是 portal 到 body 的 fixed 弹层。id 表放在不带 'use client' 的模块里, 服务端的目录页才能读到值
export const NAVBAR_CASE_IDS = [
  'topbar',
  'topbar-scrolled',
  'menu-open'
] as const

export type NavbarCaseId = (typeof NAVBAR_CASE_IDS)[number]
