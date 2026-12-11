// 冻结数据, 不再生成: 由 B1 生成器 (不在仓库里) 从 @heroui/theme 2.4.19 的 tv() 定义 (card)
// 冻结而来。主题包已经删了, 这里是这张表唯一的来源。收尾时按适配层的调用点裁过: 调用点的属性类型取不到的
// 变体取值、没有适配层读的槽位、条件不可能成立的 compoundVariants / compoundSlots 与没有导入方的口味都已
// 删掉, 调用点拿得到的类名逐字未变。变体属性类型只收调用点现在传得出的取值 (调用点没传过的键不在类型里):
// 适配层要用新的取值时这里先编译不过, 从 git 历史里这个文件裁剪之前的版本 (类名已按下面三样改写过) 抄回
// 要用的取值、槽位与条件。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2CardSlot = 'base' | 'header' | 'body' | 'footer'

export type V2CardProps = { shadow?: 'none'; isPressable?: true }

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Card: V2SlotDef<V2CardSlot, V2CardProps> = {
  slots: {
    base: [
      'flex',
      'flex-col',
      'relative',
      'overflow-hidden',
      'h-auto',
      'outline-hidden',
      'text-foreground',
      'box-border',
      'bg-content1',
      'outline-hidden',
      'data-[focus-visible=true]:z-10',
      'data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-solid',
      'data-[focus-visible=true]:outline-focus',
      'data-[focus-visible=true]:outline-offset-2'
    ],
    header: [
      'flex',
      'p-3',
      'z-10',
      'w-full',
      'justify-start',
      'items-center',
      'shrink-0',
      'overflow-inherit',
      'color-inherit',
      'subpixel-antialiased'
    ],
    body: [
      'relative',
      'flex',
      'flex-1',
      'w-full',
      'p-3',
      'flex-auto',
      'flex-col',
      'place-content-inherit',
      'align-items-inherit',
      'h-auto',
      'break-words',
      'text-left',
      'overflow-y-auto',
      'subpixel-antialiased'
    ],
    footer: [
      'p-3',
      'h-auto',
      'flex',
      'w-full',
      'items-center',
      'overflow-hidden',
      'color-inherit',
      'subpixel-antialiased'
    ]
  },
  variants: {
    shadow: {
      none: { base: 'shadow-none' },
      md: { base: 'shadow-(--heroui-box-shadow-medium)' }
    },
    radius: {
      lg: {
        base: 'rounded-(--heroui-radius-large)',
        header: 'rounded-t-(--heroui-radius-large)',
        footer: 'rounded-b-(--heroui-radius-large)'
      }
    },
    isPressable: { true: { base: 'cursor-pointer' } },
    disableAnimation: {
      false: {
        base: 'transition-transform-background motion-reduce:transition-none'
      }
    }
  },
  compoundVariants: [
    {
      isPressable: true,
      class: 'data-[pressed=true]:scale-[0.97] tap-highlight-transparent'
    }
  ],
  defaultVariants: { radius: 'lg', shadow: 'md', isPressable: false }
}

// pseudo 口味: 没有 JS 状态的原生元素 (hover: / active: / focus-visible:)
export const v2CardPseudo: V2SlotDef<V2CardSlot, V2CardProps> = {
  slots: {
    base: [
      'flex',
      'flex-col',
      'relative',
      'overflow-hidden',
      'h-auto',
      'outline-hidden',
      'text-foreground',
      'box-border',
      'bg-content1',
      'outline-hidden',
      'focus-visible:z-10',
      'focus-visible:outline-2 focus-visible:outline-solid',
      'focus-visible:outline-focus',
      'focus-visible:outline-offset-2'
    ],
    header: [
      'flex',
      'p-3',
      'z-10',
      'w-full',
      'justify-start',
      'items-center',
      'shrink-0',
      'overflow-inherit',
      'color-inherit',
      'subpixel-antialiased'
    ],
    body: [
      'relative',
      'flex',
      'flex-1',
      'w-full',
      'p-3',
      'flex-auto',
      'flex-col',
      'place-content-inherit',
      'align-items-inherit',
      'h-auto',
      'break-words',
      'text-left',
      'overflow-y-auto',
      'subpixel-antialiased'
    ],
    footer: [
      'p-3',
      'h-auto',
      'flex',
      'w-full',
      'items-center',
      'overflow-hidden',
      'color-inherit',
      'subpixel-antialiased'
    ]
  },
  variants: {
    shadow: {
      none: { base: 'shadow-none' },
      md: { base: 'shadow-(--heroui-box-shadow-medium)' }
    },
    radius: {
      lg: {
        base: 'rounded-(--heroui-radius-large)',
        header: 'rounded-t-(--heroui-radius-large)',
        footer: 'rounded-b-(--heroui-radius-large)'
      }
    },
    isPressable: { true: { base: 'cursor-pointer' } },
    disableAnimation: {
      false: {
        base: 'transition-transform-background motion-reduce:transition-none'
      }
    }
  },
  compoundVariants: [
    {
      isPressable: true,
      class: 'active:scale-[0.97] tap-highlight-transparent'
    }
  ],
  defaultVariants: { radius: 'lg', shadow: 'md', isPressable: false }
}
