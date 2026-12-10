// 生成文件, 不要手改: 由 B1 生成器 (gen-v2-tables.mjs, 不在仓库里) 从 @heroui/theme 2.4.19 的
// tv() 定义 (spinner) 冻结而来; 主题包还装着的期间, 与上游逐字一致由
// components/ui/v2/__tests__/tables.test.ts 核对, 之后冻结不变。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2SpinnerSlot =
  'base' | 'wrapper' | 'label' | 'circle1' | 'circle2' | 'dots' | 'spinnerBars'

export type V2SpinnerProps = {
  size?: 'sm' | 'md' | 'lg' | null
  color?:
    | 'current'
    | 'white'
    | 'default'
    | 'primary'
    | 'secondary'
    | 'success'
    | 'warning'
    | 'danger'
    | null
  labelColor?:
    | 'foreground'
    | 'primary'
    | 'secondary'
    | 'success'
    | 'warning'
    | 'danger'
    | null
  variant?:
    'default' | 'gradient' | 'wave' | 'dots' | 'spinner' | 'simple' | null
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Spinner: V2SlotDef<V2SpinnerSlot, V2SpinnerProps> = {
  slots: {
    base: 'relative inline-flex flex-col gap-2 items-center justify-center',
    wrapper: 'relative flex',
    label: 'text-foreground dark:text-foreground-dark font-regular',
    circle1: 'absolute w-full h-full rounded-full',
    circle2: 'absolute w-full h-full rounded-full',
    dots: 'relative rounded-full mx-auto',
    spinnerBars: [
      'absolute',
      'animate-fade-out',
      'rounded-full',
      'w-[25%]',
      'h-[8%]',
      'left-[calc(37.5%)]',
      'top-[calc(46%)]',
      'spinner-bar-animation'
    ]
  },
  variants: {
    size: {
      sm: {
        wrapper: 'w-5 h-5',
        circle1: 'border-2',
        circle2: 'border-2',
        dots: 'size-1',
        label: 'text-sm'
      },
      md: {
        wrapper: 'w-8 h-8',
        circle1: 'border-3',
        circle2: 'border-3',
        dots: 'size-1.5',
        label: 'text-base'
      },
      lg: {
        wrapper: 'w-10 h-10',
        circle1: 'border-3',
        circle2: 'border-3',
        dots: 'size-2',
        label: 'text-lg'
      }
    },
    color: {
      current: {
        circle1: 'border-b-current',
        circle2: 'border-b-current',
        dots: 'bg-current',
        spinnerBars: 'bg-current'
      },
      white: {
        circle1: 'border-b-white',
        circle2: 'border-b-white',
        dots: 'bg-white',
        spinnerBars: 'bg-white'
      },
      default: {
        circle1: 'border-b-default',
        circle2: 'border-b-default',
        dots: 'bg-default',
        spinnerBars: 'bg-default'
      },
      primary: {
        circle1: 'border-b-primary',
        circle2: 'border-b-primary',
        dots: 'bg-primary',
        spinnerBars: 'bg-primary'
      },
      secondary: {
        circle1: 'border-b-secondary',
        circle2: 'border-b-secondary',
        dots: 'bg-secondary',
        spinnerBars: 'bg-secondary'
      },
      success: {
        circle1: 'border-b-success',
        circle2: 'border-b-success',
        dots: 'bg-success',
        spinnerBars: 'bg-success'
      },
      warning: {
        circle1: 'border-b-warning',
        circle2: 'border-b-warning',
        dots: 'bg-warning',
        spinnerBars: 'bg-warning'
      },
      danger: {
        circle1: 'border-b-danger',
        circle2: 'border-b-danger',
        dots: 'bg-danger',
        spinnerBars: 'bg-danger'
      }
    },
    labelColor: {
      foreground: { label: 'text-foreground' },
      primary: { label: 'text-primary' },
      secondary: { label: 'text-secondary' },
      success: { label: 'text-success' },
      warning: { label: 'text-warning' },
      danger: { label: 'text-danger' }
    },
    variant: {
      default: {
        circle1: [
          'animate-spinner-ease-spin',
          'border-solid',
          'border-t-transparent',
          'border-l-transparent',
          'border-r-transparent'
        ],
        circle2: [
          'opacity-75',
          'animate-spinner-linear-spin',
          'border-dotted',
          'border-t-transparent',
          'border-l-transparent',
          'border-r-transparent'
        ]
      },
      gradient: {
        circle1: [
          'border-0',
          'bg-gradient-to-b',
          'from-transparent',
          'via-transparent',
          'to-primary',
          'animate-spinner-linear-spin',
          '[animation-duration:1s]',
          '[-webkit-mask:radial-gradient(closest-side,rgba(0,0,0,0.0)calc(100%-3px),rgba(0,0,0,1)calc(100%-3px))]'
        ],
        circle2: ['hidden']
      },
      wave: {
        wrapper: 'translate-y-3/4',
        dots: ['animate-sway', 'spinner-dot-animation']
      },
      dots: {
        wrapper: 'translate-y-2/4',
        dots: ['animate-blink', 'spinner-dot-blink-animation']
      },
      spinner: {},
      simple: {
        wrapper: 'text-foreground h-5 w-5 animate-spin',
        circle1: 'opacity-25',
        circle2: 'opacity-75'
      }
    }
  },
  compoundVariants: [
    { variant: 'gradient', color: 'current', class: { circle1: 'to-current' } },
    { variant: 'gradient', color: 'white', class: { circle1: 'to-white' } },
    { variant: 'gradient', color: 'default', class: { circle1: 'to-default' } },
    { variant: 'gradient', color: 'primary', class: { circle1: 'to-primary' } },
    {
      variant: 'gradient',
      color: 'secondary',
      class: { circle1: 'to-secondary' }
    },
    { variant: 'gradient', color: 'success', class: { circle1: 'to-success' } },
    { variant: 'gradient', color: 'warning', class: { circle1: 'to-warning' } },
    { variant: 'gradient', color: 'danger', class: { circle1: 'to-danger' } },
    { variant: 'wave', size: 'sm', class: { wrapper: 'w-5 h-5' } },
    { variant: 'wave', size: 'md', class: { wrapper: 'w-8 h-8' } },
    { variant: 'wave', size: 'lg', class: { wrapper: 'w-12 h-12' } },
    { variant: 'dots', size: 'sm', class: { wrapper: 'w-5 h-5' } },
    { variant: 'dots', size: 'md', class: { wrapper: 'w-8 h-8' } },
    { variant: 'dots', size: 'lg', class: { wrapper: 'w-12 h-12' } },
    { variant: 'simple', size: 'sm', class: { wrapper: 'w-5 h-5' } },
    { variant: 'simple', size: 'md', class: { wrapper: 'w-8 h-8' } },
    { variant: 'simple', size: 'lg', class: { wrapper: 'w-12 h-12' } },
    { variant: 'simple', color: 'current', class: { wrapper: 'text-current' } },
    { variant: 'simple', color: 'white', class: { wrapper: 'text-white' } },
    { variant: 'simple', color: 'default', class: { wrapper: 'text-default' } },
    { variant: 'simple', color: 'primary', class: { wrapper: 'text-primary' } },
    {
      variant: 'simple',
      color: 'secondary',
      class: { wrapper: 'text-secondary' }
    },
    { variant: 'simple', color: 'success', class: { wrapper: 'text-success' } },
    { variant: 'simple', color: 'warning', class: { wrapper: 'text-warning' } },
    { variant: 'simple', color: 'danger', class: { wrapper: 'text-danger' } }
  ],
  defaultVariants: {
    size: 'md',
    color: 'primary',
    labelColor: 'foreground',
    variant: 'default'
  }
}
