// 冻结数据, 不再生成: 由 B1 生成器 (不在仓库里) 从 @heroui/theme 2.4.19 的 tv() 定义 (alert)
// 冻结而来。主题包已经删了, 这里是这张表唯一的来源。收尾时按适配层的调用点裁过: 调用点的属性类型取不到的
// 变体取值、没有适配层读的槽位、条件不可能成立的 compoundVariants / compoundSlots 与没有导入方的口味都已
// 删掉, 调用点拿得到的类名逐字未变。变体属性类型只收调用点现在传得出的取值 (调用点没传过的键不在类型里):
// 适配层要用新的取值时这里先编译不过, 从 git 历史里这个文件裁剪之前的版本 (类名已按下面三样改写过) 抄回
// 要用的取值、槽位与条件。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2AlertSlot =
  'base' | 'mainWrapper' | 'title' | 'description' | 'iconWrapper' | 'alertIcon'

export type V2AlertProps = {
  color: 'secondary' | 'warning'
  variant: 'faded'
  hasContent: boolean
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Alert: V2SlotDef<V2AlertSlot, V2AlertProps> = {
  slots: {
    base: 'flex flex-grow flex-row w-full items-start py-3 px-4 gap-x-1',
    mainWrapper:
      'h-full flex-grow min-h-10 ms-2 flex flex-col box-border items-start text-inherit justify-center',
    title: 'text-sm w-full font-medium block text-inherit leading-5',
    description: 'pl-[1px] text-sm font-normal text-inherit',
    iconWrapper:
      'flex-none relative w-9 h-9 rounded-full grid place-items-center',
    alertIcon:
      'fill-current w-6 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2'
  },
  variants: {
    variant: { faded: { base: 'border' } },
    radius: { md: { base: 'rounded-(--heroui-radius-medium)' } },
    hasContent: {
      false: { base: 'items-start', mainWrapper: 'justify-center items-center' }
    }
  },
  compoundVariants: [
    {
      variant: ['flat', 'faded'],
      color: 'secondary',
      class: {
        base: [
          'bg-secondary/20 text-secondary-600',
          'bg-secondary-50 dark:bg-secondary-50/50'
        ],
        iconWrapper:
          'bg-secondary-50 dark:bg-secondary-100 border-secondary-100'
      }
    },
    {
      variant: ['flat', 'faded'],
      color: 'warning',
      class: {
        base: [
          'bg-warning/20 text-warning-700 dark:text-warning',
          'bg-warning-50 dark:bg-warning-50/50'
        ],
        iconWrapper: 'bg-warning-50 dark:bg-warning-100 border-warning-100'
      }
    },
    {
      variant: 'faded',
      color: 'secondary',
      class: { base: 'border-secondary-200' }
    },
    {
      variant: 'faded',
      color: 'warning',
      class: { base: 'border-warning-300 dark:border-warning-100' }
    },
    {
      variant: ['flat', 'bordered', 'faded'],
      class: { iconWrapper: 'shadow-(--heroui-box-shadow-small)' }
    },
    {
      variant: ['flat', 'faded'],
      class: { iconWrapper: 'shadow-(--heroui-box-shadow-small) border-1' }
    }
  ],
  defaultVariants: { color: 'default', variant: 'flat', radius: 'md' }
}
