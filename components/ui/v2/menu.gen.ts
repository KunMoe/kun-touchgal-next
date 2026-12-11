// 冻结数据, 不再生成: 由 B1 生成器 (不在仓库里) 从 @heroui/theme 2.4.19 的 tv() 定义 (menu、menuItem)
// 冻结而来。主题包已经删了, 这里是这张表唯一的来源。收尾时按适配层的调用点裁过: 调用点的属性类型取不到的
// 变体取值、没有适配层读的槽位、条件不可能成立的 compoundVariants / compoundSlots 与没有导入方的口味都已
// 删掉, 调用点拿得到的类名逐字未变。变体属性类型只收调用点现在传得出的取值 (调用点没传过的键不在类型里):
// 适配层要用新的取值时这里先编译不过, 从 git 历史里这个文件裁剪之前的版本 (类名已按下面三样改写过) 抄回
// 要用的取值、槽位与条件。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2MenuSlot = 'base' | 'list' | 'emptyContent'

export type V2MenuProps = Record<string, never>

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Menu: V2SlotDef<V2MenuSlot, V2MenuProps> = {
  slots: {
    base: 'w-full relative flex flex-col gap-1 p-1 overflow-clip',
    list: 'w-full flex flex-col gap-0.5 outline-hidden',
    emptyContent: [
      'h-10',
      'px-2',
      'py-1.5',
      'w-full',
      'h-full',
      'text-foreground-400',
      'text-start'
    ]
  },
  variants: {}
}

export type V2MenuItemSlot = 'base' | 'title' | 'selectedIcon'

export type V2MenuItemProps = {
  variant?: 'flat'
  color?: 'default' | 'secondary' | 'warning' | 'danger'
  isDisabled: boolean
  disableAnimation: false
  hasTitleTextChild: boolean
  hasDescriptionTextChild?: false
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2MenuItem: V2SlotDef<V2MenuItemSlot, V2MenuItemProps> = {
  slots: {
    base: [
      'flex',
      'group',
      'gap-2',
      'items-center',
      'justify-between',
      'relative',
      'px-2',
      'py-1.5',
      'w-full',
      'h-full',
      'box-border',
      'rounded-(--heroui-radius-small)',
      'subpixel-antialiased',
      'outline-hidden',
      'cursor-pointer',
      'tap-highlight-transparent',
      'outline-hidden',
      'data-[focus-visible=true]:z-10',
      'data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-solid',
      'data-[focus-visible=true]:outline-focus',
      'data-[focus-visible=true]:outline-offset-2',
      'data-[focus-visible=true]:dark:ring-offset-background-content1'
    ],
    title: 'flex-1 text-sm font-normal',
    selectedIcon: ['text-inherit', 'w-3', 'h-3', 'shrink-0']
  },
  variants: {
    isDisabled: { true: { base: 'opacity-50 pointer-events-none' } },
    disableAnimation: {
      false: { base: 'data-[hover=true]:transition-colors' }
    },
    hasTitleTextChild: { true: { title: 'truncate' } }
  },
  compoundVariants: [
    {
      variant: 'solid',
      color: 'default',
      class: {
        base: [
          'data-[hover=true]:bg-default',
          'data-[hover=true]:text-default-foreground',
          'data-[selectable=true]:focus:bg-default',
          'data-[selectable=true]:focus:text-default-foreground'
        ]
      }
    },
    {
      variant: 'solid',
      color: 'secondary',
      class: {
        base: [
          'data-[hover=true]:bg-secondary data-[hover=true]:text-secondary-foreground',
          'data-[selectable=true]:focus:bg-secondary data-[selectable=true]:focus:text-secondary-foreground'
        ]
      }
    },
    {
      variant: 'solid',
      color: 'warning',
      class: {
        base: [
          'data-[hover=true]:bg-warning data-[hover=true]:text-warning-foreground',
          'data-[selectable=true]:focus:bg-warning data-[selectable=true]:focus:text-warning-foreground'
        ]
      }
    },
    {
      variant: 'solid',
      color: 'danger',
      class: {
        base: [
          'data-[hover=true]:bg-danger data-[hover=true]:text-danger-foreground',
          'data-[selectable=true]:focus:bg-danger data-[selectable=true]:focus:text-danger-foreground'
        ]
      }
    },
    {
      variant: 'flat',
      color: 'default',
      class: {
        base: [
          'data-[hover=true]:bg-default/40',
          'data-[hover=true]:text-default-foreground',
          'data-[selectable=true]:focus:bg-default/40',
          'data-[selectable=true]:focus:text-default-foreground'
        ]
      }
    },
    {
      variant: 'flat',
      color: 'secondary',
      class: {
        base: [
          'data-[hover=true]:bg-secondary/20 data-[hover=true]:text-secondary',
          'data-[selectable=true]:focus:bg-secondary/20 data-[selectable=true]:focus:text-secondary'
        ]
      }
    },
    {
      variant: 'flat',
      color: 'warning',
      class: {
        base: [
          'data-[hover=true]:bg-warning/20 data-[hover=true]:text-warning',
          'data-[selectable=true]:focus:bg-warning/20 data-[selectable=true]:focus:text-warning'
        ]
      }
    },
    {
      variant: 'flat',
      color: 'danger',
      class: {
        base: [
          'data-[hover=true]:bg-danger/20 data-[hover=true]:text-danger',
          'data-[selectable=true]:focus:bg-danger/20 data-[selectable=true]:focus:text-danger'
        ]
      }
    }
  ],
  defaultVariants: { variant: 'solid', color: 'default' }
}
