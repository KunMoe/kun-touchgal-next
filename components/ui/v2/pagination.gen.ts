// 冻结数据, 不再生成: 由 B1 生成器 (不在仓库里) 从 @heroui/theme 2.4.19 的 tv() 定义 (pagination)
// 冻结而来。主题包已经删了, 这里是这张表唯一的来源。收尾时按适配层的调用点裁过: 调用点的属性类型取不到的
// 变体取值、没有适配层读的槽位、条件不可能成立的 compoundVariants / compoundSlots 与没有导入方的口味都已
// 删掉, 调用点拿得到的类名逐字未变。变体属性类型只收调用点现在传得出的取值 (调用点没传过的键不在类型里):
// 适配层要用新的取值时这里先编译不过, 从 git 历史里这个文件裁剪之前的版本 (类名已按下面三样改写过) 抄回
// 要用的取值、槽位与条件。
// 另删了 cursor 槽里 v2 自己写错的 !data-[moving=true]:duration-{300}: 叹号在变体前, Tailwind 4 不认这个类、
// 不生成任何规则, 移动时的过渡时长一直是 transition-transform 自带的 0.15s, 删掉不改变样式。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2PaginationSlot =
  | 'base'
  | 'wrapper'
  | 'item'
  | 'prev'
  | 'next'
  | 'cursor'
  | 'forwardIcon'
  | 'ellipsis'
  | 'chevronNext'

export type V2PaginationProps = {
  size?: 'sm'
  isCompact?: boolean
  isDisabled: boolean
  disableCursorAnimation: false
  disableAnimation: false
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Pagination: V2SlotDef<V2PaginationSlot, V2PaginationProps> = {
  slots: {
    base: ['p-2.5', '-m-2.5', 'overflow-x-scroll', 'scrollbar-hide'],
    wrapper: [
      'flex',
      'flex-nowrap',
      'h-fit',
      'max-w-fit',
      'relative',
      'gap-1',
      'items-center',
      'overflow-visible'
    ],
    item: ['tap-highlight-transparent', 'select-none', 'touch-none'],
    prev: '',
    next: '',
    cursor: [
      'absolute',
      'flex',
      'overflow-visible',
      'items-center',
      'justify-center',
      'origin-center',
      'left-0',
      'select-none',
      'touch-none',
      'pointer-events-none',
      'z-20'
    ],
    forwardIcon: [
      'hidden',
      'group-hover:block',
      'group-data-[focus-visible=true]:block',
      'data-[before=true]:rotate-180'
    ],
    ellipsis: 'group-hover:hidden group-data-[focus-visible=true]:hidden',
    chevronNext: 'rotate-180'
  },
  variants: {
    color: { primary: { cursor: 'bg-primary text-primary-foreground' } },
    isCompact: {
      true: {
        wrapper: 'gap-0 shadow-xs',
        item: [
          'shadow-none',
          'first-of-type:rounded-e-none',
          'last-of-type:rounded-s-none',
          '[&:not(:first-of-type):not(:last-of-type)]:rounded-none'
        ],
        prev: '!rounded-e-none',
        next: '!rounded-s-none'
      }
    },
    isDisabled: { true: { base: 'opacity-50 pointer-events-none' } },
    disableAnimation: {
      false: {
        item: [
          'data-[pressed=true]:scale-[0.97]',
          'transition-transform-background'
        ],
        cursor: [
          'data-[moving=true]:transition-transform',
          'opacity-0',
          'data-[moving]:opacity-100'
        ]
      }
    }
  },
  compoundSlots: [
    {
      slots: ['item', 'prev', 'next'],
      class: [
        'flex',
        'flex-wrap',
        'truncate',
        'box-border',
        'outline-hidden',
        'items-center',
        'justify-center',
        'text-default-foreground',
        'outline-hidden',
        'data-[focus-visible=true]:z-10',
        'data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-solid',
        'data-[focus-visible=true]:outline-focus',
        'data-[focus-visible=true]:outline-offset-2',
        'data-[disabled=true]:text-default-300',
        'data-[disabled=true]:pointer-events-none'
      ]
    },
    {
      slots: ['item', 'prev', 'next'],
      variant: ['flat', 'bordered', 'faded'],
      class: ['shadow-xs']
    },
    {
      slots: ['item', 'prev', 'next'],
      variant: 'flat',
      class: [
        'bg-default-100',
        '[&[data-hover=true]:not([data-active=true])]:bg-default-200',
        'active:bg-default-300'
      ]
    },
    {
      slots: ['item', 'cursor', 'prev', 'next'],
      size: 'sm',
      class: 'min-w-8 w-8 h-8 text-xs'
    },
    {
      slots: ['item', 'cursor', 'prev', 'next'],
      size: 'md',
      class: 'min-w-9 w-9 h-9 text-sm'
    },
    {
      slots: ['wrapper', 'item', 'cursor', 'prev', 'next'],
      radius: 'md',
      class: 'rounded-(--heroui-radius-medium)'
    }
  ],
  defaultVariants: {
    variant: 'flat',
    color: 'primary',
    size: 'md',
    radius: 'md',
    isCompact: false,
    isDisabled: false
  }
}
