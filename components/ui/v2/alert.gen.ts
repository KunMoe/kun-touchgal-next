// 生成文件, 不要手改: 由 B1 生成器 (gen-v2-tables.mjs, 不在仓库里) 从 @heroui/theme 2.4.19 的
// tv() 定义 (alert) 冻结而来; 主题包还装着的期间, 与上游逐字一致由
// components/ui/v2/__tests__/tables.test.ts 核对, 之后冻结不变。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2AlertSlot =
  | 'base'
  | 'mainWrapper'
  | 'title'
  | 'description'
  | 'closeButton'
  | 'iconWrapper'
  | 'alertIcon'

export type V2AlertProps = {
  color?:
    | 'default'
    | 'primary'
    | 'secondary'
    | 'success'
    | 'warning'
    | 'danger'
    | null
  variant?: 'solid' | 'flat' | 'faded' | 'bordered' | null
  radius?: 'none' | 'sm' | 'md' | 'lg' | 'full' | null
  hideIcon?: boolean | null
  hideIconWrapper?: boolean | null
  hasContent?: boolean | null
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Alert: V2SlotDef<V2AlertSlot, V2AlertProps> = {
  slots: {
    base: 'flex flex-grow flex-row w-full items-start py-3 px-4 gap-x-1',
    mainWrapper:
      'h-full flex-grow min-h-10 ms-2 flex flex-col box-border items-start text-inherit justify-center',
    title: 'text-sm w-full font-medium block text-inherit leading-5',
    description: 'pl-[1px] text-sm font-normal text-inherit',
    closeButton: 'relative text-inherit translate-x-1 -translate-y-1',
    iconWrapper:
      'flex-none relative w-9 h-9 rounded-full grid place-items-center',
    alertIcon:
      'fill-current w-6 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2'
  },
  variants: {
    color: {
      default: {},
      primary: {},
      secondary: {},
      success: {},
      warning: {},
      danger: {}
    },
    variant: {
      solid: {},
      flat: {},
      faded: { base: 'border' },
      bordered: { base: 'border bg-transparent' }
    },
    radius: {
      none: { base: 'rounded-none' },
      sm: { base: 'rounded-(--heroui-radius-small)' },
      md: { base: 'rounded-(--heroui-radius-medium)' },
      lg: { base: 'rounded-(--heroui-radius-large)' },
      full: { base: 'rounded-full' }
    },
    hideIcon: { true: { iconWrapper: 'hidden' } },
    hideIconWrapper: {
      true: {
        base: 'gap-x-0',
        iconWrapper: '!bg-transparent !shadow-none !border-none'
      }
    },
    hasContent: {
      false: { base: 'items-start', mainWrapper: 'justify-center items-center' }
    }
  },
  compoundVariants: [
    {
      variant: 'solid',
      color: 'default',
      class: {
        base: 'bg-default text-default-foreground',
        closeButton: 'data-[hover]:bg-default-100',
        alertIcon: 'text-default-foreground'
      }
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
      variant: ['flat', 'faded'],
      color: 'default',
      class: {
        base: [
          'bg-default/40 text-default-700',
          'bg-default-100 dark:bg-default-50/50',
          'text-default-foreground'
        ],
        description: 'text-default-600',
        closeButton: 'text-default-400',
        iconWrapper: 'bg-default-50 dark:bg-default-100 border-default-200'
      }
    },
    {
      variant: ['flat', 'faded'],
      color: 'primary',
      class: {
        base: [
          'bg-primary/20 text-primary-600',
          'bg-primary-50 dark:bg-primary-50/50'
        ],
        closeButton: 'text-primary-500 data-[hover]:bg-primary-200',
        iconWrapper: 'bg-primary-50 dark:bg-primary-100 border-primary-100'
      }
    },
    {
      variant: ['flat', 'faded'],
      color: 'secondary',
      class: {
        base: [
          'bg-secondary/20 text-secondary-600',
          'bg-secondary-50 dark:bg-secondary-50/50'
        ],
        closeButton: 'text-secondary-500 data-[hover]:bg-secondary-200',
        iconWrapper:
          'bg-secondary-50 dark:bg-secondary-100 border-secondary-100'
      }
    },
    {
      variant: ['flat', 'faded'],
      color: 'success',
      class: {
        base: [
          'bg-success/20 text-success-700 dark:text-success',
          'bg-success-50 dark:bg-success-50/50'
        ],
        closeButton: 'text-success-500 data-[hover]:bg-success-200',
        iconWrapper: 'bg-success-50 dark:bg-success-100 border-success-100'
      }
    },
    {
      variant: ['flat', 'faded'],
      color: 'warning',
      class: {
        base: [
          'bg-warning/20 text-warning-700 dark:text-warning',
          'bg-warning-50 dark:bg-warning-50/50'
        ],
        closeButton: 'text-warning-500 data-[hover]:bg-warning-200',
        iconWrapper: 'bg-warning-50 dark:bg-warning-100 border-warning-100'
      }
    },
    {
      variant: ['flat', 'faded'],
      color: 'danger',
      class: {
        base: [
          'bg-danger/20 text-danger-600 dark:text-danger-500',
          'bg-danger-50 dark:bg-danger-50/50'
        ],
        closeButton: 'text-danger-500 data-[hover]:bg-danger-200',
        iconWrapper: 'bg-danger-50 dark:bg-danger-100 border-danger-100'
      }
    },
    {
      variant: 'faded',
      color: 'default',
      class: { base: 'border-default-300 dark:border-default-200' }
    },
    {
      variant: 'faded',
      color: 'primary',
      class: { base: 'border-primary-200 dark:border-primary-100' }
    },
    {
      variant: 'faded',
      color: 'secondary',
      class: { base: 'border-secondary-200' }
    },
    {
      variant: 'faded',
      color: 'success',
      class: { base: 'border-success-300 dark:border-success-100' }
    },
    {
      variant: 'faded',
      color: 'warning',
      class: { base: 'border-warning-300 dark:border-warning-100' }
    },
    {
      variant: 'faded',
      color: 'danger',
      class: { base: 'border-danger-200 dark:border-danger-100' }
    },
    {
      variant: 'bordered',
      color: 'default',
      class: {
        base: ['bg-transparent border-default text-foreground'],
        description: 'text-default-600',
        closeButton: 'text-default-400'
      }
    },
    {
      variant: 'bordered',
      color: 'primary',
      class: {
        base: ['bg-transparent border-primary text-primary'],
        closeButton: 'data-[hover]:bg-primary-50'
      }
    },
    {
      variant: 'bordered',
      color: 'secondary',
      class: {
        base: ['bg-transparent border-secondary text-secondary'],
        closeButton: 'data-[hover]:bg-secondary-50'
      }
    },
    {
      variant: 'bordered',
      color: 'success',
      class: {
        base: ['bg-transparent border-success text-success'],
        closeButton: 'data-[hover]:bg-success-50'
      }
    },
    {
      variant: 'bordered',
      color: 'warning',
      class: {
        base: ['bg-transparent border-warning text-warning'],
        closeButton: 'data-[hover]:bg-warning-100'
      }
    },
    {
      variant: 'bordered',
      color: 'danger',
      class: {
        base: ['bg-transparent border-danger text-danger'],
        closeButton: 'data-[hover]:bg-danger-50'
      }
    },
    {
      variant: ['flat', 'bordered', 'faded'],
      class: { iconWrapper: 'shadow-(--heroui-box-shadow-small)' }
    },
    {
      variant: ['flat', 'faded'],
      class: { iconWrapper: 'shadow-(--heroui-box-shadow-small) border-1' }
    },
    {
      variant: 'bordered',
      color: 'default',
      class: { iconWrapper: 'bg-default-200 dark:bg-default-100' }
    },
    {
      variant: 'bordered',
      color: 'primary',
      class: { iconWrapper: 'bg-primary-100 dark:bg-primary-50' }
    },
    {
      variant: 'bordered',
      color: 'secondary',
      class: { iconWrapper: 'bg-secondary-100 dark:bg-secondary-50' }
    },
    {
      variant: 'bordered',
      color: 'success',
      class: { iconWrapper: 'bg-success-100 dark:bg-success-50' }
    },
    {
      variant: 'bordered',
      color: 'warning',
      class: { iconWrapper: 'bg-warning-100 dark:bg-warning-50' }
    },
    {
      variant: 'bordered',
      color: 'danger',
      class: { iconWrapper: 'bg-danger-100 dark:bg-danger-50' }
    }
  ],
  defaultVariants: {
    color: 'default',
    variant: 'flat',
    radius: 'md',
    hideIcon: false,
    hideIconWrapper: false
  }
}

// rac 口味: react-aria-components 元素 (data-hovered / data-focused); 这张表里没有要改写的前缀, 与 v2Alert 相同
export const v2AlertRac = v2Alert
