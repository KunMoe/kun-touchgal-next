// 冻结数据, 不再生成: 由 B1 生成器 (不在仓库里) 从 @heroui/theme 2.4.19 的 tv() 定义 (snippet)
// 冻结而来。主题包已经删了, 这里是这张表唯一的来源。收尾时按适配层的调用点裁过: 调用点的属性类型取不到的
// 变体取值、没有适配层读的槽位、条件不可能成立的 compoundVariants / compoundSlots 与没有导入方的口味都已
// 删掉, 调用点拿得到的类名逐字未变。变体属性类型只收调用点现在传得出的取值 (调用点没传过的键不在类型里):
// 适配层要用新的取值时这里先编译不过, 从 git 历史里这个文件裁剪之前的版本 (类名已按下面三样改写过) 抄回
// 要用的取值、槽位与条件。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2SnippetSlot =
  'base' | 'pre' | 'symbol' | 'copyButton' | 'copyIcon' | 'checkIcon'

export type V2SnippetProps = {
  variant?: 'flat'
  color?: 'primary' | 'danger'
  size?: 'lg'
  disableAnimation: false
}

// rac 口味: react-aria-components 元素 (data-hovered / data-focused)
export const v2SnippetRac: V2SlotDef<V2SnippetSlot, V2SnippetProps> = {
  slots: {
    base: 'inline-flex items-center justify-between h-fit rounded-(--heroui-radius-large) gap-2',
    pre: 'bg-transparent text-inherit font-mono font-normal inline-block whitespace-nowrap',
    symbol: 'select-none',
    copyButton: [
      'group',
      'relative',
      'z-10',
      'text-lg',
      'text-inherit',
      'data-[hovered=true]:bg-transparent'
    ],
    copyIcon: [
      'absolute text-inherit opacity-100 scale-100 group-data-[copied=true]:opacity-0 group-data-[copied=true]:scale-50'
    ],
    checkIcon: [
      'absolute text-inherit opacity-0 scale-50 group-data-[copied=true]:opacity-100 group-data-[copied=true]:scale-100'
    ]
  },
  variants: {
    size: {
      md: { base: 'px-3 py-1.5 text-sm rounded-(--heroui-radius-medium)' },
      lg: { base: 'px-4 py-2 text-base rounded-(--heroui-radius-large)' }
    },
    disableAnimation: {
      false: {
        copyIcon: 'transition-transform-opacity',
        checkIcon: 'transition-transform-opacity'
      }
    }
  },
  compoundVariants: [
    {
      variant: 'flat',
      color: 'default',
      class: { base: 'bg-default/40 text-default-700' }
    },
    {
      variant: 'flat',
      color: 'primary',
      class: { base: 'bg-primary/20 text-primary-600' }
    },
    {
      variant: 'flat',
      color: 'danger',
      class: { base: 'bg-danger/20 text-danger-600 dark:text-danger-500' }
    }
  ],
  defaultVariants: { color: 'default', variant: 'flat', size: 'md' }
}
