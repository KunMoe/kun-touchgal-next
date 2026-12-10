// 生成文件, 不要手改: 由 B1 生成器 (gen-v2-tables.mjs, 不在仓库里) 从 @heroui/theme 2.4.19 的
// tv() 定义 (chip) 冻结而来; 主题包还装着的期间, 与上游逐字一致由
// components/ui/v2/__tests__/tables.test.ts 核对, 之后冻结不变。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2ChipSlot = 'base' | 'content' | 'dot' | 'avatar' | 'closeButton'

export type V2ChipProps = {
  variant?:
    'solid' | 'bordered' | 'light' | 'flat' | 'faded' | 'shadow' | 'dot' | null
  color?:
    | 'default'
    | 'primary'
    | 'secondary'
    | 'success'
    | 'warning'
    | 'danger'
    | null
  size?: 'sm' | 'md' | 'lg' | null
  radius?: 'none' | 'sm' | 'md' | 'lg' | 'full' | null
  isOneChar?: boolean | null
  isCloseable?: boolean | null
  hasStartContent?: boolean | null
  hasEndContent?: boolean | null
  isDisabled?: boolean | null
  isCloseButtonFocusVisible?: boolean | null
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Chip: V2SlotDef<V2ChipSlot, V2ChipProps> = {
  slots: {
    base: [
      'relative',
      'max-w-fit',
      'min-w-min',
      'inline-flex',
      'items-center',
      'justify-between',
      'box-border',
      'whitespace-nowrap'
    ],
    content: 'flex-1 text-inherit font-normal',
    dot: ['w-2', 'h-2', 'ml-1', 'rounded-full'],
    avatar: 'shrink-0',
    closeButton: [
      'z-10',
      'appearance-none',
      'outline-hidden',
      'select-none',
      'transition-opacity',
      'opacity-70',
      'hover:opacity-100',
      'cursor-pointer',
      'active:opacity-50',
      'tap-highlight-transparent'
    ]
  },
  variants: {
    variant: {
      solid: {},
      bordered: { base: 'border-2 bg-transparent' },
      light: { base: 'bg-transparent' },
      flat: {},
      faded: { base: 'border-2' },
      shadow: {},
      dot: { base: 'border-2 border-default text-foreground bg-transparent' }
    },
    color: {
      default: { dot: 'bg-default-400' },
      primary: { dot: 'bg-primary' },
      secondary: { dot: 'bg-secondary' },
      success: { dot: 'bg-success' },
      warning: { dot: 'bg-warning' },
      danger: { dot: 'bg-danger' }
    },
    size: {
      sm: {
        base: 'px-1 h-6 text-xs',
        content: 'px-1',
        closeButton: 'text-base',
        avatar: 'w-4 h-4'
      },
      md: {
        base: 'px-1 h-7 text-sm',
        content: 'px-2',
        closeButton: 'text-lg',
        avatar: 'w-5 h-5'
      },
      lg: {
        base: 'px-2 h-8 text-base',
        content: 'px-2',
        closeButton: 'text-xl',
        avatar: 'w-6 h-6'
      }
    },
    radius: {
      none: { base: 'rounded-none' },
      sm: { base: 'rounded-(--heroui-radius-small)' },
      md: { base: 'rounded-(--heroui-radius-medium)' },
      lg: { base: 'rounded-(--heroui-radius-large)' },
      full: { base: 'rounded-full' }
    },
    isOneChar: { true: {}, false: {} },
    isCloseable: { true: {}, false: {} },
    hasStartContent: { true: {} },
    hasEndContent: { true: {} },
    isDisabled: { true: { base: 'opacity-50 pointer-events-none' } },
    isCloseButtonFocusVisible: {
      true: {
        closeButton: [
          'outline-hidden',
          'ring-2',
          'ring-focus',
          'ring-offset-2',
          'ring-offset-background',
          'ring-1',
          'rounded-full'
        ]
      }
    }
  },
  compoundVariants: [
    {
      variant: 'solid',
      color: 'default',
      class: { base: 'bg-default text-default-foreground' }
    },
    {
      variant: 'solid',
      color: 'primary',
      class: { base: 'bg-primary text-primary-foreground' }
    },
    {
      variant: 'solid',
      color: 'secondary',
      class: { base: 'bg-secondary text-secondary-foreground' }
    },
    {
      variant: 'solid',
      color: 'success',
      class: { base: 'bg-success text-success-foreground' }
    },
    {
      variant: 'solid',
      color: 'warning',
      class: { base: 'bg-warning text-warning-foreground' }
    },
    {
      variant: 'solid',
      color: 'danger',
      class: { base: 'bg-danger text-danger-foreground' }
    },
    {
      variant: 'shadow',
      color: 'default',
      class: {
        base: 'shadow-lg shadow-default/50 bg-default text-default-foreground'
      }
    },
    {
      variant: 'shadow',
      color: 'primary',
      class: {
        base: 'shadow-lg shadow-primary/40 bg-primary text-primary-foreground'
      }
    },
    {
      variant: 'shadow',
      color: 'secondary',
      class: {
        base: 'shadow-lg shadow-secondary/40 bg-secondary text-secondary-foreground'
      }
    },
    {
      variant: 'shadow',
      color: 'success',
      class: {
        base: 'shadow-lg shadow-success/40 bg-success text-success-foreground'
      }
    },
    {
      variant: 'shadow',
      color: 'warning',
      class: {
        base: 'shadow-lg shadow-warning/40 bg-warning text-warning-foreground'
      }
    },
    {
      variant: 'shadow',
      color: 'danger',
      class: {
        base: 'shadow-lg shadow-danger/40 bg-danger text-danger-foreground'
      }
    },
    {
      variant: 'bordered',
      color: 'default',
      class: { base: 'bg-transparent border-default text-foreground' }
    },
    {
      variant: 'bordered',
      color: 'primary',
      class: { base: 'bg-transparent border-primary text-primary' }
    },
    {
      variant: 'bordered',
      color: 'secondary',
      class: { base: 'bg-transparent border-secondary text-secondary' }
    },
    {
      variant: 'bordered',
      color: 'success',
      class: { base: 'bg-transparent border-success text-success' }
    },
    {
      variant: 'bordered',
      color: 'warning',
      class: { base: 'bg-transparent border-warning text-warning' }
    },
    {
      variant: 'bordered',
      color: 'danger',
      class: { base: 'bg-transparent border-danger text-danger' }
    },
    {
      variant: 'flat',
      color: 'default',
      class: { base: 'bg-default/40 text-default-700' }
    },
    {
      variant: 'flat',
      color: 'primary',
      class: { base: 'bg-primary/20 text-primary-600' }
    },
    {
      variant: 'flat',
      color: 'secondary',
      class: { base: 'bg-secondary/20 text-secondary-600' }
    },
    {
      variant: 'flat',
      color: 'success',
      class: { base: 'bg-success/20 text-success-700 dark:text-success' }
    },
    {
      variant: 'flat',
      color: 'warning',
      class: { base: 'bg-warning/20 text-warning-700 dark:text-warning' }
    },
    {
      variant: 'flat',
      color: 'danger',
      class: { base: 'bg-danger/20 text-danger-600 dark:text-danger-500' }
    },
    {
      variant: 'faded',
      color: 'default',
      class: { base: 'border-default bg-default-100 text-default-foreground' }
    },
    {
      variant: 'faded',
      color: 'primary',
      class: { base: 'border-default bg-default-100 text-primary' }
    },
    {
      variant: 'faded',
      color: 'secondary',
      class: { base: 'border-default bg-default-100 text-secondary' }
    },
    {
      variant: 'faded',
      color: 'success',
      class: { base: 'border-default bg-default-100 text-success' }
    },
    {
      variant: 'faded',
      color: 'warning',
      class: { base: 'border-default bg-default-100 text-warning' }
    },
    {
      variant: 'faded',
      color: 'danger',
      class: { base: 'border-default bg-default-100 text-danger' }
    },
    {
      variant: 'light',
      color: 'default',
      class: { base: 'bg-transparent text-default-foreground' }
    },
    {
      variant: 'light',
      color: 'primary',
      class: { base: 'bg-transparent text-primary' }
    },
    {
      variant: 'light',
      color: 'secondary',
      class: { base: 'bg-transparent text-secondary' }
    },
    {
      variant: 'light',
      color: 'success',
      class: { base: 'bg-transparent text-success' }
    },
    {
      variant: 'light',
      color: 'warning',
      class: { base: 'bg-transparent text-warning' }
    },
    {
      variant: 'light',
      color: 'danger',
      class: { base: 'bg-transparent text-danger' }
    },
    {
      isOneChar: true,
      hasStartContent: false,
      hasEndContent: false,
      size: 'sm',
      class: { base: 'w-5 h-5 min-w-5 min-h-5' }
    },
    {
      isOneChar: true,
      hasStartContent: false,
      hasEndContent: false,
      size: 'md',
      class: { base: 'w-6 h-6 min-w-6 min-h-6' }
    },
    {
      isOneChar: true,
      hasStartContent: false,
      hasEndContent: false,
      size: 'lg',
      class: { base: 'w-7 h-7 min-w-7 min-h-7' }
    },
    {
      isOneChar: true,
      isCloseable: false,
      hasStartContent: false,
      hasEndContent: false,
      class: { base: 'px-0 justify-center', content: 'px-0 flex-none' }
    },
    {
      isOneChar: true,
      isCloseable: true,
      hasStartContent: false,
      hasEndContent: false,
      class: { base: 'w-auto' }
    },
    {
      isOneChar: true,
      variant: 'dot',
      class: { base: 'w-auto h-7 px-1 items-center', content: 'px-2' }
    },
    { hasStartContent: true, size: 'sm', class: { content: 'pl-0.5' } },
    { hasStartContent: true, size: ['md', 'lg'], class: { content: 'pl-1' } },
    { hasEndContent: true, size: 'sm', class: { content: 'pr-0.5' } },
    { hasEndContent: true, size: ['md', 'lg'], class: { content: 'pr-1' } }
  ],
  defaultVariants: {
    variant: 'solid',
    color: 'default',
    size: 'md',
    radius: 'full',
    isDisabled: false
  }
}
