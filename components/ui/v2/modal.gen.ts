// 生成文件, 不要手改: 由 B1 生成器 (gen-v2-tables.mjs, 不在仓库里) 从 @heroui/theme 2.4.19 的
// tv() 定义 (modal) 冻结而来; 主题包还装着的期间, 与上游逐字一致由
// components/ui/v2/__tests__/tables.test.ts 核对, 之后冻结不变。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2ModalSlot =
  'base' | 'wrapper' | 'backdrop' | 'header' | 'body' | 'footer' | 'closeButton'

export type V2ModalProps = {
  size?:
    | 'xs'
    | 'sm'
    | 'md'
    | 'lg'
    | 'xl'
    | '2xl'
    | '3xl'
    | '4xl'
    | '5xl'
    | 'full'
    | null
  radius?: 'none' | 'sm' | 'md' | 'lg' | null
  placement?:
    'auto' | 'center' | 'top' | 'top-center' | 'bottom' | 'bottom-center' | null
  shadow?: 'none' | 'sm' | 'md' | 'lg' | null
  backdrop?: 'transparent' | 'opaque' | 'blur' | null
  scrollBehavior?: 'normal' | 'inside' | 'outside' | null
  disableAnimation?: boolean | null
}

// rac 口味: react-aria-components 元素 (data-hovered / data-focused)
export const v2ModalRac: V2SlotDef<V2ModalSlot, V2ModalProps> = {
  slots: {
    base: [
      'flex',
      'flex-col',
      'relative',
      'bg-white',
      'z-50',
      'w-full',
      'box-border',
      'bg-content1',
      'outline-hidden',
      'mx-1',
      'my-1',
      'sm:mx-6',
      'sm:my-16'
    ],
    wrapper: [
      'flex',
      'w-screen',
      'h-[100dvh]',
      'fixed',
      'inset-0',
      'z-50',
      'overflow-x-auto',
      'justify-center',
      'h-[--visual-viewport-height]'
    ],
    backdrop: 'z-50',
    header: 'flex py-4 px-6 flex-initial text-lg font-semibold',
    body: 'flex flex-1 flex-col gap-3 px-6 py-2',
    footer: 'flex flex-row gap-2 px-6 py-4 justify-end',
    closeButton: [
      'absolute',
      'appearance-none',
      'outline-hidden',
      'select-none',
      'top-1',
      'end-1',
      'p-2',
      'text-foreground-500',
      'rounded-full',
      'hover:bg-default-100',
      'active:bg-default-200',
      'tap-highlight-transparent',
      'outline-hidden',
      'data-[focus-visible=true]:z-10',
      'data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-solid',
      'data-[focus-visible=true]:outline-focus',
      'data-[focus-visible=true]:outline-offset-2'
    ]
  },
  variants: {
    size: {
      xs: { base: 'max-w-xs' },
      sm: { base: 'max-w-sm' },
      md: { base: 'max-w-md' },
      lg: { base: 'max-w-lg' },
      xl: { base: 'max-w-xl' },
      '2xl': { base: 'max-w-2xl' },
      '3xl': { base: 'max-w-3xl' },
      '4xl': { base: 'max-w-4xl' },
      '5xl': { base: 'max-w-5xl' },
      full: {
        base: 'my-0 mx-0 sm:mx-0 sm:my-0 max-w-full h-[100dvh] min-h-[100dvh] !rounded-none'
      }
    },
    radius: {
      none: { base: 'rounded-none' },
      sm: { base: 'rounded-(--heroui-radius-small)' },
      md: { base: 'rounded-(--heroui-radius-medium)' },
      lg: { base: 'rounded-(--heroui-radius-large)' }
    },
    placement: {
      auto: { wrapper: 'items-end sm:items-center' },
      center: { wrapper: 'items-center sm:items-center' },
      top: { wrapper: 'items-start sm:items-start' },
      'top-center': { wrapper: 'items-start sm:items-center' },
      bottom: { wrapper: 'items-end sm:items-end' },
      'bottom-center': { wrapper: 'items-end sm:items-center' }
    },
    shadow: {
      none: { base: 'shadow-none' },
      sm: { base: 'shadow-(--heroui-box-shadow-small)' },
      md: { base: 'shadow-(--heroui-box-shadow-medium)' },
      lg: { base: 'shadow-(--heroui-box-shadow-large)' }
    },
    backdrop: {
      transparent: { backdrop: 'hidden' },
      opaque: { backdrop: 'bg-overlay/50 backdrop-opacity-50' },
      blur: { backdrop: 'backdrop-blur-md backdrop-saturate-150 bg-overlay/30' }
    },
    scrollBehavior: {
      normal: { base: 'overflow-y-hidden' },
      inside: { base: 'max-h-[calc(100%_-_8rem)]', body: 'overflow-y-auto' },
      outside: {
        wrapper: 'items-start sm:items-start overflow-y-auto',
        base: 'my-16'
      }
    },
    disableAnimation: {
      false: {
        wrapper: [
          '[--scale-enter:100%]',
          '[--scale-exit:100%]',
          '[--slide-enter:0px]',
          '[--slide-exit:80px]',
          'sm:[--scale-enter:100%]',
          'sm:[--scale-exit:103%]',
          'sm:[--slide-enter:0px]',
          'sm:[--slide-exit:0px]'
        ]
      }
    }
  },
  compoundVariants: [
    {
      backdrop: ['opaque', 'blur'],
      class: { backdrop: 'w-screen h-screen fixed inset-0' }
    }
  ],
  defaultVariants: {
    size: 'md',
    radius: 'lg',
    shadow: 'sm',
    placement: 'auto',
    backdrop: 'opaque',
    scrollBehavior: 'normal'
  }
}
