// 抽屉一个地址一种 (/drawer?case=<id>): 抽屉与遮罩盖住整个视口, 截的是视口。
// id 表放在不带 'use client' 的模块里, 服务端的目录页才能读到值 (从客户端模块拿到的只是引用)
export const DRAWER_CASE_IDS = [
  'admin-sidebar',
  'doc-sidebar-hide-close'
] as const

export type DrawerCaseId = (typeof DRAWER_CASE_IDS)[number]
