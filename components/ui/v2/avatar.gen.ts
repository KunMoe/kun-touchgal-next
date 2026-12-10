// 生成文件, 不要手改: 由 B1 生成器 (gen-v2-tables.mjs, 不在仓库里) 从 @heroui/theme 2.4.19 的
// tv() 定义 (avatar) 冻结而来; 主题包还装着的期间, 与上游逐字一致由
// components/ui/v2/__tests__/tables.test.ts 核对, 之后冻结不变。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2AvatarSlot = 'base' | 'img' | 'fallback' | 'name' | 'icon'

export type V2AvatarProps = {
  size?: 'sm' | 'md' | 'lg' | null
  color?:
    | 'default'
    | 'primary'
    | 'secondary'
    | 'success'
    | 'warning'
    | 'danger'
    | null
  radius?: 'none' | 'sm' | 'md' | 'lg' | 'full' | null
  isBordered?: boolean | null
  isDisabled?: boolean | null
  isInGroup?: boolean | null
  isInGridGroup?: boolean | null
  disableAnimation?: boolean | null
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Avatar: V2SlotDef<V2AvatarSlot, V2AvatarProps> = {
  slots: {
    base: [
      'flex',
      'relative',
      'justify-center',
      'items-center',
      'box-border',
      'overflow-hidden',
      'align-middle',
      'text-white',
      'z-0',
      'outline-hidden',
      'data-[focus-visible=true]:z-10',
      'data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-solid',
      'data-[focus-visible=true]:outline-focus',
      'data-[focus-visible=true]:outline-offset-2'
    ],
    img: [
      'flex',
      'object-cover',
      'w-full',
      'h-full',
      'transition-opacity',
      '!duration-500',
      'opacity-0',
      'data-[loaded=true]:opacity-100'
    ],
    fallback: [
      'absolute',
      'top-1/2',
      'left-1/2',
      '-translate-x-1/2',
      '-translate-y-1/2',
      'flex',
      'items-center',
      'justify-center'
    ],
    name: [
      'absolute',
      'top-1/2',
      'left-1/2',
      '-translate-x-1/2',
      '-translate-y-1/2',
      'font-normal',
      'text-center',
      'text-inherit'
    ],
    icon: [
      'absolute',
      'top-1/2',
      'left-1/2',
      '-translate-x-1/2',
      '-translate-y-1/2',
      'flex',
      'items-center',
      'justify-center',
      'text-inherit',
      'w-full',
      'h-full'
    ]
  },
  variants: {
    size: {
      sm: { base: 'w-8 h-8 text-xs' },
      md: { base: 'w-10 h-10 text-xs' },
      lg: { base: 'w-14 h-14 text-sm' }
    },
    color: {
      default: { base: 'bg-default text-default-foreground' },
      primary: { base: 'bg-primary text-primary-foreground' },
      secondary: { base: 'bg-secondary text-secondary-foreground' },
      success: { base: 'bg-success text-success-foreground' },
      warning: { base: 'bg-warning text-warning-foreground' },
      danger: { base: 'bg-danger text-danger-foreground' }
    },
    radius: {
      none: { base: 'rounded-none' },
      sm: { base: 'rounded-(--heroui-radius-small)' },
      md: { base: 'rounded-(--heroui-radius-medium)' },
      lg: { base: 'rounded-(--heroui-radius-large)' },
      full: { base: 'rounded-full' }
    },
    isBordered: {
      true: {
        base: 'ring-2 ring-offset-2 ring-offset-background dark:ring-offset-background-dark'
      }
    },
    isDisabled: { true: { base: 'opacity-50' } },
    isInGroup: {
      true: {
        base: [
          '-ms-2 data-[hover=true]:-translate-x-3 rtl:data-[hover=true]:translate-x-3 transition-transform',
          'data-[focus-visible=true]:-translate-x-3 rtl:data-[focus-visible=true]:translate-x-3'
        ]
      }
    },
    isInGridGroup: { true: { base: 'm-0 data-[hover=true]:translate-x-0' } },
    disableAnimation: {
      true: { base: 'transition-none', img: 'transition-none' },
      false: {}
    }
  },
  compoundVariants: [
    { color: 'default', isBordered: true, class: { base: 'ring-default' } },
    { color: 'primary', isBordered: true, class: { base: 'ring-primary' } },
    { color: 'secondary', isBordered: true, class: { base: 'ring-secondary' } },
    { color: 'success', isBordered: true, class: { base: 'ring-success' } },
    { color: 'warning', isBordered: true, class: { base: 'ring-warning' } },
    { color: 'danger', isBordered: true, class: { base: 'ring-danger' } }
  ],
  defaultVariants: { size: 'md', color: 'default', radius: 'full' }
}
