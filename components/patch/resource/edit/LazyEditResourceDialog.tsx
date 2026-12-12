'use client'

import { kunLazy } from '~/components/kun/lazy/kunLazy'
import { kunLazyDialogFailed } from '~/components/kun/lazy/kunLazyDialogFailed'
import { LazyDialogFallback } from '~/components/patch/header/LazyDialogFallback'

// 编辑表单连带 zod 全量 / RHF / Select / 上传, 只有资源的作者和管理员用得到, 静态导入会让资源详情页的
// 每位访客首屏多下约 150KB gz。资源 tab、资源卡片的操作菜单 (展开时预热) 与资源详情页共用这一个持有者:
// 这个模块全仓只有这一处 import()
export const LazyEditResourceDialog = kunLazy(
  () =>
    import('./EditResourceDialog').then((module) => module.EditResourceDialog),
  {
    fallback: <LazyDialogFallback hint="正在加载编辑器..." />,
    failed: kunLazyDialogFailed
  }
)
