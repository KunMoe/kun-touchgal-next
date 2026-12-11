// 弹窗一个地址一种 (/modal?case=<id>): 弹窗盖住整个视口, 截的是视口。
// id 表放在不带 'use client' 的模块里, 服务端的目录页才能读到值 (从客户端模块拿到的只是引用)
export const MODAL_CASE_IDS = [
  'default',
  'center-header-gap1',
  'center-danger-footer',
  'center-2xl-space-y-4',
  'size-md-form',
  'size-lg',
  'size-xl-body-gap4',
  'size-2xl',
  'size-2xl-inside-long',
  'size-3xl-inside-header-col',
  'size-3xl-outside-long',
  'size-5xl-inside-header-col',
  'top-textarea',
  'header-space-y-2',
  'header-icon-footer-col',
  'center-hide-close-w-fit',
  'center-locked-no-close-pending',
  'center-2xl-multiselect-open'
] as const

export type ModalCaseId = (typeof MODAL_CASE_IDS)[number]

// 打开之后再按一次 Tab 截焦点落点的弹窗 (其余只截静止态)
export const MODAL_FOCUS_CASES: readonly ModalCaseId[] = [
  'default',
  'center-hide-close-w-fit',
  'center-2xl-multiselect-open'
]

// 焦点态在那一次 Tab 之后再依次按的键 (shoot.mjs 的 KEYS 里的名字)。弹窗里的多选:
// Tab 过关闭按钮与输入框, 落到多选的触发器上, ArrowDown 展开 (焦点落在第一个已选项)
export const MODAL_FOCUS_KEYS: Partial<Record<ModalCaseId, readonly string[]>> =
  {
    'center-2xl-multiselect-open': ['Tab', 'Tab', 'ArrowDown']
  }
