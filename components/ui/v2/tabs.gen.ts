// 冻结数据, 不再生成: 由 B1 生成器 (不在仓库里) 从 @heroui/theme 2.4.19 的 tv() 定义 (tabs)
// 冻结而来。主题包已经删了, 这里是这张表唯一的来源。收尾时按适配层的调用点裁过: 调用点的属性类型取不到的
// 变体取值、没有适配层读的槽位、条件不可能成立的 compoundVariants / compoundSlots 与没有导入方的口味都已
// 删掉, 调用点拿得到的类名逐字未变。变体属性类型只收调用点现在传得出的取值 (调用点没传过的键不在类型里):
// 适配层要用新的取值时这里先编译不过, 从 git 历史里这个文件裁剪之前的版本 (类名已按下面三样改写过) 抄回
// 要用的取值、槽位与条件。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2TabsSlot =
  'base' | 'tabList' | 'tab' | 'tabContent' | 'cursor' | 'panel'

export type V2TabsProps = {
  variant?: 'underlined'
  size?: 'lg'
  fullWidth?: boolean
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Tabs: V2SlotDef<V2TabsSlot, V2TabsProps> = {
  slots: {
    base: 'inline-flex',
    tabList: [
      'flex',
      'p-1',
      'h-fit',
      'gap-2',
      'items-center',
      'flex-nowrap',
      'overflow-x-scroll',
      'scrollbar-hide',
      'bg-default-100'
    ],
    tab: [
      'z-0',
      'w-full',
      'px-3',
      'py-1',
      'flex',
      'group',
      'relative',
      'justify-center',
      'items-center',
      'outline-hidden',
      'cursor-pointer',
      'transition-opacity',
      'tap-highlight-transparent',
      'data-[disabled=true]:cursor-not-allowed',
      'data-[disabled=true]:opacity-30',
      'data-[hover-unselected=true]:opacity-50',
      'outline-hidden',
      'data-[focus-visible=true]:z-10',
      'data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-solid',
      'data-[focus-visible=true]:outline-focus',
      'data-[focus-visible=true]:outline-offset-2'
    ],
    tabContent: [
      'relative',
      'z-10',
      'text-inherit',
      'whitespace-nowrap',
      'transition-colors',
      'text-default-500',
      'group-data-[selected=true]:text-foreground'
    ],
    cursor: ['absolute', 'z-0', 'bg-white'],
    panel: [
      'py-3',
      'px-1',
      'outline-hidden',
      'data-[inert=true]:hidden',
      'outline-hidden',
      'data-[focus-visible=true]:z-10',
      'data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-solid',
      'data-[focus-visible=true]:outline-focus',
      'data-[focus-visible=true]:outline-offset-2'
    ]
  },
  variants: {
    variant: {
      solid: { cursor: 'inset-0' },
      underlined: {
        tabList: 'bg-transparent dark:bg-transparent',
        cursor: 'h-[2px] w-[80%] bottom-0 shadow-[0_1px_0px_0_rgba(0,0,0,0.05)]'
      }
    },
    size: {
      md: {
        tabList: 'rounded-(--heroui-radius-medium)',
        tab: 'h-8 text-sm rounded-(--heroui-radius-small)',
        cursor: 'rounded-(--heroui-radius-small)'
      },
      lg: {
        tabList: 'rounded-(--heroui-radius-large)',
        tab: 'h-9 text-base rounded-(--heroui-radius-medium)',
        cursor: 'rounded-(--heroui-radius-medium)'
      }
    },
    fullWidth: { true: { base: 'w-full', tabList: 'w-full' } }
  },
  compoundVariants: [
    {
      variant: ['solid', 'bordered', 'light'],
      color: 'default',
      class: {
        cursor: [
          'bg-background',
          'dark:bg-default',
          'shadow-(--heroui-box-shadow-small)'
        ],
        tabContent: 'group-data-[selected=true]:text-default-foreground'
      }
    },
    {
      variant: 'underlined',
      color: 'default',
      class: {
        cursor: 'bg-foreground',
        tabContent: 'group-data-[selected=true]:text-foreground'
      }
    }
  ],
  compoundSlots: [
    {
      variant: 'underlined',
      slots: ['tab', 'tabList', 'cursor'],
      class: ['rounded-none']
    }
  ],
  defaultVariants: {
    color: 'default',
    variant: 'solid',
    size: 'md',
    fullWidth: false
  }
}
