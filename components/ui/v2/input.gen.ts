// 冻结数据, 不再生成: 由 B1 生成器 (不在仓库里) 从 @heroui/theme 2.4.19 的 tv() 定义 (input)
// 冻结而来。主题包已经删了, 这里是这张表唯一的来源。收尾时按适配层的调用点裁过: 调用点的属性类型取不到的
// 变体取值、没有适配层读的槽位、条件不可能成立的 compoundVariants / compoundSlots 与没有导入方的口味都已
// 删掉, 调用点拿得到的类名逐字未变。变体属性类型只收调用点现在传得出的取值 (调用点没传过的键不在类型里):
// 适配层要用新的取值时这里先编译不过, 从 git 历史里这个文件裁剪之前的版本 (类名已按下面三样改写过) 抄回
// 要用的取值、槽位与条件。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2InputSlot =
  | 'base'
  | 'label'
  | 'mainWrapper'
  | 'inputWrapper'
  | 'innerWrapper'
  | 'input'
  | 'clearButton'
  | 'helperWrapper'
  | 'description'
  | 'errorMessage'

export type V2InputProps = {
  variant?: 'bordered' | 'underlined'
  size?: 'sm'
  labelPlacement: 'outside' | 'outside-top'
  fullWidth?: true
  isClearable: boolean
  isDisabled: boolean
  isInvalid: boolean
  isRequired?: boolean
  isMultiline: boolean
  disableAnimation: false
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Input: V2SlotDef<V2InputSlot, V2InputProps> = {
  slots: {
    base: 'group flex flex-col data-[hidden=true]:hidden',
    label: [
      'absolute',
      'z-10',
      'pointer-events-none',
      'origin-top-left',
      'shrink-0',
      'rtl:origin-top-right',
      'subpixel-antialiased',
      'block',
      'text-sm',
      'text-foreground-500'
    ],
    mainWrapper: 'h-full',
    inputWrapper:
      'relative w-full inline-flex tap-highlight-transparent flex-row items-center shadow-xs px-3 gap-3',
    innerWrapper: 'inline-flex w-full items-center h-full box-border',
    input: [
      'w-full font-normal bg-transparent !outline-hidden placeholder:text-foreground-500 focus-visible:outline-hidden',
      'data-[has-start-content=true]:ps-1.5',
      'data-[has-end-content=true]:pe-1.5',
      'data-[type=color]:rounded-none',
      'file:cursor-pointer file:bg-transparent file:border-0',
      'autofill:bg-transparent bg-clip-text'
    ],
    clearButton: [
      'p-2',
      '-m-2',
      'z-10',
      'absolute',
      'end-3',
      'start-auto',
      'pointer-events-none',
      'appearance-none',
      'outline-hidden',
      'select-none',
      'opacity-0',
      'cursor-pointer',
      'active:!opacity-70',
      'rounded-full',
      'outline-hidden',
      'data-[focus-visible=true]:z-10',
      'data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-solid',
      'data-[focus-visible=true]:outline-focus',
      'data-[focus-visible=true]:outline-offset-2'
    ],
    helperWrapper:
      'hidden group-data-[has-helper=true]:flex p-1 relative flex-col gap-1.5',
    description: 'text-xs text-foreground-400',
    errorMessage: 'text-xs text-danger'
  },
  variants: {
    variant: {
      flat: {
        inputWrapper: [
          'bg-default-100',
          'data-[hover=true]:bg-default-200',
          'group-data-[focus=true]:bg-default-100'
        ]
      },
      bordered: {
        inputWrapper: [
          'border-2',
          'border-default-200',
          'data-[hover=true]:border-default-400',
          'group-data-[focus=true]:border-default-foreground'
        ]
      },
      underlined: {
        inputWrapper: [
          '!px-1',
          '!pb-0',
          '!gap-0',
          'relative',
          'box-border',
          'border-b-medium',
          'shadow-[0_1px_0px_0_rgba(0,0,0,0.05)]',
          'border-default-200',
          '!rounded-none',
          'hover:border-default-300',
          "after:content-['']",
          'after:w-0',
          'after:origin-center',
          'after:bg-default-foreground',
          'after:absolute',
          'after:left-1/2',
          'after:-translate-x-1/2',
          'after:-bottom-[2px]',
          'after:h-[2px]',
          'group-data-[focus=true]:after:w-full'
        ],
        innerWrapper: 'pb-1',
        label: 'group-data-[filled-within=true]:text-foreground'
      }
    },
    size: {
      sm: {
        label: 'text-xs',
        inputWrapper: 'h-8 min-h-8 px-2 rounded-(--heroui-radius-small)',
        input: 'text-sm',
        clearButton: 'text-base'
      },
      md: {
        inputWrapper: 'h-10 min-h-10 rounded-(--heroui-radius-medium)',
        input: 'text-sm',
        clearButton: 'text-lg hover:!opacity-100'
      }
    },
    labelPlacement: {
      outside: { mainWrapper: 'flex flex-col' },
      'outside-top': {
        mainWrapper: 'flex flex-col',
        label: 'relative text-foreground pb-2 pointer-events-auto'
      }
    },
    fullWidth: { true: { base: 'w-full' } },
    isClearable: {
      true: {
        input: 'peer pe-6 input-search-cancel-button-none',
        clearButton: [
          'peer-data-[filled=true]:pointer-events-auto',
          'peer-data-[filled=true]:opacity-70 peer-data-[filled=true]:block',
          'peer-data-[filled=true]:scale-100'
        ]
      }
    },
    isDisabled: {
      true: {
        base: 'opacity-50 pointer-events-none',
        inputWrapper: 'pointer-events-none',
        label: 'pointer-events-none'
      }
    },
    isInvalid: {
      true: {
        label: '!text-danger',
        input: '!placeholder:text-danger !text-danger'
      }
    },
    isRequired: {
      true: { label: "after:content-['*'] after:text-danger after:ms-0.5" }
    },
    isMultiline: {
      true: {
        label: 'relative',
        inputWrapper: '!h-auto',
        innerWrapper: 'items-start group-data-[has-label=true]:items-start',
        input: 'resize-none data-[hide-scroll=true]:scrollbar-hide',
        clearButton: 'absolute top-2 right-2 rtl:right-auto rtl:left-2 z-10'
      }
    },
    disableAnimation: {
      false: {
        inputWrapper:
          'transition-background motion-reduce:transition-none !duration-150',
        label: [
          'will-change-auto',
          '!duration-200',
          '!ease-out',
          'motion-reduce:transition-none',
          'transition-[transform,color,left,opacity,translate,scale]'
        ],
        clearButton: [
          'scale-90',
          'ease-out',
          'duration-150',
          'transition-[opacity,transform]',
          'motion-reduce:transition-none',
          'motion-reduce:scale-100'
        ]
      }
    }
  },
  compoundVariants: [
    {
      variant: 'flat',
      color: 'default',
      class: { input: 'group-data-[has-value=true]:text-default-foreground' }
    },
    {
      variant: 'underlined',
      color: 'default',
      class: { input: 'group-data-[has-value=true]:text-foreground' }
    },
    {
      labelPlacement: 'outside',
      color: 'default',
      class: { label: 'group-data-[filled-within=true]:text-foreground' }
    },
    {
      disableAnimation: false,
      variant: ['faded', 'bordered'],
      class: { inputWrapper: 'transition-colors motion-reduce:transition-none' }
    },
    {
      disableAnimation: false,
      variant: 'underlined',
      class: {
        inputWrapper:
          'after:transition-width motion-reduce:after:transition-none'
      }
    },
    {
      variant: ['flat', 'faded'],
      class: {
        inputWrapper: [
          'outline-hidden',
          'group-data-[focus-visible=true]:z-10',
          'group-data-[focus-visible=true]:ring-2',
          'group-data-[focus-visible=true]:ring-focus',
          'group-data-[focus-visible=true]:ring-offset-2',
          'group-data-[focus-visible=true]:ring-offset-background'
        ]
      }
    },
    {
      isInvalid: true,
      variant: 'flat',
      class: {
        inputWrapper: [
          '!bg-danger-50',
          'data-[hover=true]:!bg-danger-100',
          'group-data-[focus=true]:!bg-danger-50'
        ]
      }
    },
    {
      isInvalid: true,
      variant: 'bordered',
      class: {
        inputWrapper: '!border-danger group-data-[focus=true]:!border-danger'
      }
    },
    {
      isInvalid: true,
      variant: 'underlined',
      class: { inputWrapper: 'after:!bg-danger' }
    },
    {
      labelPlacement: ['inside', 'outside'],
      class: { label: ['group-data-[filled-within=true]:pointer-events-auto'] }
    },
    {
      labelPlacement: 'outside',
      isMultiline: false,
      class: {
        base: 'relative justify-end',
        label: [
          'pb-0',
          'z-20',
          'top-1/2',
          '-translate-y-1/2',
          'group-data-[filled-within=true]:start-0'
        ]
      }
    },
    { variant: 'underlined', size: 'sm', class: { innerWrapper: 'pb-1' } },
    {
      variant: 'underlined',
      size: ['md', 'lg'],
      class: { innerWrapper: 'pb-1.5' }
    },
    {
      labelPlacement: 'outside',
      size: 'sm',
      isMultiline: false,
      class: {
        label: [
          'start-2',
          'text-xs',
          'group-data-[filled-within=true]:-translate-y-[calc(100%_+_var(--heroui-font-size-tiny)/2_+_16px)]'
        ],
        base: 'data-[has-label=true]:mt-[calc(var(--heroui-font-size-small)_+_8px)]'
      }
    },
    {
      labelPlacement: 'outside',
      size: 'md',
      isMultiline: false,
      class: {
        label: [
          'start-3',
          'end-auto',
          'text-sm',
          'group-data-[filled-within=true]:-translate-y-[calc(100%_+_var(--heroui-font-size-small)/2_+_20px)]'
        ],
        base: 'data-[has-label=true]:mt-[calc(var(--heroui-font-size-small)_+_10px)]'
      }
    },
    {
      labelPlacement: ['outside', 'outside-left'],
      isMultiline: true,
      class: { inputWrapper: 'py-2' }
    },
    {
      labelPlacement: 'outside',
      isMultiline: true,
      class: { label: 'pb-1.5' }
    },
    {
      isMultiline: true,
      disableAnimation: false,
      class: {
        input: 'transition-height !duration-100 motion-reduce:transition-none'
      }
    },
    {
      labelPlacement: ['inside', 'outside'],
      class: {
        label: ['pe-2', 'max-w-full', 'text-ellipsis', 'overflow-hidden']
      }
    },
    {
      isClearable: true,
      isMultiline: true,
      class: {
        clearButton: [
          'group-data-[has-value=true]:opacity-70 group-data-[has-value=true]:block',
          'group-data-[has-value=true]:scale-100',
          'group-data-[has-value=true]:pointer-events-auto'
        ]
      }
    }
  ],
  defaultVariants: {
    variant: 'flat',
    color: 'default',
    size: 'md',
    fullWidth: true,
    isDisabled: false,
    isMultiline: false
  }
}
