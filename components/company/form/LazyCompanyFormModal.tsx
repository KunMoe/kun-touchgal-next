'use client'

import { kunLazy } from '~/components/kun/lazy/kunLazy'
import { kunLazyDialogFailed } from '~/components/kun/lazy/kunLazyDialogFailed'
import { LazyDialogFallback } from '~/components/patch/header/LazyDialogFallback'

// 表单连带 zod 全量 / RHF / Select, 只有管理员用得到, 静态导入会让每位访客首屏多下约 110-130KB gz。
// 会社列表 (创建) 与会社详情 (编辑) 共用这一个持有者: 这个模块全仓只有这一处 import()
export const LazyCompanyFormModal = kunLazy(
  () => import('./CompanyFormModal').then((module) => module.CompanyFormModal),
  {
    fallback: ({ type }) => (
      <LazyDialogFallback
        hint={type === 'create' ? '正在加载表单...' : '正在加载编辑器...'}
      />
    ),
    failed: kunLazyDialogFailed
  }
)
