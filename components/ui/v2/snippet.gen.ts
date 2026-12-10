// 生成文件, 不要手改: 由 B1 生成器 (gen-v2-tables.mjs, 不在仓库里) 从 @heroui/theme 2.4.19 的
// tv() 定义 (snippet) 冻结而来; 主题包还装着的期间, 与上游逐字一致由
// components/ui/v2/__tests__/tables.test.ts 核对, 之后冻结不变。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2SnippetSlot =
  | 'base'
  | 'pre'
  | 'content'
  | 'symbol'
  | 'copyButton'
  | 'copyIcon'
  | 'checkIcon'

export type V2SnippetProps = {
  variant?: 'flat' | 'solid' | 'bordered' | 'shadow' | null
  color?:
    | 'default'
    | 'primary'
    | 'secondary'
    | 'success'
    | 'warning'
    | 'danger'
    | null
  size?: 'sm' | 'md' | 'lg' | null
  radius?: 'none' | 'sm' | 'md' | 'lg' | null
  fullWidth?: boolean | null
  disableAnimation?: boolean | null
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Snippet: V2SlotDef<V2SnippetSlot, V2SnippetProps> = {
  slots: {
    base: 'inline-flex items-center justify-between h-fit rounded-(--heroui-radius-large) gap-2',
    pre: 'bg-transparent text-inherit font-mono font-normal inline-block whitespace-nowrap',
    content: 'flex flex-col',
    symbol: 'select-none',
    copyButton: [
      'group',
      'relative',
      'z-10',
      'text-lg',
      'text-inherit',
      'data-[hover=true]:bg-transparent'
    ],
    copyIcon: [
      'absolute text-inherit opacity-100 scale-100 group-data-[copied=true]:opacity-0 group-data-[copied=true]:scale-50'
    ],
    checkIcon: [
      'absolute text-inherit opacity-0 scale-50 group-data-[copied=true]:opacity-100 group-data-[copied=true]:scale-100'
    ]
  },
  variants: {
    variant: {
      flat: '',
      solid: '',
      bordered: 'border-2 bg-transparent',
      shadow: ''
    },
    color: {
      default: {},
      primary: {},
      secondary: {},
      success: {},
      warning: {},
      danger: {}
    },
    size: {
      sm: { base: 'px-1.5 py-0.5 text-xs rounded-(--heroui-radius-small)' },
      md: { base: 'px-3 py-1.5 text-sm rounded-(--heroui-radius-medium)' },
      lg: { base: 'px-4 py-2 text-base rounded-(--heroui-radius-large)' }
    },
    radius: {
      none: { base: 'rounded-none' },
      sm: { base: 'rounded-(--heroui-radius-small)' },
      md: { base: 'rounded-(--heroui-radius-medium)' },
      lg: { base: 'rounded-(--heroui-radius-large)' }
    },
    fullWidth: { true: { base: 'w-full' } },
    disableAnimation: {
      true: {},
      false: {
        copyIcon: 'transition-transform-opacity',
        checkIcon: 'transition-transform-opacity'
      }
    }
  },
  compoundVariants: [
    {
      variant: ['solid', 'shadow'],
      color: 'default',
      class: { copyButton: 'data-[focus-visible]:outline-default-foreground' }
    },
    {
      variant: ['solid', 'shadow'],
      color: 'primary',
      class: { copyButton: 'data-[focus-visible]:outline-primary-foreground' }
    },
    {
      variant: ['solid', 'shadow'],
      color: 'secondary',
      class: { copyButton: 'data-[focus-visible]:outline-secondary-foreground' }
    },
    {
      variant: ['solid', 'shadow'],
      color: 'success',
      class: { copyButton: 'data-[focus-visible]:outline-success-foreground' }
    },
    {
      variant: ['solid', 'shadow'],
      color: 'warning',
      class: { copyButton: 'data-[focus-visible]:outline-warning-foreground' }
    },
    {
      variant: ['solid', 'shadow'],
      color: 'danger',
      class: { copyButton: 'data-[focus-visible]:outline-danger-foreground' }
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
    }
  ],
  defaultVariants: {
    color: 'default',
    variant: 'flat',
    size: 'md',
    fullWidth: false
  }
}

// rac 口味: react-aria-components 元素 (data-hovered / data-focused)
export const v2SnippetRac: V2SlotDef<V2SnippetSlot, V2SnippetProps> = {
  slots: {
    base: 'inline-flex items-center justify-between h-fit rounded-(--heroui-radius-large) gap-2',
    pre: 'bg-transparent text-inherit font-mono font-normal inline-block whitespace-nowrap',
    content: 'flex flex-col',
    symbol: 'select-none',
    copyButton: [
      'group',
      'relative',
      'z-10',
      'text-lg',
      'text-inherit',
      'data-[hovered=true]:bg-transparent'
    ],
    copyIcon: [
      'absolute text-inherit opacity-100 scale-100 group-data-[copied=true]:opacity-0 group-data-[copied=true]:scale-50'
    ],
    checkIcon: [
      'absolute text-inherit opacity-0 scale-50 group-data-[copied=true]:opacity-100 group-data-[copied=true]:scale-100'
    ]
  },
  variants: {
    variant: {
      flat: '',
      solid: '',
      bordered: 'border-2 bg-transparent',
      shadow: ''
    },
    color: {
      default: {},
      primary: {},
      secondary: {},
      success: {},
      warning: {},
      danger: {}
    },
    size: {
      sm: { base: 'px-1.5 py-0.5 text-xs rounded-(--heroui-radius-small)' },
      md: { base: 'px-3 py-1.5 text-sm rounded-(--heroui-radius-medium)' },
      lg: { base: 'px-4 py-2 text-base rounded-(--heroui-radius-large)' }
    },
    radius: {
      none: { base: 'rounded-none' },
      sm: { base: 'rounded-(--heroui-radius-small)' },
      md: { base: 'rounded-(--heroui-radius-medium)' },
      lg: { base: 'rounded-(--heroui-radius-large)' }
    },
    fullWidth: { true: { base: 'w-full' } },
    disableAnimation: {
      true: {},
      false: {
        copyIcon: 'transition-transform-opacity',
        checkIcon: 'transition-transform-opacity'
      }
    }
  },
  compoundVariants: [
    {
      variant: ['solid', 'shadow'],
      color: 'default',
      class: { copyButton: 'data-[focus-visible]:outline-default-foreground' }
    },
    {
      variant: ['solid', 'shadow'],
      color: 'primary',
      class: { copyButton: 'data-[focus-visible]:outline-primary-foreground' }
    },
    {
      variant: ['solid', 'shadow'],
      color: 'secondary',
      class: { copyButton: 'data-[focus-visible]:outline-secondary-foreground' }
    },
    {
      variant: ['solid', 'shadow'],
      color: 'success',
      class: { copyButton: 'data-[focus-visible]:outline-success-foreground' }
    },
    {
      variant: ['solid', 'shadow'],
      color: 'warning',
      class: { copyButton: 'data-[focus-visible]:outline-warning-foreground' }
    },
    {
      variant: ['solid', 'shadow'],
      color: 'danger',
      class: { copyButton: 'data-[focus-visible]:outline-danger-foreground' }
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
    }
  ],
  defaultVariants: {
    color: 'default',
    variant: 'flat',
    size: 'md',
    fullWidth: false
  }
}
