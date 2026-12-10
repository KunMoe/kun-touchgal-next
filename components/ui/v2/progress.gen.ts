// 生成文件, 不要手改: 由 B1 生成器 (gen-v2-tables.mjs, 不在仓库里) 从 @heroui/theme 2.4.19 的
// tv() 定义 (progress) 冻结而来; 主题包还装着的期间, 与上游逐字一致由
// components/ui/v2/__tests__/tables.test.ts 核对, 之后冻结不变。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2ProgressSlot =
  'base' | 'label' | 'labelWrapper' | 'value' | 'track' | 'indicator'

export type V2ProgressProps = {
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
  isStriped?: boolean | null
  isIndeterminate?: boolean | null
  isDisabled?: boolean | null
  disableAnimation?: boolean | null
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Progress: V2SlotDef<V2ProgressSlot, V2ProgressProps> = {
  slots: {
    base: 'flex flex-col gap-2 w-full',
    label: '',
    labelWrapper: 'flex justify-between',
    value: '',
    track: 'z-0 relative bg-default-300/50 overflow-hidden rtl:rotate-180',
    indicator: 'h-full'
  },
  variants: {
    color: {
      default: { indicator: 'bg-default-400' },
      primary: { indicator: 'bg-primary' },
      secondary: { indicator: 'bg-secondary' },
      success: { indicator: 'bg-success' },
      warning: { indicator: 'bg-warning' },
      danger: { indicator: 'bg-danger' }
    },
    size: {
      sm: { label: 'text-sm', value: 'text-sm', track: 'h-1' },
      md: { label: 'text-base', value: 'text-base', track: 'h-3' },
      lg: { label: 'text-lg', value: 'text-lg', track: 'h-5' }
    },
    radius: {
      none: { track: 'rounded-none', indicator: 'rounded-none' },
      sm: {
        track: 'rounded-(--heroui-radius-small)',
        indicator: 'rounded-(--heroui-radius-small)'
      },
      md: {
        track: 'rounded-(--heroui-radius-medium)',
        indicator: 'rounded-(--heroui-radius-medium)'
      },
      lg: {
        track: 'rounded-(--heroui-radius-large)',
        indicator: 'rounded-(--heroui-radius-large)'
      },
      full: { track: 'rounded-full', indicator: 'rounded-full' }
    },
    isStriped: {
      true: { indicator: 'bg-stripe-gradient-default bg-stripe-size' }
    },
    isIndeterminate: {
      true: {
        indicator: [
          'absolute',
          'w-full',
          'origin-left',
          'animate-indeterminate-bar'
        ]
      }
    },
    isDisabled: { true: { base: 'opacity-50 cursor-not-allowed' } },
    disableAnimation: {
      true: {},
      false: { indicator: 'transition-transform !duration-500' }
    }
  },
  compoundVariants: [
    {
      disableAnimation: true,
      isIndeterminate: false,
      class: { indicator: '!transition-none motion-reduce:transition-none' }
    },
    {
      color: 'primary',
      isStriped: true,
      class: { indicator: 'bg-stripe-gradient-primary bg-stripe-size' }
    },
    {
      color: 'secondary',
      isStriped: true,
      class: { indicator: 'bg-stripe-gradient-secondary bg-stripe-size' }
    },
    {
      color: 'success',
      isStriped: true,
      class: { indicator: 'bg-stripe-gradient-success bg-stripe-size' }
    },
    {
      color: 'warning',
      isStriped: true,
      class: { indicator: 'bg-stripe-gradient-warning bg-stripe-size' }
    },
    {
      color: 'danger',
      isStriped: true,
      class: { indicator: 'bg-stripe-gradient-danger bg-stripe-size' }
    }
  ],
  defaultVariants: {
    color: 'primary',
    size: 'md',
    radius: 'full',
    isStriped: false,
    isIndeterminate: false,
    isDisabled: false
  }
}
