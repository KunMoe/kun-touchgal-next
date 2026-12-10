// 生成文件, 不要手改: 由 B1 生成器 (gen-v2-tables.mjs, 不在仓库里) 从 @heroui/theme 2.4.19 的
// tv() 定义 (popover) 冻结而来; 主题包还装着的期间, 与上游逐字一致由
// components/ui/v2/__tests__/tables.test.ts 核对, 之后冻结不变。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2PopoverSlot =
  'base' | 'content' | 'trigger' | 'backdrop' | 'arrow'

export type V2PopoverProps = {
  size?: 'sm' | 'md' | 'lg' | null
  color?:
    | 'default'
    | 'foreground'
    | 'primary'
    | 'secondary'
    | 'success'
    | 'warning'
    | 'danger'
    | null
  radius?: 'none' | 'sm' | 'md' | 'lg' | 'full' | null
  shadow?: 'none' | 'sm' | 'md' | 'lg' | null
  backdrop?: 'transparent' | 'opaque' | 'blur' | null
  triggerScaleOnOpen?: boolean | null
  disableAnimation?: boolean | null
  isTriggerDisabled?: boolean | null
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Popover: V2SlotDef<V2PopoverSlot, V2PopoverProps> = {
  slots: {
    base: [
      'z-0',
      'relative',
      'bg-transparent',
      "before:content-['']",
      'before:hidden',
      'before:z-[-1]',
      'before:absolute',
      'before:rotate-45',
      'before:w-2.5',
      'before:h-2.5',
      'before:rounded-sm',
      'data-[arrow=true]:before:block',
      'data-[placement=top]:before:-bottom-[calc(theme(spacing.5)/4_-_1.5px)]',
      'data-[placement=top]:before:left-1/2',
      'data-[placement=top]:before:-translate-x-1/2',
      'data-[placement=top-start]:before:-bottom-[calc(theme(spacing.5)/4_-_1.5px)]',
      'data-[placement=top-start]:before:left-3',
      'data-[placement=top-end]:before:-bottom-[calc(theme(spacing.5)/4_-_1.5px)]',
      'data-[placement=top-end]:before:right-3',
      'data-[placement=bottom]:before:-top-[calc(theme(spacing.5)/4_-_1.5px)]',
      'data-[placement=bottom]:before:left-1/2',
      'data-[placement=bottom]:before:-translate-x-1/2',
      'data-[placement=bottom-start]:before:-top-[calc(theme(spacing.5)/4_-_1.5px)]',
      'data-[placement=bottom-start]:before:left-3',
      'data-[placement=bottom-end]:before:-top-[calc(theme(spacing.5)/4_-_1.5px)]',
      'data-[placement=bottom-end]:before:right-3',
      'data-[placement=left]:before:-right-[calc(theme(spacing.5)/4_-_2px)]',
      'data-[placement=left]:before:top-1/2',
      'data-[placement=left]:before:-translate-y-1/2',
      'data-[placement=left-start]:before:-right-[calc(theme(spacing.5)/4_-_3px)]',
      'data-[placement=left-start]:before:top-1/4',
      'data-[placement=left-end]:before:-right-[calc(theme(spacing.5)/4_-_3px)]',
      'data-[placement=left-end]:before:bottom-1/4',
      'data-[placement=right]:before:-left-[calc(theme(spacing.5)/4_-_2px)]',
      'data-[placement=right]:before:top-1/2',
      'data-[placement=right]:before:-translate-y-1/2',
      'data-[placement=right-start]:before:-left-[calc(theme(spacing.5)/4_-_3px)]',
      'data-[placement=right-start]:before:top-1/4',
      'data-[placement=right-end]:before:-left-[calc(theme(spacing.5)/4_-_3px)]',
      'data-[placement=right-end]:before:bottom-1/4',
      'outline-hidden',
      'data-[focus-visible=true]:z-10',
      'data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-solid',
      'data-[focus-visible=true]:outline-focus',
      'data-[focus-visible=true]:outline-offset-2'
    ],
    content: [
      'z-10',
      'px-2.5',
      'py-1',
      'w-full',
      'inline-flex',
      'flex-col',
      'items-center',
      'justify-center',
      'box-border',
      'subpixel-antialiased',
      'outline-hidden',
      'box-border'
    ],
    trigger: ['z-10'],
    backdrop: ['hidden'],
    arrow: []
  },
  variants: {
    size: {
      sm: { content: 'text-xs' },
      md: { content: 'text-sm' },
      lg: { content: 'text-base' }
    },
    color: {
      default: {
        base: 'before:bg-content1 before:shadow-(--heroui-box-shadow-small)',
        content: 'bg-content1'
      },
      foreground: {
        base: 'before:bg-foreground',
        content: 'bg-foreground text-background'
      },
      primary: {
        base: 'before:bg-primary',
        content: 'bg-primary text-primary-foreground'
      },
      secondary: {
        base: 'before:bg-secondary',
        content: 'bg-secondary text-secondary-foreground'
      },
      success: {
        base: 'before:bg-success',
        content: 'bg-success text-success-foreground'
      },
      warning: {
        base: 'before:bg-warning',
        content: 'bg-warning text-warning-foreground'
      },
      danger: {
        base: 'before:bg-danger',
        content: 'bg-danger text-danger-foreground'
      }
    },
    radius: {
      none: { content: 'rounded-none' },
      sm: { content: 'rounded-(--heroui-radius-small)' },
      md: { content: 'rounded-(--heroui-radius-medium)' },
      lg: { content: 'rounded-(--heroui-radius-large)' },
      full: { content: 'rounded-full' }
    },
    shadow: {
      none: { content: 'shadow-none' },
      sm: { content: 'shadow-(--heroui-box-shadow-small)' },
      md: { content: 'shadow-(--heroui-box-shadow-medium)' },
      lg: { content: 'shadow-(--heroui-box-shadow-large)' }
    },
    backdrop: {
      transparent: {},
      opaque: { backdrop: 'bg-overlay/50 backdrop-opacity-50' },
      blur: { backdrop: 'backdrop-blur-sm backdrop-saturate-150 bg-overlay/30' }
    },
    triggerScaleOnOpen: {
      true: {
        trigger: [
          'aria-expanded:scale-[0.97]',
          'aria-expanded:opacity-70',
          'subpixel-antialiased'
        ]
      },
      false: {}
    },
    disableAnimation: { true: { base: 'animate-none' } },
    isTriggerDisabled: {
      true: { trigger: 'opacity-50 pointer-events-none' },
      false: {}
    }
  },
  compoundVariants: [
    {
      backdrop: ['opaque', 'blur'],
      class: { backdrop: 'block w-full h-full fixed inset-0 -z-30' }
    }
  ],
  defaultVariants: {
    color: 'default',
    radius: 'lg',
    size: 'md',
    shadow: 'md',
    backdrop: 'transparent',
    triggerScaleOnOpen: true
  }
}

// rac 口味: react-aria-components 元素 (data-hovered / data-focused); 这张表里没有要改写的前缀, 与 v2Popover 相同
export const v2PopoverRac = v2Popover
