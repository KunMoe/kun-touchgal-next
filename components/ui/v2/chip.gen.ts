// 冻结数据, 不再生成: 由 B1 生成器 (不在仓库里) 从 @heroui/theme 2.4.19 的 tv() 定义 (chip)
// 冻结而来。主题包已经删了, 这里是这张表唯一的来源。收尾时按适配层的调用点裁过: 调用点的属性类型取不到的
// 变体取值、没有适配层读的槽位、条件不可能成立的 compoundVariants / compoundSlots 与没有导入方的口味都已
// 删掉, 调用点拿得到的类名逐字未变。变体属性类型只收调用点现在传得出的取值 (调用点没传过的键不在类型里):
// 适配层要用新的取值时这里先编译不过, 从 git 历史里这个文件裁剪之前的版本 (类名已按下面三样改写过) 抄回
// 要用的取值、槽位与条件。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2ChipSlot = 'base' | 'content' | 'closeButton'

export type V2ChipProps = {
  variant?: 'solid' | 'light' | 'flat' | 'shadow'
  color?: 'default' | 'primary' | 'secondary' | 'success' | 'warning' | 'danger'
  size?: 'sm' | 'md' | 'lg'
  isOneChar?: boolean
  isCloseable?: boolean
  hasStartContent?: boolean
  hasEndContent?: boolean
  isDisabled?: boolean
  isCloseButtonFocusVisible?: boolean
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Chip: V2SlotDef<V2ChipSlot, V2ChipProps> = {
  slots: {
    base: [
      'relative',
      'max-w-fit',
      'min-w-min',
      'inline-flex',
      'items-center',
      'justify-between',
      'box-border',
      'whitespace-nowrap'
    ],
    content: 'flex-1 text-inherit font-normal',
    closeButton: [
      'z-10',
      'appearance-none',
      'outline-hidden',
      'select-none',
      'transition-opacity',
      'opacity-70',
      'hover:opacity-100',
      'cursor-pointer',
      'active:opacity-50',
      'tap-highlight-transparent'
    ]
  },
  variants: {
    variant: { light: { base: 'bg-transparent' } },
    size: {
      sm: {
        base: 'px-1 h-6 text-xs',
        content: 'px-1',
        closeButton: 'text-base'
      },
      md: { base: 'px-1 h-7 text-sm', content: 'px-2', closeButton: 'text-lg' },
      lg: {
        base: 'px-2 h-8 text-base',
        content: 'px-2',
        closeButton: 'text-xl'
      }
    },
    radius: { full: { base: 'rounded-full' } },
    isDisabled: { true: { base: 'opacity-50 pointer-events-none' } },
    isCloseButtonFocusVisible: {
      true: {
        closeButton: [
          'outline-hidden',
          'ring-2',
          'ring-focus',
          'ring-offset-2',
          'ring-offset-background',
          'ring-1',
          'rounded-full'
        ]
      }
    }
  },
  compoundVariants: [
    {
      variant: 'solid',
      color: 'default',
      class: { base: 'bg-default text-default-foreground' }
    },
    {
      variant: 'solid',
      color: 'primary',
      class: { base: 'bg-primary text-primary-foreground' }
    },
    {
      variant: 'solid',
      color: 'secondary',
      class: { base: 'bg-secondary text-secondary-foreground' }
    },
    {
      variant: 'solid',
      color: 'success',
      class: { base: 'bg-success text-success-foreground' }
    },
    {
      variant: 'solid',
      color: 'warning',
      class: { base: 'bg-warning text-warning-foreground' }
    },
    {
      variant: 'solid',
      color: 'danger',
      class: { base: 'bg-danger text-danger-foreground' }
    },
    {
      variant: 'shadow',
      color: 'default',
      class: {
        base: 'shadow-lg shadow-default/50 bg-default text-default-foreground'
      }
    },
    {
      variant: 'shadow',
      color: 'primary',
      class: {
        base: 'shadow-lg shadow-primary/40 bg-primary text-primary-foreground'
      }
    },
    {
      variant: 'shadow',
      color: 'secondary',
      class: {
        base: 'shadow-lg shadow-secondary/40 bg-secondary text-secondary-foreground'
      }
    },
    {
      variant: 'shadow',
      color: 'success',
      class: {
        base: 'shadow-lg shadow-success/40 bg-success text-success-foreground'
      }
    },
    {
      variant: 'shadow',
      color: 'warning',
      class: {
        base: 'shadow-lg shadow-warning/40 bg-warning text-warning-foreground'
      }
    },
    {
      variant: 'shadow',
      color: 'danger',
      class: {
        base: 'shadow-lg shadow-danger/40 bg-danger text-danger-foreground'
      }
    },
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
      color: 'secondary',
      class: { base: 'bg-secondary/20 text-secondary-600' }
    },
    {
      variant: 'flat',
      color: 'success',
      class: { base: 'bg-success/20 text-success-700 dark:text-success' }
    },
    {
      variant: 'flat',
      color: 'warning',
      class: { base: 'bg-warning/20 text-warning-700 dark:text-warning' }
    },
    {
      variant: 'flat',
      color: 'danger',
      class: { base: 'bg-danger/20 text-danger-600 dark:text-danger-500' }
    },
    {
      variant: 'light',
      color: 'default',
      class: { base: 'bg-transparent text-default-foreground' }
    },
    {
      variant: 'light',
      color: 'primary',
      class: { base: 'bg-transparent text-primary' }
    },
    {
      variant: 'light',
      color: 'secondary',
      class: { base: 'bg-transparent text-secondary' }
    },
    {
      variant: 'light',
      color: 'success',
      class: { base: 'bg-transparent text-success' }
    },
    {
      variant: 'light',
      color: 'warning',
      class: { base: 'bg-transparent text-warning' }
    },
    {
      variant: 'light',
      color: 'danger',
      class: { base: 'bg-transparent text-danger' }
    },
    {
      isOneChar: true,
      hasStartContent: false,
      hasEndContent: false,
      size: 'sm',
      class: { base: 'w-5 h-5 min-w-5 min-h-5' }
    },
    {
      isOneChar: true,
      hasStartContent: false,
      hasEndContent: false,
      size: 'md',
      class: { base: 'w-6 h-6 min-w-6 min-h-6' }
    },
    {
      isOneChar: true,
      hasStartContent: false,
      hasEndContent: false,
      size: 'lg',
      class: { base: 'w-7 h-7 min-w-7 min-h-7' }
    },
    {
      isOneChar: true,
      isCloseable: false,
      hasStartContent: false,
      hasEndContent: false,
      class: { base: 'px-0 justify-center', content: 'px-0 flex-none' }
    },
    {
      isOneChar: true,
      isCloseable: true,
      hasStartContent: false,
      hasEndContent: false,
      class: { base: 'w-auto' }
    },
    { hasStartContent: true, size: 'sm', class: { content: 'pl-0.5' } },
    { hasStartContent: true, size: ['md', 'lg'], class: { content: 'pl-1' } },
    { hasEndContent: true, size: 'sm', class: { content: 'pr-0.5' } },
    { hasEndContent: true, size: ['md', 'lg'], class: { content: 'pr-1' } }
  ],
  defaultVariants: {
    variant: 'solid',
    color: 'default',
    size: 'md',
    radius: 'full',
    isDisabled: false
  }
}
