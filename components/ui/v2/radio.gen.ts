// 冻结数据, 不再生成: 由 B1 生成器 (不在仓库里) 从 @heroui/theme 2.4.19 的 tv() 定义 (radio、radioGroup)
// 冻结而来。主题包已经删了, 这里是这张表唯一的来源。收尾时按适配层的调用点裁过: 调用点的属性类型取不到的
// 变体取值、没有适配层读的槽位、条件不可能成立的 compoundVariants / compoundSlots 与没有导入方的口味都已
// 删掉, 调用点拿得到的类名逐字未变。变体属性类型只收调用点现在传得出的取值 (调用点没传过的键不在类型里):
// 适配层要用新的取值时这里先编译不过, 从 git 历史里这个文件裁剪之前的版本 (类名已按下面三样改写过) 抄回
// 要用的取值、槽位与条件。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2RadioSlot =
  'base' | 'wrapper' | 'hiddenInput' | 'labelWrapper' | 'control' | 'label'

export type V2RadioProps = {
  isDisabled: boolean
  isInvalid: boolean
  disableAnimation: false
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Radio: V2SlotDef<V2RadioSlot, V2RadioProps> = {
  slots: {
    base: 'group relative max-w-fit inline-flex items-center justify-start cursor-pointer tap-highlight-transparent p-2 -m-2 select-none',
    wrapper: [
      'relative',
      'inline-flex',
      'items-center',
      'justify-center',
      'shrink-0',
      'overflow-hidden',
      'border-solid',
      'border-2',
      'box-border',
      'border-default',
      'rounded-full',
      'group-data-[hover-unselected=true]:bg-default-100',
      'outline-hidden',
      'group-data-[focus-visible=true]:z-10',
      'group-data-[focus-visible=true]:ring-2',
      'group-data-[focus-visible=true]:ring-focus',
      'group-data-[focus-visible=true]:ring-offset-2',
      'group-data-[focus-visible=true]:ring-offset-background'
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
    labelWrapper: 'flex flex-col ml-1',
    control: [
      'z-10',
      'w-2',
      'h-2',
      'opacity-0',
      'scale-0',
      'origin-center',
      'rounded-full',
      'group-data-[selected=true]:opacity-100',
      'group-data-[selected=true]:scale-100'
    ],
    label: 'relative text-foreground select-none'
  },
  variants: {
    color: {
      primary: {
        control: 'bg-primary text-primary-foreground',
        wrapper: 'group-data-[selected=true]:border-primary'
      }
    },
    size: {
      md: {
        wrapper: 'w-5 h-5',
        control: 'w-2 h-2',
        labelWrapper: 'ms-2',
        label: 'text-base'
      }
    },
    isDisabled: { true: { base: 'opacity-50 pointer-events-none' } },
    isInvalid: {
      true: {
        control: 'bg-danger text-danger-foreground',
        wrapper: 'border-danger group-data-[selected=true]:border-danger',
        label: 'text-danger'
      }
    },
    disableAnimation: {
      false: {
        wrapper: [
          'group-data-[pressed=true]:scale-95',
          'transition-transform-colors',
          'motion-reduce:transition-none'
        ],
        control: 'transition-transform-opacity motion-reduce:transition-none',
        label: 'transition-colors motion-reduce:transition-none'
      }
    }
  },
  defaultVariants: {
    color: 'primary',
    size: 'md',
    isDisabled: false,
    isInvalid: false
  }
}

export type V2RadioGroupSlot = 'base' | 'label' | 'wrapper' | 'errorMessage'

export type V2RadioGroupProps = Record<string, never>

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2RadioGroup: V2SlotDef<V2RadioGroupSlot, V2RadioGroupProps> = {
  slots: {
    base: 'relative flex flex-col gap-2',
    label: 'relative text-foreground-500',
    wrapper:
      'flex flex-col flex-wrap gap-2 data-[orientation=horizontal]:flex-row',
    errorMessage: 'text-xs text-danger'
  },
  variants: {}
}
