// 冻结数据, 不再生成: 由 B1 生成器 (不在仓库里) 从 @heroui/theme 2.4.19 的 tv() 定义 (toggle)
// 冻结而来。主题包已经删了, 这里是这张表唯一的来源。收尾时按适配层的调用点裁过: 调用点的属性类型取不到的
// 变体取值、没有适配层读的槽位、条件不可能成立的 compoundVariants / compoundSlots 与没有导入方的口味都已
// 删掉, 调用点拿得到的类名逐字未变。变体属性类型只收调用点现在传得出的取值 (调用点没传过的键不在类型里):
// 适配层要用新的取值时这里先编译不过, 从 git 历史里这个文件裁剪之前的版本 (类名已按下面三样改写过) 抄回
// 要用的取值、槽位与条件。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2ToggleSlot =
  | 'base'
  | 'wrapper'
  | 'thumb'
  | 'hiddenInput'
  | 'startContent'
  | 'thumbIcon'
  | 'label'

export type V2ToggleProps = {
  color?: 'primary' | 'warning' | 'danger'
  size?: 'sm' | 'md' | 'lg'
  isDisabled: boolean
  disableAnimation: false
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Toggle: V2SlotDef<V2ToggleSlot, V2ToggleProps> = {
  slots: {
    base: 'group relative max-w-fit inline-flex items-center justify-start cursor-pointer touch-none tap-highlight-transparent select-none',
    wrapper: [
      'px-1',
      'relative',
      'inline-flex',
      'items-center',
      'justify-start',
      'shrink-0',
      'overflow-hidden',
      'bg-default-200',
      'rounded-full',
      'outline-hidden',
      'group-data-[focus-visible=true]:z-10',
      'group-data-[focus-visible=true]:ring-2',
      'group-data-[focus-visible=true]:ring-focus',
      'group-data-[focus-visible=true]:ring-offset-2',
      'group-data-[focus-visible=true]:ring-offset-background'
    ],
    thumb: [
      'z-10',
      'flex',
      'items-center',
      'justify-center',
      'bg-white',
      'shadow-(--heroui-box-shadow-small)',
      'rounded-full',
      'origin-right',
      'pointer-events-none'
    ],
    hiddenInput: [
      'font-inherit',
      'text-[100%]',
      'leading-[1.15]',
      'm-0',
      'p-0',
      'overflow-visible',
      'box-border',
      'absolute',
      'top-0',
      'w-full',
      'h-full',
      'opacity-[0.0001]',
      'z-[1]',
      'cursor-pointer',
      'disabled:cursor-default'
    ],
    startContent: 'z-0 absolute start-1.5 text-current',
    thumbIcon: 'text-black',
    label: 'relative text-foreground select-none ms-2'
  },
  variants: {
    color: {
      primary: {
        wrapper: [
          'group-data-[selected=true]:bg-primary',
          'group-data-[selected=true]:text-primary-foreground'
        ]
      },
      warning: {
        wrapper: [
          'group-data-[selected=true]:bg-warning',
          'group-data-[selected=true]:text-warning-foreground'
        ]
      },
      danger: {
        wrapper: [
          'group-data-[selected=true]:bg-danger',
          'data-[selected=true]:text-danger-foreground'
        ]
      }
    },
    size: {
      sm: {
        wrapper: 'w-10 h-6',
        thumb: ['w-4 h-4 text-xs', 'group-data-[selected=true]:ms-4'],
        startContent: 'text-xs',
        label: 'text-sm'
      },
      md: {
        wrapper: 'w-12 h-7',
        thumb: ['w-5 h-5 text-sm', 'group-data-[selected=true]:ms-5'],
        startContent: 'text-sm',
        label: 'text-base'
      },
      lg: {
        wrapper: 'w-14 h-8',
        thumb: ['w-6 h-6 text-base', 'group-data-[selected=true]:ms-6'],
        startContent: 'text-base',
        label: 'text-lg'
      }
    },
    isDisabled: { true: { base: 'opacity-50 pointer-events-none' } },
    disableAnimation: {
      false: {
        wrapper: 'transition-background',
        thumb: 'transition-all',
        startContent: [
          'opacity-0',
          'scale-50',
          'transition-transform-opacity',
          'group-data-[selected=true]:scale-100',
          'group-data-[selected=true]:opacity-100'
        ]
      }
    }
  },
  compoundVariants: [
    {
      disableAnimation: false,
      size: 'sm',
      class: {
        thumb: [
          'group-data-[pressed=true]:w-5',
          'group-data-[selected]:group-data-[pressed]:ml-3'
        ]
      }
    },
    {
      disableAnimation: false,
      size: 'md',
      class: {
        thumb: [
          'group-data-[pressed=true]:w-6',
          'group-data-[selected]:group-data-[pressed]:ml-4'
        ]
      }
    },
    {
      disableAnimation: false,
      size: 'lg',
      class: {
        thumb: [
          'group-data-[pressed=true]:w-7',
          'group-data-[selected]:group-data-[pressed]:ml-5'
        ]
      }
    }
  ],
  defaultVariants: { color: 'primary', size: 'md', isDisabled: false }
}
