// 生成文件, 不要手改: 由 B1 生成器 (gen-v2-tables.mjs, 不在仓库里) 从 @heroui/theme 2.4.19 的
// tv() 定义 (slider) 冻结而来; 主题包还装着的期间, 与上游逐字一致由
// components/ui/v2/__tests__/tables.test.ts 核对, 之后冻结不变。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2SliderSlot =
  | 'base'
  | 'labelWrapper'
  | 'label'
  | 'value'
  | 'step'
  | 'mark'
  | 'trackWrapper'
  | 'track'
  | 'filler'
  | 'thumb'
  | 'startContent'
  | 'endContent'

export type V2SliderProps = {
  size?: 'sm' | 'md' | 'lg' | null
  radius?: 'none' | 'sm' | 'md' | 'lg' | 'full' | null
  color?:
    | 'foreground'
    | 'primary'
    | 'secondary'
    | 'success'
    | 'warning'
    | 'danger'
    | null
  isVertical?: boolean | null
  isDisabled?: boolean | null
  hasMarks?: boolean | null
  showOutline?: boolean | null
  hideValue?: boolean | null
  hideThumb?: boolean | null
  hasSingleThumb?: boolean | null
  disableAnimation?: boolean | null
  disableThumbScale?: boolean | null
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Slider: V2SlotDef<V2SliderSlot, V2SliderProps> = {
  slots: {
    base: 'flex flex-col w-full gap-1',
    labelWrapper: 'w-full flex justify-between items-center',
    label: '',
    value: '',
    step: [
      'h-1.5',
      'w-1.5',
      'absolute',
      'rounded-full',
      'bg-default-300/50',
      'data-[in-range=true]:bg-background/50'
    ],
    mark: [
      'absolute',
      'text-sm',
      'cursor-default',
      'opacity-50',
      'data-[in-range=true]:opacity-100'
    ],
    trackWrapper: 'relative flex gap-2',
    track: ['flex', 'w-full', 'relative', 'rounded-full', 'bg-default-300/50'],
    filler: 'h-full absolute',
    thumb: [
      'flex',
      'justify-center',
      'items-center',
      'before:absolute',
      'before:w-11',
      'before:h-11',
      'before:rounded-full',
      'after:shadow-(--heroui-box-shadow-small)',
      'after:shadow-(--heroui-box-shadow-small)',
      'after:bg-background',
      'data-[focused=true]:z-10',
      [
        'outline-hidden',
        'data-[focus-visible=true]:z-10',
        'data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-solid',
        'data-[focus-visible=true]:outline-focus',
        'data-[focus-visible=true]:outline-offset-2'
      ]
    ],
    startContent: [],
    endContent: []
  },
  variants: {
    size: {
      sm: {
        label: 'text-sm',
        value: 'text-sm',
        thumb: 'w-5 h-5 after:w-4 after:h-4',
        step: 'data-[in-range=false]:bg-default-200'
      },
      md: {
        thumb: 'w-6 h-6 after:w-5 after:h-5',
        label: 'text-sm',
        value: 'text-sm'
      },
      lg: {
        thumb: 'h-7 w-7 after:w-5 after:h-5',
        step: 'w-2 h-2',
        label: 'text-base',
        value: 'text-base',
        mark: 'mt-2'
      }
    },
    radius: {
      none: { thumb: 'rounded-none after:rounded-none' },
      sm: {
        thumb:
          'rounded-[calc(var(--heroui-radius-small)/2)] after:rounded-[calc(var(--heroui-radius-small)/3)]'
      },
      md: {
        thumb:
          'rounded-[calc(var(--heroui-radius-medium)/2)] after:rounded-[calc(var(--heroui-radius-medium)/3)]'
      },
      lg: {
        thumb:
          'rounded-[calc(var(--heroui-radius-large)/1.5)] after:rounded-[calc(var(--heroui-radius-large)/2)]'
      },
      full: { thumb: 'rounded-full after:rounded-full' }
    },
    color: {
      foreground: { filler: 'bg-foreground', thumb: 'bg-foreground' },
      primary: { filler: 'bg-primary', thumb: 'bg-primary' },
      secondary: { filler: 'bg-secondary', thumb: 'bg-secondary' },
      success: { filler: 'bg-success', thumb: 'bg-success' },
      warning: { filler: 'bg-warning', thumb: 'bg-warning' },
      danger: { filler: 'bg-danger', thumb: 'bg-danger' }
    },
    isVertical: {
      true: {
        base: 'w-auto h-full flex-col-reverse items-center',
        trackWrapper: 'flex-col h-full justify-center items-center',
        filler: 'w-full h-auto',
        thumb: 'left-1/2',
        track: 'h-full border-y-transparent',
        labelWrapper: 'flex-col justify-center items-center',
        step: ['left-1/2', '-translate-x-1/2', 'translate-y-1/2'],
        mark: ['left-1/2', 'ml-1', 'translate-x-1/2', 'translate-y-1/2']
      },
      false: {
        thumb: 'top-1/2',
        trackWrapper: 'items-center',
        track: 'border-x-transparent',
        step: ['top-1/2', '-translate-x-1/2', '-translate-y-1/2'],
        mark: ['top-1/2', 'mt-1', '-translate-x-1/2', 'translate-y-1/2']
      }
    },
    isDisabled: {
      false: { thumb: ['cursor-grab', 'data-[dragging=true]:cursor-grabbing'] },
      true: { base: 'opacity-50', thumb: 'cursor-default' }
    },
    hasMarks: { true: { base: 'mb-5', mark: 'cursor-pointer' }, false: {} },
    showOutline: {
      true: { thumb: 'ring-2 ring-background' },
      false: { thumb: 'ring-transparent border-0' }
    },
    hideValue: { true: { value: 'sr-only' } },
    hideThumb: { true: { thumb: 'sr-only', track: 'cursor-pointer' } },
    hasSingleThumb: { true: {}, false: {} },
    disableAnimation: {
      true: { thumb: 'data-[dragging=true]:after:scale-100' },
      false: {
        thumb: 'after:transition-all motion-reduce:after:transition-none',
        mark: 'transition-opacity motion-reduce:transition-none'
      }
    },
    disableThumbScale: {
      true: {},
      false: { thumb: 'data-[dragging=true]:after:scale-80' }
    }
  },
  compoundVariants: [
    {
      size: ['sm', 'md'],
      showOutline: false,
      class: { thumb: 'shadow-(--heroui-box-shadow-small)' }
    },
    {
      size: 'sm',
      color: 'foreground',
      class: { step: 'data-[in-range=true]:bg-foreground' }
    },
    {
      size: 'sm',
      color: 'primary',
      class: { step: 'data-[in-range=true]:bg-primary' }
    },
    {
      size: 'sm',
      color: 'secondary',
      class: { step: 'data-[in-range=true]:bg-secondary' }
    },
    {
      size: 'sm',
      color: 'success',
      class: { step: 'data-[in-range=true]:bg-success' }
    },
    {
      size: 'sm',
      color: 'warning',
      class: { step: 'data-[in-range=true]:bg-warning' }
    },
    {
      size: 'sm',
      color: 'danger',
      class: { step: 'data-[in-range=true]:bg-danger' }
    },
    {
      size: 'sm',
      isVertical: false,
      class: {
        track:
          'h-1 my-[calc((theme(spacing.5)-theme(spacing.1))/2)] border-x-[calc(theme(spacing.5)/2)]'
      }
    },
    {
      size: 'md',
      isVertical: false,
      class: {
        track:
          'h-3 my-[calc((theme(spacing.6)-theme(spacing.3))/2)] border-x-[calc(theme(spacing.6)/2)]'
      }
    },
    {
      size: 'lg',
      isVertical: false,
      class: {
        track:
          'h-7 my-[calc((theme(spacing.7)-theme(spacing.5))/2)] border-x-[calc(theme(spacing.7)/2)]'
      }
    },
    {
      size: 'sm',
      isVertical: true,
      class: {
        track:
          'w-1 mx-[calc((theme(spacing.5)-theme(spacing.1))/2)] border-y-[calc(theme(spacing.5)/2)]'
      }
    },
    {
      size: 'md',
      isVertical: true,
      class: {
        track:
          'w-3 mx-[calc((theme(spacing.6)-theme(spacing.3))/2)] border-y-[calc(theme(spacing.6)/2)]'
      }
    },
    {
      size: 'lg',
      isVertical: true,
      class: {
        track:
          'w-7 mx-[calc((theme(spacing.7)-theme(spacing.5))/2)] border-y-[calc(theme(spacing.7)/2)]'
      }
    },
    {
      color: 'foreground',
      isVertical: false,
      class: {
        track:
          'data-[fill-start=true]:border-s-foreground data-[fill-end=true]:border-e-foreground'
      }
    },
    {
      color: 'primary',
      isVertical: false,
      class: {
        track:
          'data-[fill-start=true]:border-s-primary data-[fill-end=true]:border-e-primary'
      }
    },
    {
      color: 'secondary',
      isVertical: false,
      class: {
        track:
          'data-[fill-start=true]:border-s-secondary data-[fill-end=true]:border-e-secondary'
      }
    },
    {
      color: 'success',
      isVertical: false,
      class: {
        track:
          'data-[fill-start=true]:border-s-success data-[fill-end=true]:border-e-success'
      }
    },
    {
      color: 'warning',
      isVertical: false,
      class: {
        track:
          'data-[fill-start=true]:border-s-warning data-[fill-end=true]:border-e-warning'
      }
    },
    {
      color: 'danger',
      isVertical: false,
      class: {
        track:
          'data-[fill-start=true]:border-s-danger data-[fill-end=true]:border-e-danger'
      }
    },
    {
      color: 'foreground',
      isVertical: true,
      class: {
        track:
          'data-[fill-start=true]:border-b-foreground data-[fill-end=true]:border-t-foreground'
      }
    },
    {
      color: 'primary',
      isVertical: true,
      class: {
        track:
          'data-[fill-start=true]:border-b-primary data-[fill-end=true]:border-t-primary'
      }
    },
    {
      color: 'secondary',
      isVertical: true,
      class: {
        track:
          'data-[fill-start=true]:border-b-secondary data-[fill-end=true]:border-t-secondary'
      }
    },
    {
      color: 'success',
      isVertical: true,
      class: {
        track:
          'data-[fill-start=true]:border-b-success data-[fill-end=true]:border-t-success'
      }
    },
    {
      color: 'warning',
      isVertical: true,
      class: {
        track:
          'data-[fill-start=true]:border-b-warning data-[fill-end=true]:border-t-warning'
      }
    },
    {
      color: 'danger',
      isVertical: true,
      class: {
        track:
          'data-[fill-start=true]:border-b-danger data-[fill-end=true]:border-t-danger'
      }
    }
  ],
  defaultVariants: {
    size: 'md',
    color: 'primary',
    radius: 'full',
    hideValue: false,
    hideThumb: false,
    isDisabled: false,
    disableThumbScale: false,
    showOutline: false
  }
}

// rac 口味: react-aria-components 元素 (data-hovered / data-focused); 这张表里没有要改写的前缀, 与 v2Slider 相同
export const v2SliderRac = v2Slider
