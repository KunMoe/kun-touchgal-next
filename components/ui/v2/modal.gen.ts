// 冻结数据, 不再生成: 由 B1 生成器 (不在仓库里) 从 @heroui/theme 2.4.19 的 tv() 定义 (modal)
// 冻结而来。主题包已经删了, 这里是这张表唯一的来源。收尾时按适配层的调用点裁过: 调用点的属性类型取不到的
// 变体取值、没有适配层读的槽位、条件不可能成立的 compoundVariants / compoundSlots 与没有导入方的口味都已
// 删掉, 调用点拿得到的类名逐字未变。变体属性类型只收调用点现在传得出的取值 (调用点没传过的键不在类型里):
// 适配层要用新的取值时这里先编译不过, 从 git 历史里这个文件裁剪之前的版本 (类名已按下面三样改写过) 抄回
// 要用的取值、槽位与条件。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2ModalSlot =
  'base' | 'wrapper' | 'backdrop' | 'header' | 'body' | 'footer' | 'closeButton'

export type V2ModalProps = {
  size?: 'xs' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | '5xl'
  placement?: 'center' | 'top'
  scrollBehavior?: 'normal' | 'inside' | 'outside'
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
      md: { base: 'max-w-md' },
      lg: { base: 'max-w-lg' },
      xl: { base: 'max-w-xl' },
      '2xl': { base: 'max-w-2xl' },
      '3xl': { base: 'max-w-3xl' },
      '5xl': { base: 'max-w-5xl' }
    },
    radius: { lg: { base: 'rounded-(--heroui-radius-large)' } },
    placement: {
      auto: { wrapper: 'items-end sm:items-center' },
      center: { wrapper: 'items-center sm:items-center' },
      top: { wrapper: 'items-start sm:items-start' }
    },
    shadow: { sm: { base: 'shadow-(--heroui-box-shadow-small)' } },
    backdrop: { opaque: { backdrop: 'bg-overlay/50 backdrop-opacity-50' } },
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
