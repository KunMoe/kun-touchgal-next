// 生成文件, 不要手改: 由 B1 生成器 (gen-v2-tables.mjs, 不在仓库里) 从 @heroui/theme 2.4.19 的
// tv() 定义 (select) 冻结而来; 主题包还装着的期间, 与上游逐字一致由
// components/ui/v2/__tests__/tables.test.ts 核对, 之后冻结不变。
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
  | 'spinner'
  | 'value'
  | 'listboxWrapper'
  | 'listbox'
  | 'popoverContent'
  | 'clearButton'
  | 'helperWrapper'
  | 'description'
  | 'errorMessage'
  | 'endWrapper'
  | 'endContent'

export type V2SelectProps = {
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
  labelPlacement?: 'outside' | 'outside-left' | 'inside' | null
  fullWidth?: boolean | null
  isClearable?: boolean | null
  isDisabled?: boolean | null
  isInvalid?: boolean | null
  isRequired?: boolean | null
  isMultiline?: boolean | null
  disableAnimation?: boolean | null
  disableSelectorIconRotation?: boolean | null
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
    spinner: 'absolute end-3',
    value: ['text-foreground-500', 'font-normal', 'w-full', 'text-start'],
    listboxWrapper: 'scroll-py-6 w-full',
    listbox: '',
    popoverContent: 'w-full p-1 overflow-hidden',
    clearButton: [
      'w-4',
      'h-4',
      'z-10',
      'mb-4',
      'relative',
      'start-auto',
      'appearance-none',
      'outline-none',
      'select-none',
      'opacity-70',
      'hover:!opacity-100',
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
      'p-1 flex relative flex-col gap-1.5 group-data-[has-helper=true]:flex',
    description: 'text-xs text-foreground-400',
    errorMessage: 'text-xs text-danger',
    endWrapper: 'flex end-18',
    endContent: 'mb-4'
  },
  variants: {
    variant: {
      flat: {
        trigger: [
          'bg-default-100',
          'data-[hover=true]:bg-default-200',
          'group-data-[focus=true]:bg-default-200'
        ],
        clearButton: 'mb-4'
      },
      faded: {
        trigger: [
          'bg-default-100',
          'border-2',
          'border-default-200',
          'data-[hover=true]:border-default-400 data-[focus=true]:border-default-400 data-[open=true]:border-default-400'
        ],
        value: 'group-data-[has-value=true]:text-default-foreground',
        clearButton: 'mb-4'
      },
      bordered: {
        trigger: [
          'border-2',
          'border-default-200',
          'data-[hover=true]:border-default-400',
          'data-[open=true]:border-default-foreground',
          'data-[focus=true]:border-default-foreground'
        ],
        value: 'group-data-[has-value=true]:text-default-foreground',
        clearButton: 'mb-4'
      },
      underlined: {
        trigger: [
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
          'data-[open=true]:after:w-full',
          'data-[focus=true]:after:w-full'
        ],
        value: 'group-data-[has-value=true]:text-default-foreground',
        clearButton: 'mb-4 me-2'
      }
    },
    color: {
      default: {},
      primary: { selectorIcon: 'text-primary' },
      secondary: { selectorIcon: 'text-secondary' },
      success: { selectorIcon: 'text-success' },
      warning: { selectorIcon: 'text-warning' },
      danger: { selectorIcon: 'text-danger' }
    },
    size: {
      sm: {
        label: 'text-xs',
        trigger: 'h-8 min-h-8 px-2 rounded-(--heroui-radius-small)',
        value: 'text-sm',
        clearButton: 'text-base'
      },
      md: {
        trigger: 'h-10 min-h-10 rounded-(--heroui-radius-medium)',
        value: 'text-sm',
        clearButton: 'text-lg'
      },
      lg: {
        trigger: 'h-12 min-h-12 rounded-(--heroui-radius-large)',
        value: 'text-base',
        clearButton: 'mb-5 text-lg'
      }
    },
    radius: {
      none: { trigger: 'rounded-none' },
      sm: { trigger: 'rounded-(--heroui-radius-small)' },
      md: { trigger: 'rounded-(--heroui-radius-medium)' },
      lg: { trigger: 'rounded-(--heroui-radius-large)' },
      full: { trigger: 'rounded-full' }
    },
    labelPlacement: {
      outside: { base: 'flex flex-col', clearButton: 'mb-0' },
      'outside-left': {
        base: 'flex-row items-center flex-nowrap data-[has-helper=true]:items-start',
        label: 'relative pe-2 text-foreground',
        clearButton: 'mb-0'
      },
      inside: {
        label: 'text-xs cursor-pointer',
        trigger: 'flex-col items-start justify-center gap-0'
      }
    },
    fullWidth: { true: { base: 'w-full' }, false: { base: 'min-w-40' } },
    isClearable: {
      true: {
        clearButton:
          'peer-data-[filled=true]:opacity-70 peer-data-[filled=true]:block',
        endContent: 'ms-3'
      }
    },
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
    isMultiline: {
      true: { label: 'relative', trigger: '!h-auto' },
      false: { value: 'truncate' }
    },
    disableAnimation: {
      true: {
        trigger: 'after:transition-none',
        base: 'transition-none',
        label: 'transition-none',
        selectorIcon: 'transition-none'
      },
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
          'transition-transform duration-150 ease motion-reduce:transition-none',
        clearButton: ['transition-opacity', 'motion-reduce:transition-none']
      }
    },
    disableSelectorIconRotation: {
      true: {},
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
      variant: 'flat',
      color: 'primary',
      class: {
        trigger: [
          'bg-primary-100',
          'text-primary',
          'data-[hover=true]:bg-primary-50',
          'group-data-[focus=true]:bg-primary-50'
        ],
        value: 'text-primary',
        label: 'text-primary'
      }
    },
    {
      variant: 'flat',
      color: 'secondary',
      class: {
        trigger: [
          'bg-secondary-100',
          'text-secondary',
          'data-[hover=true]:bg-secondary-50',
          'group-data-[focus=true]:bg-secondary-50'
        ],
        value: 'text-secondary',
        label: 'text-secondary'
      }
    },
    {
      variant: 'flat',
      color: 'success',
      class: {
        trigger: [
          'bg-success-100',
          'text-success-600',
          'dark:text-success',
          'data-[hover=true]:bg-success-50',
          'group-data-[focus=true]:bg-success-50'
        ],
        value: 'text-success-600 dark:text-success',
        label: 'text-success-600 dark:text-success'
      }
    },
    {
      variant: 'flat',
      color: 'warning',
      class: {
        trigger: [
          'bg-warning-100',
          'text-warning-600',
          'dark:text-warning',
          'data-[hover=true]:bg-warning-50',
          'group-data-[focus=true]:bg-warning-50'
        ],
        value: 'text-warning-600 dark:text-warning',
        label: 'text-warning-600 dark:text-warning'
      }
    },
    {
      variant: 'flat',
      color: 'danger',
      class: {
        trigger: [
          'bg-danger-100',
          'text-danger',
          'dark:text-danger-500',
          'data-[hover=true]:bg-danger-50',
          'group-data-[focus=true]:bg-danger-50'
        ],
        value: 'text-danger dark:text-danger-500',
        label: 'text-danger dark:text-danger-500'
      }
    },
    {
      variant: 'faded',
      color: 'primary',
      class: {
        trigger:
          'data-[hover=true]:border-primary data-[focus=true]:border-primary data-[open=true]:border-primary',
        label: 'text-primary'
      }
    },
    {
      variant: 'faded',
      color: 'secondary',
      class: {
        trigger:
          'data-[hover=true]:border-secondary data-[focus=true]:border-secondary data-[open=true]:border-secondary',
        label: 'text-secondary'
      }
    },
    {
      variant: 'faded',
      color: 'success',
      class: {
        trigger:
          'data-[hover=true]:border-success data-[focus=true]:border-success data-[open=true]:border-success',
        label: 'text-success'
      }
    },
    {
      variant: 'faded',
      color: 'warning',
      class: {
        trigger:
          'data-[hover=true]:border-warning data-[focus=true]:border-warning data-[open=true]:border-warning',
        label: 'text-warning'
      }
    },
    {
      variant: 'faded',
      color: 'danger',
      class: {
        trigger:
          'data-[hover=true]:border-danger data-[focus=true]:border-danger data-[open=true]:border-danger',
        label: 'text-danger'
      }
    },
    {
      variant: 'underlined',
      color: 'default',
      class: { value: 'group-data-[has-value=true]:text-foreground' }
    },
    {
      variant: 'underlined',
      color: 'primary',
      class: { trigger: 'after:bg-primary', label: 'text-primary' }
    },
    {
      variant: 'underlined',
      color: 'secondary',
      class: { trigger: 'after:bg-secondary', label: 'text-secondary' }
    },
    {
      variant: 'underlined',
      color: 'success',
      class: { trigger: 'after:bg-success', label: 'text-success' }
    },
    {
      variant: 'underlined',
      color: 'warning',
      class: { trigger: 'after:bg-warning', label: 'text-warning' }
    },
    {
      variant: 'underlined',
      color: 'danger',
      class: { trigger: 'after:bg-danger', label: 'text-danger' }
    },
    {
      variant: 'bordered',
      color: 'primary',
      class: {
        trigger: [
          'data-[open=true]:border-primary',
          'data-[focus=true]:border-primary'
        ],
        label: 'text-primary'
      }
    },
    {
      variant: 'bordered',
      color: 'secondary',
      class: {
        trigger: [
          'data-[open=true]:border-secondary',
          'data-[focus=true]:border-secondary'
        ],
        label: 'text-secondary'
      }
    },
    {
      variant: 'bordered',
      color: 'success',
      class: {
        trigger: [
          'data-[open=true]:border-success',
          'data-[focus=true]:border-success'
        ],
        label: 'text-success'
      }
    },
    {
      variant: 'bordered',
      color: 'warning',
      class: {
        trigger: [
          'data-[open=true]:border-warning',
          'data-[focus=true]:border-warning'
        ],
        label: 'text-warning'
      }
    },
    {
      variant: 'bordered',
      color: 'danger',
      class: {
        trigger: [
          'data-[open=true]:border-danger',
          'data-[focus=true]:border-danger'
        ],
        label: 'text-danger'
      }
    },
    {
      labelPlacement: 'inside',
      color: 'default',
      class: { label: 'group-data-[filled=true]:text-default-600' }
    },
    {
      labelPlacement: 'outside',
      color: 'default',
      class: { label: 'group-data-[filled=true]:text-foreground' }
    },
    { radius: 'full', size: ['sm'], class: { trigger: 'px-3' } },
    { radius: 'full', size: 'md', class: { trigger: 'px-4' } },
    { radius: 'full', size: 'lg', class: { trigger: 'px-5' } },
    {
      disableAnimation: false,
      variant: ['faded', 'bordered'],
      class: { trigger: 'transition-colors motion-reduce:transition-none' }
    },
    {
      disableAnimation: false,
      variant: 'underlined',
      class: {
        trigger: 'after:transition-width motion-reduce:after:transition-none'
      }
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
      isInvalid: true,
      variant: 'bordered',
      class: { trigger: '!border-danger group-data-[focus=true]:border-danger' }
    },
    {
      isInvalid: true,
      variant: 'underlined',
      class: { trigger: 'after:bg-danger' }
    },
    {
      labelPlacement: 'inside',
      size: 'sm',
      class: { trigger: 'h-12 min-h-12 py-1.5 px-3' }
    },
    {
      labelPlacement: 'inside',
      size: 'md',
      class: { trigger: 'h-14 min-h-14 py-2' }
    },
    {
      labelPlacement: 'inside',
      size: 'lg',
      class: { label: 'text-base', trigger: 'h-16 min-h-16 py-2.5 gap-0' }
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
      labelPlacement: ['inside'],
      class: { label: 'group-data-[filled=true]:scale-85' }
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
          'group-data-[filled=true]:-translate-y-[calc(50%_+_var(--heroui-font-size-tiny)/2_-_8px)]'
        ],
        innerWrapper: 'group-data-[has-label=true]:pt-4'
      }
    },
    {
      labelPlacement: 'inside',
      isMultiline: false,
      size: 'md',
      class: {
        label: [
          'group-data-[filled=true]:-translate-y-[calc(50%_+_var(--heroui-font-size-small)/2_-_6px)]'
        ],
        innerWrapper: 'group-data-[has-label=true]:pt-4'
      }
    },
    {
      labelPlacement: 'inside',
      isMultiline: false,
      size: 'lg',
      class: {
        label: [
          'text-base',
          'group-data-[filled=true]:-translate-y-[calc(50%_+_var(--heroui-font-size-small)/2_-_8px)]'
        ],
        innerWrapper: 'group-data-[has-label=true]:pt-5'
      }
    },
    {
      labelPlacement: 'inside',
      variant: ['faded', 'bordered'],
      isMultiline: false,
      size: 'sm',
      class: {
        label: [
          'group-data-[filled=true]:-translate-y-[calc(50%_+_var(--heroui-font-size-tiny)/2_-_8px_-_var(--heroui-border-width-medium))]'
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
          'group-data-[filled=true]:-translate-y-[calc(50%_+_var(--heroui-font-size-small)/2_-_6px_-_var(--heroui-border-width-medium))]'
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
          'group-data-[filled=true]:-translate-y-[calc(50%_+_var(--heroui-font-size-small)/2_-_8px_-_var(--heroui-border-width-medium))]'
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
          'group-data-[filled=true]:-translate-y-[calc(50%_+_var(--heroui-font-size-tiny)/2_-_5px)]'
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
          'group-data-[filled=true]:-translate-y-[calc(50%_+_var(--heroui-font-size-small)/2_-_3.5px)]'
        ]
      }
    },
    {
      labelPlacement: 'inside',
      variant: 'underlined',
      isMultiline: false,
      size: 'lg',
      class: {
        label: [
          'text-base',
          'group-data-[filled=true]:-translate-y-[calc(50%_+_var(--heroui-font-size-small)/2_-_4px)]'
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
      labelPlacement: 'outside',
      isMultiline: false,
      size: 'lg',
      class: {
        label: [
          'start-3',
          'text-base',
          'group-data-[filled=true]:-translate-y-[calc(100%_+_var(--heroui-font-size-small)/2_+_24px)]',
          'group-data-[has-helper=true]:-translate-y-[calc(100%_+_var(--heroui-font-size-small)/2_+_34px)]'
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
      labelPlacement: 'outside',
      isMultiline: true,
      class: { label: 'pb-1.5' }
    },
    {
      labelPlacement: ['inside', 'outside'],
      class: {
        label: ['pe-2', 'max-w-full', 'text-ellipsis', 'overflow-hidden']
      }
    },
    {
      labelPlacement: ['outside', 'outside-left'],
      isClearable: true,
      class: {
        endContent: ['mt-4'],
        clearButton: ['group-data-[has-end-content=true]:mt-4']
      }
    },
    {
      isClearable: false,
      labelPlacement: ['outside', 'outside-left'],
      class: { endContent: ['mt-4'] }
    },
    {
      isClearable: true,
      variant: ['underlined'],
      class: {
        clearButton: ['relative group-data-[has-end-content=true]:left-2'],
        endContent: ['me-2']
      }
    },
    {
      isClearable: false,
      variant: ['underlined'],
      class: { endContent: ['me-2'] }
    },
    { isClearable: true, size: 'sm', class: { endContent: 'ms-2' } }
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

// rac 口味: react-aria-components 元素 (data-hovered / data-focused)
export const v2SelectRac: V2SlotDef<V2SelectSlot, V2SelectProps> = {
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
    spinner: 'absolute end-3',
    value: ['text-foreground-500', 'font-normal', 'w-full', 'text-start'],
    listboxWrapper: 'scroll-py-6 w-full',
    listbox: '',
    popoverContent: 'w-full p-1 overflow-hidden',
    clearButton: [
      'w-4',
      'h-4',
      'z-10',
      'mb-4',
      'relative',
      'start-auto',
      'appearance-none',
      'outline-none',
      'select-none',
      'opacity-70',
      'hover:!opacity-100',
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
      'p-1 flex relative flex-col gap-1.5 group-data-[has-helper=true]:flex',
    description: 'text-xs text-foreground-400',
    errorMessage: 'text-xs text-danger',
    endWrapper: 'flex end-18',
    endContent: 'mb-4'
  },
  variants: {
    variant: {
      flat: {
        trigger: [
          'bg-default-100',
          'data-[hovered=true]:bg-default-200',
          'group-data-[focused=true]:bg-default-200'
        ],
        clearButton: 'mb-4'
      },
      faded: {
        trigger: [
          'bg-default-100',
          'border-2',
          'border-default-200',
          'data-[hovered=true]:border-default-400 data-[focused=true]:border-default-400 data-[open=true]:border-default-400'
        ],
        value: 'group-data-[has-value=true]:text-default-foreground',
        clearButton: 'mb-4'
      },
      bordered: {
        trigger: [
          'border-2',
          'border-default-200',
          'data-[hovered=true]:border-default-400',
          'data-[open=true]:border-default-foreground',
          'data-[focused=true]:border-default-foreground'
        ],
        value: 'group-data-[has-value=true]:text-default-foreground',
        clearButton: 'mb-4'
      },
      underlined: {
        trigger: [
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
          'data-[open=true]:after:w-full',
          'data-[focused=true]:after:w-full'
        ],
        value: 'group-data-[has-value=true]:text-default-foreground',
        clearButton: 'mb-4 me-2'
      }
    },
    color: {
      default: {},
      primary: { selectorIcon: 'text-primary' },
      secondary: { selectorIcon: 'text-secondary' },
      success: { selectorIcon: 'text-success' },
      warning: { selectorIcon: 'text-warning' },
      danger: { selectorIcon: 'text-danger' }
    },
    size: {
      sm: {
        label: 'text-xs',
        trigger: 'h-8 min-h-8 px-2 rounded-(--heroui-radius-small)',
        value: 'text-sm',
        clearButton: 'text-base'
      },
      md: {
        trigger: 'h-10 min-h-10 rounded-(--heroui-radius-medium)',
        value: 'text-sm',
        clearButton: 'text-lg'
      },
      lg: {
        trigger: 'h-12 min-h-12 rounded-(--heroui-radius-large)',
        value: 'text-base',
        clearButton: 'mb-5 text-lg'
      }
    },
    radius: {
      none: { trigger: 'rounded-none' },
      sm: { trigger: 'rounded-(--heroui-radius-small)' },
      md: { trigger: 'rounded-(--heroui-radius-medium)' },
      lg: { trigger: 'rounded-(--heroui-radius-large)' },
      full: { trigger: 'rounded-full' }
    },
    labelPlacement: {
      outside: { base: 'flex flex-col', clearButton: 'mb-0' },
      'outside-left': {
        base: 'flex-row items-center flex-nowrap data-[has-helper=true]:items-start',
        label: 'relative pe-2 text-foreground',
        clearButton: 'mb-0'
      },
      inside: {
        label: 'text-xs cursor-pointer',
        trigger: 'flex-col items-start justify-center gap-0'
      }
    },
    fullWidth: { true: { base: 'w-full' }, false: { base: 'min-w-40' } },
    isClearable: {
      true: {
        clearButton:
          'peer-data-[filled=true]:opacity-70 peer-data-[filled=true]:block',
        endContent: 'ms-3'
      }
    },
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
    isMultiline: {
      true: { label: 'relative', trigger: '!h-auto' },
      false: { value: 'truncate' }
    },
    disableAnimation: {
      true: {
        trigger: 'after:transition-none',
        base: 'transition-none',
        label: 'transition-none',
        selectorIcon: 'transition-none'
      },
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
          'transition-transform duration-150 ease motion-reduce:transition-none',
        clearButton: ['transition-opacity', 'motion-reduce:transition-none']
      }
    },
    disableSelectorIconRotation: {
      true: {},
      false: { selectorIcon: 'data-[open=true]:rotate-180' }
    }
  },
  compoundVariants: [
    {
      variant: 'flat',
      color: 'default',
      class: {
        value: 'group-data-[has-value=true]:text-default-foreground',
        trigger: ['bg-default-100', 'data-[hovered=true]:bg-default-200']
      }
    },
    {
      variant: 'flat',
      color: 'primary',
      class: {
        trigger: [
          'bg-primary-100',
          'text-primary',
          'data-[hovered=true]:bg-primary-50',
          'group-data-[focused=true]:bg-primary-50'
        ],
        value: 'text-primary',
        label: 'text-primary'
      }
    },
    {
      variant: 'flat',
      color: 'secondary',
      class: {
        trigger: [
          'bg-secondary-100',
          'text-secondary',
          'data-[hovered=true]:bg-secondary-50',
          'group-data-[focused=true]:bg-secondary-50'
        ],
        value: 'text-secondary',
        label: 'text-secondary'
      }
    },
    {
      variant: 'flat',
      color: 'success',
      class: {
        trigger: [
          'bg-success-100',
          'text-success-600',
          'dark:text-success',
          'data-[hovered=true]:bg-success-50',
          'group-data-[focused=true]:bg-success-50'
        ],
        value: 'text-success-600 dark:text-success',
        label: 'text-success-600 dark:text-success'
      }
    },
    {
      variant: 'flat',
      color: 'warning',
      class: {
        trigger: [
          'bg-warning-100',
          'text-warning-600',
          'dark:text-warning',
          'data-[hovered=true]:bg-warning-50',
          'group-data-[focused=true]:bg-warning-50'
        ],
        value: 'text-warning-600 dark:text-warning',
        label: 'text-warning-600 dark:text-warning'
      }
    },
    {
      variant: 'flat',
      color: 'danger',
      class: {
        trigger: [
          'bg-danger-100',
          'text-danger',
          'dark:text-danger-500',
          'data-[hovered=true]:bg-danger-50',
          'group-data-[focused=true]:bg-danger-50'
        ],
        value: 'text-danger dark:text-danger-500',
        label: 'text-danger dark:text-danger-500'
      }
    },
    {
      variant: 'faded',
      color: 'primary',
      class: {
        trigger:
          'data-[hovered=true]:border-primary data-[focused=true]:border-primary data-[open=true]:border-primary',
        label: 'text-primary'
      }
    },
    {
      variant: 'faded',
      color: 'secondary',
      class: {
        trigger:
          'data-[hovered=true]:border-secondary data-[focused=true]:border-secondary data-[open=true]:border-secondary',
        label: 'text-secondary'
      }
    },
    {
      variant: 'faded',
      color: 'success',
      class: {
        trigger:
          'data-[hovered=true]:border-success data-[focused=true]:border-success data-[open=true]:border-success',
        label: 'text-success'
      }
    },
    {
      variant: 'faded',
      color: 'warning',
      class: {
        trigger:
          'data-[hovered=true]:border-warning data-[focused=true]:border-warning data-[open=true]:border-warning',
        label: 'text-warning'
      }
    },
    {
      variant: 'faded',
      color: 'danger',
      class: {
        trigger:
          'data-[hovered=true]:border-danger data-[focused=true]:border-danger data-[open=true]:border-danger',
        label: 'text-danger'
      }
    },
    {
      variant: 'underlined',
      color: 'default',
      class: { value: 'group-data-[has-value=true]:text-foreground' }
    },
    {
      variant: 'underlined',
      color: 'primary',
      class: { trigger: 'after:bg-primary', label: 'text-primary' }
    },
    {
      variant: 'underlined',
      color: 'secondary',
      class: { trigger: 'after:bg-secondary', label: 'text-secondary' }
    },
    {
      variant: 'underlined',
      color: 'success',
      class: { trigger: 'after:bg-success', label: 'text-success' }
    },
    {
      variant: 'underlined',
      color: 'warning',
      class: { trigger: 'after:bg-warning', label: 'text-warning' }
    },
    {
      variant: 'underlined',
      color: 'danger',
      class: { trigger: 'after:bg-danger', label: 'text-danger' }
    },
    {
      variant: 'bordered',
      color: 'primary',
      class: {
        trigger: [
          'data-[open=true]:border-primary',
          'data-[focused=true]:border-primary'
        ],
        label: 'text-primary'
      }
    },
    {
      variant: 'bordered',
      color: 'secondary',
      class: {
        trigger: [
          'data-[open=true]:border-secondary',
          'data-[focused=true]:border-secondary'
        ],
        label: 'text-secondary'
      }
    },
    {
      variant: 'bordered',
      color: 'success',
      class: {
        trigger: [
          'data-[open=true]:border-success',
          'data-[focused=true]:border-success'
        ],
        label: 'text-success'
      }
    },
    {
      variant: 'bordered',
      color: 'warning',
      class: {
        trigger: [
          'data-[open=true]:border-warning',
          'data-[focused=true]:border-warning'
        ],
        label: 'text-warning'
      }
    },
    {
      variant: 'bordered',
      color: 'danger',
      class: {
        trigger: [
          'data-[open=true]:border-danger',
          'data-[focused=true]:border-danger'
        ],
        label: 'text-danger'
      }
    },
    {
      labelPlacement: 'inside',
      color: 'default',
      class: { label: 'group-data-[filled=true]:text-default-600' }
    },
    {
      labelPlacement: 'outside',
      color: 'default',
      class: { label: 'group-data-[filled=true]:text-foreground' }
    },
    { radius: 'full', size: ['sm'], class: { trigger: 'px-3' } },
    { radius: 'full', size: 'md', class: { trigger: 'px-4' } },
    { radius: 'full', size: 'lg', class: { trigger: 'px-5' } },
    {
      disableAnimation: false,
      variant: ['faded', 'bordered'],
      class: { trigger: 'transition-colors motion-reduce:transition-none' }
    },
    {
      disableAnimation: false,
      variant: 'underlined',
      class: {
        trigger: 'after:transition-width motion-reduce:after:transition-none'
      }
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
          'data-[hovered=true]:bg-danger-100',
          'group-data-[focused=true]:bg-danger-50'
        ]
      }
    },
    {
      isInvalid: true,
      variant: 'bordered',
      class: {
        trigger: '!border-danger group-data-[focused=true]:border-danger'
      }
    },
    {
      isInvalid: true,
      variant: 'underlined',
      class: { trigger: 'after:bg-danger' }
    },
    {
      labelPlacement: 'inside',
      size: 'sm',
      class: { trigger: 'h-12 min-h-12 py-1.5 px-3' }
    },
    {
      labelPlacement: 'inside',
      size: 'md',
      class: { trigger: 'h-14 min-h-14 py-2' }
    },
    {
      labelPlacement: 'inside',
      size: 'lg',
      class: { label: 'text-base', trigger: 'h-16 min-h-16 py-2.5 gap-0' }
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
      labelPlacement: ['inside'],
      class: { label: 'group-data-[filled=true]:scale-85' }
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
          'group-data-[filled=true]:-translate-y-[calc(50%_+_var(--heroui-font-size-tiny)/2_-_8px)]'
        ],
        innerWrapper: 'group-data-[has-label=true]:pt-4'
      }
    },
    {
      labelPlacement: 'inside',
      isMultiline: false,
      size: 'md',
      class: {
        label: [
          'group-data-[filled=true]:-translate-y-[calc(50%_+_var(--heroui-font-size-small)/2_-_6px)]'
        ],
        innerWrapper: 'group-data-[has-label=true]:pt-4'
      }
    },
    {
      labelPlacement: 'inside',
      isMultiline: false,
      size: 'lg',
      class: {
        label: [
          'text-base',
          'group-data-[filled=true]:-translate-y-[calc(50%_+_var(--heroui-font-size-small)/2_-_8px)]'
        ],
        innerWrapper: 'group-data-[has-label=true]:pt-5'
      }
    },
    {
      labelPlacement: 'inside',
      variant: ['faded', 'bordered'],
      isMultiline: false,
      size: 'sm',
      class: {
        label: [
          'group-data-[filled=true]:-translate-y-[calc(50%_+_var(--heroui-font-size-tiny)/2_-_8px_-_var(--heroui-border-width-medium))]'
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
          'group-data-[filled=true]:-translate-y-[calc(50%_+_var(--heroui-font-size-small)/2_-_6px_-_var(--heroui-border-width-medium))]'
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
          'group-data-[filled=true]:-translate-y-[calc(50%_+_var(--heroui-font-size-small)/2_-_8px_-_var(--heroui-border-width-medium))]'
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
          'group-data-[filled=true]:-translate-y-[calc(50%_+_var(--heroui-font-size-tiny)/2_-_5px)]'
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
          'group-data-[filled=true]:-translate-y-[calc(50%_+_var(--heroui-font-size-small)/2_-_3.5px)]'
        ]
      }
    },
    {
      labelPlacement: 'inside',
      variant: 'underlined',
      isMultiline: false,
      size: 'lg',
      class: {
        label: [
          'text-base',
          'group-data-[filled=true]:-translate-y-[calc(50%_+_var(--heroui-font-size-small)/2_-_4px)]'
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
      labelPlacement: 'outside',
      isMultiline: false,
      size: 'lg',
      class: {
        label: [
          'start-3',
          'text-base',
          'group-data-[filled=true]:-translate-y-[calc(100%_+_var(--heroui-font-size-small)/2_+_24px)]',
          'group-data-[has-helper=true]:-translate-y-[calc(100%_+_var(--heroui-font-size-small)/2_+_34px)]'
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
      labelPlacement: 'outside',
      isMultiline: true,
      class: { label: 'pb-1.5' }
    },
    {
      labelPlacement: ['inside', 'outside'],
      class: {
        label: ['pe-2', 'max-w-full', 'text-ellipsis', 'overflow-hidden']
      }
    },
    {
      labelPlacement: ['outside', 'outside-left'],
      isClearable: true,
      class: {
        endContent: ['mt-4'],
        clearButton: ['group-data-[has-end-content=true]:mt-4']
      }
    },
    {
      isClearable: false,
      labelPlacement: ['outside', 'outside-left'],
      class: { endContent: ['mt-4'] }
    },
    {
      isClearable: true,
      variant: ['underlined'],
      class: {
        clearButton: ['relative group-data-[has-end-content=true]:left-2'],
        endContent: ['me-2']
      }
    },
    {
      isClearable: false,
      variant: ['underlined'],
      class: { endContent: ['me-2'] }
    },
    { isClearable: true, size: 'sm', class: { endContent: 'ms-2' } }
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
