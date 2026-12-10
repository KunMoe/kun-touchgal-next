// 生成文件, 不要手改: 由 B1 生成器 (gen-v2-tables.mjs, 不在仓库里) 从 @heroui/theme 2.4.19 的
// tv() 定义 (toggle) 冻结而来; 主题包还装着的期间, 与上游逐字一致由
// components/ui/v2/__tests__/tables.test.ts 核对, 之后冻结不变。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2ToggleSlot =
  | 'base'
  | 'wrapper'
  | 'thumb'
  | 'hiddenInput'
  | 'startContent'
  | 'endContent'
  | 'thumbIcon'
  | 'label'

export type V2ToggleProps = {
  color?:
    | 'default'
    | 'primary'
    | 'secondary'
    | 'success'
    | 'warning'
    | 'danger'
    | null
  size?: 'sm' | 'md' | 'lg' | null
  isDisabled?: boolean | null
  disableAnimation?: boolean | null
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Toggle: V2SlotDef<V2ToggleSlot, V2ToggleProps> = {
  slots: {
    base: 'group relative max-w-fit inline-flex items-center justify-start cursor-pointer touch-none tap-highlight-transparent select-none',
    wrapper: [
      'px-1',
      'relative',
      'inline-flex',
      'items-center',
      'justify-start',
      'shrink-0',
      'overflow-hidden',
      'bg-default-200',
      'rounded-full',
      'outline-hidden',
      'group-data-[focus-visible=true]:z-10',
      'group-data-[focus-visible=true]:ring-2',
      'group-data-[focus-visible=true]:ring-focus',
      'group-data-[focus-visible=true]:ring-offset-2',
      'group-data-[focus-visible=true]:ring-offset-background'
    ],
    thumb: [
      'z-10',
      'flex',
      'items-center',
      'justify-center',
      'bg-white',
      'shadow-(--heroui-box-shadow-small)',
      'rounded-full',
      'origin-right',
      'pointer-events-none'
    ],
    hiddenInput: [
      'font-inherit',
      'text-[100%]',
      'leading-[1.15]',
      'm-0',
      'p-0',
      'overflow-visible',
      'box-border',
      'absolute',
      'top-0',
      'w-full',
      'h-full',
      'opacity-[0.0001]',
      'z-[1]',
      'cursor-pointer',
      'disabled:cursor-default'
    ],
    startContent: 'z-0 absolute start-1.5 text-current',
    endContent: 'z-0 absolute end-1.5 text-default-600',
    thumbIcon: 'text-black',
    label: 'relative text-foreground select-none ms-2'
  },
  variants: {
    color: {
      default: {
        wrapper: [
          'group-data-[selected=true]:bg-default-400',
          'group-data-[selected=true]:text-default-foreground'
        ]
      },
      primary: {
        wrapper: [
          'group-data-[selected=true]:bg-primary',
          'group-data-[selected=true]:text-primary-foreground'
        ]
      },
      secondary: {
        wrapper: [
          'group-data-[selected=true]:bg-secondary',
          'group-data-[selected=true]:text-secondary-foreground'
        ]
      },
      success: {
        wrapper: [
          'group-data-[selected=true]:bg-success',
          'group-data-[selected=true]:text-success-foreground'
        ]
      },
      warning: {
        wrapper: [
          'group-data-[selected=true]:bg-warning',
          'group-data-[selected=true]:text-warning-foreground'
        ]
      },
      danger: {
        wrapper: [
          'group-data-[selected=true]:bg-danger',
          'data-[selected=true]:text-danger-foreground'
        ]
      }
    },
    size: {
      sm: {
        wrapper: 'w-10 h-6',
        thumb: ['w-4 h-4 text-xs', 'group-data-[selected=true]:ms-4'],
        endContent: 'text-xs',
        startContent: 'text-xs',
        label: 'text-sm'
      },
      md: {
        wrapper: 'w-12 h-7',
        thumb: ['w-5 h-5 text-sm', 'group-data-[selected=true]:ms-5'],
        endContent: 'text-sm',
        startContent: 'text-sm',
        label: 'text-base'
      },
      lg: {
        wrapper: 'w-14 h-8',
        thumb: ['w-6 h-6 text-base', 'group-data-[selected=true]:ms-6'],
        endContent: 'text-base',
        startContent: 'text-base',
        label: 'text-lg'
      }
    },
    isDisabled: { true: { base: 'opacity-50 pointer-events-none' } },
    disableAnimation: {
      true: { wrapper: 'transition-none', thumb: 'transition-none' },
      false: {
        wrapper: 'transition-background',
        thumb: 'transition-all',
        startContent: [
          'opacity-0',
          'scale-50',
          'transition-transform-opacity',
          'group-data-[selected=true]:scale-100',
          'group-data-[selected=true]:opacity-100'
        ],
        endContent: [
          'opacity-100',
          'transition-transform-opacity',
          'group-data-[selected=true]:translate-x-3',
          'group-data-[selected=true]:opacity-0'
        ]
      }
    }
  },
  compoundVariants: [
    {
      disableAnimation: false,
      size: 'sm',
      class: {
        thumb: [
          'group-data-[pressed=true]:w-5',
          'group-data-[selected]:group-data-[pressed]:ml-3'
        ]
      }
    },
    {
      disableAnimation: false,
      size: 'md',
      class: {
        thumb: [
          'group-data-[pressed=true]:w-6',
          'group-data-[selected]:group-data-[pressed]:ml-4'
        ]
      }
    },
    {
      disableAnimation: false,
      size: 'lg',
      class: {
        thumb: [
          'group-data-[pressed=true]:w-7',
          'group-data-[selected]:group-data-[pressed]:ml-5'
        ]
      }
    }
  ],
  defaultVariants: { color: 'primary', size: 'md', isDisabled: false }
}

// rac 口味: react-aria-components 元素 (data-hovered / data-focused); 这张表里没有要改写的前缀, 与 v2Toggle 相同
export const v2ToggleRac = v2Toggle
