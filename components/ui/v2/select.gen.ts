// 冻结数据, 不再生成: 由 B1 生成器 (不在仓库里) 从 @heroui/theme 2.4.19 的 tv() 定义 (select)
// 冻结而来。主题包已经删了, 这里是这张表唯一的来源。收尾时按适配层的调用点裁过: 调用点的属性类型取不到的
// 变体取值、没有适配层读的槽位、条件不可能成立的 compoundVariants / compoundSlots 与没有导入方的口味都已
// 删掉, 调用点拿得到的类名逐字未变。变体属性类型只收调用点现在传得出的取值 (调用点没传过的键不在类型里):
// 适配层要用新的取值时这里先编译不过, 从 git 历史里这个文件裁剪之前的版本 (类名已按下面三样改写过) 抄回
// 要用的取值、槽位与条件。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2SelectSlot =
  | 'base'
  | 'label'
  | 'mainWrapper'
  | 'trigger'
  | 'innerWrapper'
  | 'selectorIcon'
  | 'value'
  | 'listboxWrapper'
  | 'popoverContent'
  | 'helperWrapper'
  | 'errorMessage'

export type V2SelectProps = {
  size?: 'sm'
  radius?: 'lg'
  labelPlacement: 'outside'
  isDisabled: boolean
  isInvalid: boolean
  isRequired?: boolean
  disableAnimation: false
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Select: V2SlotDef<V2SelectSlot, V2SelectProps> = {
  slots: {
    base: ['group inline-flex flex-col relative'],
    label: [
      'block',
      'absolute',
      'z-10',
      'origin-top-left',
      'flex-shrink-0',
      'rtl:origin-top-right',
      'subpixel-antialiased',
      'text-sm',
      'text-foreground-500',
      'pointer-events-none',
      'group-data-[has-label-outside=true]:pointer-events-auto'
    ],
    mainWrapper: 'w-full flex flex-col',
    trigger:
      'relative px-3 gap-3 w-full inline-flex flex-row items-center shadow-xs outline-hidden tap-highlight-transparent',
    innerWrapper:
      'inline-flex h-fit w-[calc(100%_-theme(spacing.6))] min-h-4 items-center gap-1.5 box-border',
    selectorIcon: 'absolute end-3 w-4 h-4',
    value: ['text-foreground-500', 'font-normal', 'w-full', 'text-start'],
    listboxWrapper: 'scroll-py-6 w-full',
    popoverContent: 'w-full p-1 overflow-hidden',
    helperWrapper:
      'p-1 flex relative flex-col gap-1.5 group-data-[has-helper=true]:flex',
    errorMessage: 'text-xs text-danger'
  },
  variants: {
    variant: {
      flat: {
        trigger: [
          'bg-default-100',
          'data-[hover=true]:bg-default-200',
          'group-data-[focus=true]:bg-default-200'
        ]
      }
    },
    size: {
      sm: {
        label: 'text-xs',
        trigger: 'h-8 min-h-8 px-2 rounded-(--heroui-radius-small)',
        value: 'text-sm'
      },
      md: {
        trigger: 'h-10 min-h-10 rounded-(--heroui-radius-medium)',
        value: 'text-sm'
      }
    },
    radius: { lg: { trigger: 'rounded-(--heroui-radius-large)' } },
    labelPlacement: { outside: { base: 'flex flex-col' } },
    fullWidth: { true: { base: 'w-full' } },
    isDisabled: {
      true: {
        base: 'opacity-50 pointer-events-none',
        trigger: 'pointer-events-none'
      }
    },
    isInvalid: {
      true: {
        label: '!text-danger',
        value: '!text-danger',
        selectorIcon: 'text-danger'
      }
    },
    isRequired: {
      true: { label: "after:content-['*'] after:text-danger after:ms-0.5" }
    },
    isMultiline: { false: { value: 'truncate' } },
    disableAnimation: {
      false: {
        base: 'transition-background motion-reduce:transition-none !duration-150',
        label: [
          'will-change-auto',
          'origin-top-left',
          'rtl:origin-top-right',
          '!duration-200',
          '!ease-out',
          'transition-[transform,color,left,opacity,translate,scale]',
          'motion-reduce:transition-none'
        ],
        selectorIcon:
          'transition-transform duration-150 ease motion-reduce:transition-none'
      }
    },
    disableSelectorIconRotation: {
      false: { selectorIcon: 'data-[open=true]:rotate-180' }
    }
  },
  compoundVariants: [
    {
      variant: 'flat',
      color: 'default',
      class: {
        value: 'group-data-[has-value=true]:text-default-foreground',
        trigger: ['bg-default-100', 'data-[hover=true]:bg-default-200']
      }
    },
    {
      labelPlacement: 'outside',
      color: 'default',
      class: { label: 'group-data-[filled=true]:text-foreground' }
    },
    {
      variant: ['flat', 'faded'],
      class: {
        trigger: [
          'outline-hidden',
          'data-[focus-visible=true]:z-10',
          'data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-solid',
          'data-[focus-visible=true]:outline-focus',
          'data-[focus-visible=true]:outline-offset-2'
        ]
      }
    },
    {
      isInvalid: true,
      variant: 'flat',
      class: {
        trigger: [
          'bg-danger-50',
          'data-[hover=true]:bg-danger-100',
          'group-data-[focus=true]:bg-danger-50'
        ]
      }
    },
    {
      labelPlacement: 'outside',
      isMultiline: false,
      class: {
        base: 'group relative justify-end',
        label: [
          'pb-0',
          'z-20',
          'top-1/2',
          '-translate-y-1/2',
          'group-data-[filled=true]:start-0'
        ]
      }
    },
    {
      labelPlacement: 'outside',
      size: 'sm',
      isMultiline: false,
      class: {
        label: [
          'start-2',
          'text-xs',
          'group-data-[filled=true]:-translate-y-[calc(100%_+var(--heroui-font-size-tiny)/2_+_16px)]',
          'group-data-[has-helper=true]:-translate-y-[calc(100%_+_var(--heroui-font-size-small)/2_+_26px)]'
        ],
        base: 'data-[has-label=true]:mt-[calc(var(--heroui-font-size-small)_+_8px)]'
      }
    },
    {
      labelPlacement: 'outside',
      isMultiline: false,
      size: 'md',
      class: {
        label: [
          'start-3',
          'text-sm',
          'group-data-[filled=true]:-translate-y-[calc(100%_+_var(--heroui-font-size-small)/2_+_20px)]',
          'group-data-[has-helper=true]:-translate-y-[calc(100%_+_var(--heroui-font-size-small)/2_+_30px)]'
        ],
        base: 'data-[has-label=true]:mt-[calc(var(--heroui-font-size-small)_+_10px)]'
      }
    },
    {
      labelPlacement: ['inside', 'outside'],
      class: {
        label: ['pe-2', 'max-w-full', 'text-ellipsis', 'overflow-hidden']
      }
    }
  ],
  defaultVariants: {
    variant: 'flat',
    color: 'default',
    size: 'md',
    fullWidth: true,
    isDisabled: false,
    isMultiline: false,
    disableSelectorIconRotation: false
  }
}
