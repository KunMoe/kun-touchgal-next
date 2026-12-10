// 生成文件, 不要手改: 由 B1 生成器 (gen-v2-tables.mjs, 不在仓库里) 从 @heroui/theme 2.4.19 的
// tv() 定义 (link、linkAnchorClasses) 冻结而来; 主题包还装着的期间, 与上游逐字一致由
// components/ui/v2/__tests__/tables.test.ts 核对, 之后冻结不变。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2BaseDef } from './engine'

export type V2LinkProps = {
  size?: 'sm' | 'md' | 'lg' | null
  color?:
    | 'foreground'
    | 'primary'
    | 'secondary'
    | 'success'
    | 'warning'
    | 'danger'
    | null
  underline?: 'none' | 'hover' | 'always' | 'active' | 'focus' | null
  isBlock?: boolean | null
  isDisabled?: boolean | null
  disableAnimation?: boolean | null
}

// pseudo 口味: 没有 JS 状态的原生元素 (hover: / active: / focus-visible:)
export const v2LinkPseudo: V2BaseDef<V2LinkProps> = {
  base: [
    'relative inline-flex items-center outline-hidden tap-highlight-transparent',
    'outline-hidden',
    'focus-visible:z-10',
    'focus-visible:outline-2 focus-visible:outline-solid',
    'focus-visible:outline-focus',
    'focus-visible:outline-offset-2'
  ],
  variants: {
    size: { sm: 'text-sm', md: 'text-base', lg: 'text-lg' },
    color: {
      foreground: 'text-foreground',
      primary: 'text-primary',
      secondary: 'text-secondary',
      success: 'text-success',
      warning: 'text-warning',
      danger: 'text-danger'
    },
    underline: {
      none: 'no-underline',
      hover: 'hover:underline',
      always: 'underline',
      active: 'active:underline',
      focus: 'focus:underline'
    },
    isBlock: {
      true: [
        'px-2',
        'py-1',
        'hover:after:opacity-100',
        "after:content-['']",
        'after:inset-0',
        'after:opacity-0',
        'after:w-full',
        'after:h-full',
        'after:rounded-xl',
        'after:transition-background',
        'after:absolute'
      ],
      false: 'hover:opacity-hover active:opacity-50 transition-opacity'
    },
    isDisabled: { true: 'opacity-50 cursor-default pointer-events-none' },
    disableAnimation: { true: 'after:transition-none transition-none' }
  },
  compoundVariants: [
    {
      isBlock: true,
      color: 'foreground',
      class: 'hover:after:bg-foreground/10'
    },
    { isBlock: true, color: 'primary', class: 'hover:after:bg-primary/20' },
    { isBlock: true, color: 'secondary', class: 'hover:after:bg-secondary/20' },
    { isBlock: true, color: 'success', class: 'hover:after:bg-success/20' },
    { isBlock: true, color: 'warning', class: 'hover:after:bg-warning/20' },
    { isBlock: true, color: 'danger', class: 'hover:after:bg-danger/20' },
    {
      underline: ['hover', 'always', 'active', 'focus'],
      class: 'underline-offset-4'
    }
  ],
  defaultVariants: {
    color: 'primary',
    size: 'md',
    isBlock: false,
    underline: 'none',
    isDisabled: false
  }
}

// 不是 tv() 表, 是上游导出的固定类名串
export const v2LinkAnchorClasses = 'flex mx-1 text-current self-center'
