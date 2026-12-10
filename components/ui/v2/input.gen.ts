// 生成文件, 不要手改: 由 B1 生成器 (gen-v2-tables.mjs, 不在仓库里) 从 @heroui/theme 2.4.19 的
// tv() 定义 (input) 冻结而来; 主题包还装着的期间, 与上游逐字一致由
// components/ui/v2/__tests__/tables.test.ts 核对, 之后冻结不变。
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
  variant?: 'flat' | 'faded' | 'bordered' | 'underlined' | null
  color?:
    | 'default'
    | 'primary'
    | 'secondary'
    | 'success'
    | 'warning'
    | 'danger'
    | null
  size?: 'sm' | 'md' | 'lg' | null
  radius?: 'none' | 'sm' | 'md' | 'lg' | 'full' | null
  labelPlacement?: 'outside' | 'outside-left' | 'outside-top' | 'inside' | null
  fullWidth?: boolean | null
  isClearable?: boolean | null
  isDisabled?: boolean | null
  isInvalid?: boolean | null
  isRequired?: boolean | null
  isMultiline?: boolean | null
  disableAnimation?: boolean | null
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
      faded: {
        inputWrapper: [
          'bg-default-100',
          'border-2',
          'border-default-200',
          'data-[hover=true]:border-default-400 focus-within:border-default-400'
        ],
        value: 'group-data-[has-value=true]:text-default-foreground'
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
    color: {
      default: {},
      primary: {},
      secondary: {},
      success: {},
      warning: {},
      danger: {}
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
      },
      lg: {
        label: 'text-base',
        inputWrapper: 'h-12 min-h-12 rounded-(--heroui-radius-large)',
        input: 'text-base',
        clearButton: 'text-lg hover:!opacity-100'
      }
    },
    radius: {
      none: { inputWrapper: 'rounded-none' },
      sm: { inputWrapper: 'rounded-(--heroui-radius-small)' },
      md: { inputWrapper: 'rounded-(--heroui-radius-medium)' },
      lg: { inputWrapper: 'rounded-(--heroui-radius-large)' },
      full: { inputWrapper: 'rounded-full' }
    },
    labelPlacement: {
      outside: { mainWrapper: 'flex flex-col' },
      'outside-left': {
        base: 'flex-row items-center flex-nowrap data-[has-helper=true]:items-start',
        inputWrapper: 'flex-1',
        mainWrapper: 'flex flex-col',
        label: 'relative text-foreground pe-2 ps-2 pointer-events-auto'
      },
      'outside-top': {
        mainWrapper: 'flex flex-col',
        label: 'relative text-foreground pb-2 pointer-events-auto'
      },
      inside: {
        label: 'cursor-text',
        inputWrapper: 'flex-col items-start justify-center gap-0',
        innerWrapper: 'group-data-[has-label=true]:items-end'
      }
    },
    fullWidth: { true: { base: 'w-full' }, false: {} },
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
      true: {
        input: 'transition-none',
        inputWrapper: 'transition-none',
        label: 'transition-none'
      },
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
      variant: 'flat',
      color: 'primary',
      class: {
        inputWrapper: [
          'bg-primary-100',
          'data-[hover=true]:bg-primary-50',
          'text-primary',
          'group-data-[focus=true]:bg-primary-50',
          'placeholder:text-primary'
        ],
        input: 'placeholder:text-primary',
        label: 'text-primary'
      }
    },
    {
      variant: 'flat',
      color: 'secondary',
      class: {
        inputWrapper: [
          'bg-secondary-100',
          'text-secondary',
          'data-[hover=true]:bg-secondary-50',
          'group-data-[focus=true]:bg-secondary-50',
          'placeholder:text-secondary'
        ],
        input: 'placeholder:text-secondary',
        label: 'text-secondary'
      }
    },
    {
      variant: 'flat',
      color: 'success',
      class: {
        inputWrapper: [
          'bg-success-100',
          'text-success-600',
          'dark:text-success',
          'placeholder:text-success-600',
          'dark:placeholder:text-success',
          'data-[hover=true]:bg-success-50',
          'group-data-[focus=true]:bg-success-50'
        ],
        input: 'placeholder:text-success-600 dark:placeholder:text-success',
        label: 'text-success-600 dark:text-success'
      }
    },
    {
      variant: 'flat',
      color: 'warning',
      class: {
        inputWrapper: [
          'bg-warning-100',
          'text-warning-600',
          'dark:text-warning',
          'placeholder:text-warning-600',
          'dark:placeholder:text-warning',
          'data-[hover=true]:bg-warning-50',
          'group-data-[focus=true]:bg-warning-50'
        ],
        input: 'placeholder:text-warning-600 dark:placeholder:text-warning',
        label: 'text-warning-600 dark:text-warning'
      }
    },
    {
      variant: 'flat',
      color: 'danger',
      class: {
        inputWrapper: [
          'bg-danger-100',
          'text-danger',
          'dark:text-danger-500',
          'placeholder:text-danger',
          'dark:placeholder:text-danger-500',
          'data-[hover=true]:bg-danger-50',
          'group-data-[focus=true]:bg-danger-50'
        ],
        input: 'placeholder:text-danger dark:placeholder:text-danger-500',
        label: 'text-danger dark:text-danger-500'
      }
    },
    {
      variant: 'faded',
      color: 'primary',
      class: {
        label: 'text-primary',
        inputWrapper:
          'data-[hover=true]:border-primary focus-within:border-primary'
      }
    },
    {
      variant: 'faded',
      color: 'secondary',
      class: {
        label: 'text-secondary',
        inputWrapper:
          'data-[hover=true]:border-secondary focus-within:border-secondary'
      }
    },
    {
      variant: 'faded',
      color: 'success',
      class: {
        label: 'text-success',
        inputWrapper:
          'data-[hover=true]:border-success focus-within:border-success'
      }
    },
    {
      variant: 'faded',
      color: 'warning',
      class: {
        label: 'text-warning',
        inputWrapper:
          'data-[hover=true]:border-warning focus-within:border-warning'
      }
    },
    {
      variant: 'faded',
      color: 'danger',
      class: {
        label: 'text-danger',
        inputWrapper:
          'data-[hover=true]:border-danger focus-within:border-danger'
      }
    },
    {
      variant: 'underlined',
      color: 'default',
      class: { input: 'group-data-[has-value=true]:text-foreground' }
    },
    {
      variant: 'underlined',
      color: 'primary',
      class: { inputWrapper: 'after:bg-primary', label: 'text-primary' }
    },
    {
      variant: 'underlined',
      color: 'secondary',
      class: { inputWrapper: 'after:bg-secondary', label: 'text-secondary' }
    },
    {
      variant: 'underlined',
      color: 'success',
      class: { inputWrapper: 'after:bg-success', label: 'text-success' }
    },
    {
      variant: 'underlined',
      color: 'warning',
      class: { inputWrapper: 'after:bg-warning', label: 'text-warning' }
    },
    {
      variant: 'underlined',
      color: 'danger',
      class: { inputWrapper: 'after:bg-danger', label: 'text-danger' }
    },
    {
      variant: 'bordered',
      color: 'primary',
      class: {
        inputWrapper: 'group-data-[focus=true]:border-primary',
        label: 'text-primary'
      }
    },
    {
      variant: 'bordered',
      color: 'secondary',
      class: {
        inputWrapper: 'group-data-[focus=true]:border-secondary',
        label: 'text-secondary'
      }
    },
    {
      variant: 'bordered',
      color: 'success',
      class: {
        inputWrapper: 'group-data-[focus=true]:border-success',
        label: 'text-success'
      }
    },
    {
      variant: 'bordered',
      color: 'warning',
      class: {
        inputWrapper: 'group-data-[focus=true]:border-warning',
        label: 'text-warning'
      }
    },
    {
      variant: 'bordered',
      color: 'danger',
      class: {
        inputWrapper: 'group-data-[focus=true]:border-danger',
        label: 'text-danger'
      }
    },
    {
      labelPlacement: 'inside',
      color: 'default',
      class: { label: 'group-data-[filled-within=true]:text-default-600' }
    },
    {
      labelPlacement: 'outside',
      color: 'default',
      class: { label: 'group-data-[filled-within=true]:text-foreground' }
    },
    { radius: 'full', size: ['sm'], class: { inputWrapper: 'px-3' } },
    { radius: 'full', size: 'md', class: { inputWrapper: 'px-4' } },
    { radius: 'full', size: 'lg', class: { inputWrapper: 'px-5' } },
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
      labelPlacement: 'inside',
      size: 'sm',
      class: { inputWrapper: 'h-12 py-1.5 px-3' }
    },
    {
      labelPlacement: 'inside',
      size: 'md',
      class: { inputWrapper: 'h-14 py-2' }
    },
    {
      labelPlacement: 'inside',
      size: 'lg',
      class: { inputWrapper: 'h-16 py-2.5 gap-0' }
    },
    {
      labelPlacement: 'inside',
      size: 'sm',
      variant: ['bordered', 'faded'],
      class: { inputWrapper: 'py-1' }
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
    {
      labelPlacement: ['inside'],
      class: { label: ['group-data-[filled-within=true]:scale-85'] }
    },
    {
      labelPlacement: ['inside'],
      variant: 'flat',
      class: { innerWrapper: 'pb-0.5' }
    },
    { variant: 'underlined', size: 'sm', class: { innerWrapper: 'pb-1' } },
    {
      variant: 'underlined',
      size: ['md', 'lg'],
      class: { innerWrapper: 'pb-1.5' }
    },
    {
      labelPlacement: 'inside',
      size: ['sm', 'md'],
      class: { label: 'text-sm' }
    },
    {
      labelPlacement: 'inside',
      isMultiline: false,
      size: 'sm',
      class: {
        label: [
          'group-data-[filled-within=true]:-translate-y-[calc(50%_+_var(--heroui-font-size-tiny)/2_-_8px)]'
        ]
      }
    },
    {
      labelPlacement: 'inside',
      isMultiline: false,
      size: 'md',
      class: {
        label: [
          'group-data-[filled-within=true]:-translate-y-[calc(50%_+_var(--heroui-font-size-small)/2_-_6px)]'
        ]
      }
    },
    {
      labelPlacement: 'inside',
      isMultiline: false,
      size: 'lg',
      class: {
        label: [
          'text-base',
          'group-data-[filled-within=true]:-translate-y-[calc(50%_+_var(--heroui-font-size-small)/2_-_8px)]'
        ]
      }
    },
    {
      labelPlacement: 'inside',
      variant: ['faded', 'bordered'],
      isMultiline: false,
      size: 'sm',
      class: {
        label: [
          'group-data-[filled-within=true]:-translate-y-[calc(50%_+_var(--heroui-font-size-tiny)/2_-_8px_-_var(--heroui-border-width-medium))]'
        ]
      }
    },
    {
      labelPlacement: 'inside',
      variant: ['faded', 'bordered'],
      isMultiline: false,
      size: 'md',
      class: {
        label: [
          'group-data-[filled-within=true]:-translate-y-[calc(50%_+_var(--heroui-font-size-small)/2_-_6px_-_var(--heroui-border-width-medium))]'
        ]
      }
    },
    {
      labelPlacement: 'inside',
      variant: ['faded', 'bordered'],
      isMultiline: false,
      size: 'lg',
      class: {
        label: [
          'text-base',
          'group-data-[filled-within=true]:-translate-y-[calc(50%_+_var(--heroui-font-size-small)/2_-_8px_-_var(--heroui-border-width-medium))]'
        ]
      }
    },
    {
      labelPlacement: 'inside',
      variant: 'underlined',
      isMultiline: false,
      size: 'sm',
      class: {
        label: [
          'group-data-[filled-within=true]:-translate-y-[calc(50%_+_var(--heroui-font-size-tiny)/2_-_5px)]'
        ]
      }
    },
    {
      labelPlacement: 'inside',
      variant: 'underlined',
      isMultiline: false,
      size: 'md',
      class: {
        label: [
          'group-data-[filled-within=true]:-translate-y-[calc(50%_+_var(--heroui-font-size-small)/2_-_3.5px)]'
        ]
      }
    },
    {
      labelPlacement: 'inside',
      variant: 'underlined',
      size: 'lg',
      isMultiline: false,
      class: {
        label: [
          'text-base',
          'group-data-[filled-within=true]:-translate-y-[calc(50%_+_var(--heroui-font-size-small)/2_-_4px)]'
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
      labelPlacement: 'outside',
      size: 'lg',
      isMultiline: false,
      class: {
        label: [
          'start-3',
          'end-auto',
          'text-base',
          'group-data-[filled-within=true]:-translate-y-[calc(100%_+_var(--heroui-font-size-small)/2_+_24px)]'
        ],
        base: 'data-[has-label=true]:mt-[calc(var(--heroui-font-size-small)_+_12px)]'
      }
    },
    {
      labelPlacement: 'outside-left',
      size: 'sm',
      class: { label: 'group-data-[has-helper=true]:pt-2' }
    },
    {
      labelPlacement: 'outside-left',
      size: 'md',
      class: { label: 'group-data-[has-helper=true]:pt-3' }
    },
    {
      labelPlacement: 'outside-left',
      size: 'lg',
      class: { label: 'group-data-[has-helper=true]:pt-4' }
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
      labelPlacement: 'inside',
      isMultiline: true,
      class: { label: 'pb-0.5', input: 'pt-0' }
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
      isMultiline: true,
      radius: 'full',
      class: {
        inputWrapper:
          'data-[has-multiple-rows=true]:rounded-(--heroui-radius-large)'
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
