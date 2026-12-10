// 生成文件, 不要手改: 由 B1 生成器 (gen-v2-tables.mjs, 不在仓库里) 从 @heroui/theme 2.4.19 的
// tv() 定义 (checkbox、checkboxGroup) 冻结而来; 主题包还装着的期间, 与上游逐字一致由
// components/ui/v2/__tests__/tables.test.ts 核对, 之后冻结不变。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2CheckboxSlot =
  'base' | 'wrapper' | 'hiddenInput' | 'icon' | 'label'

export type V2CheckboxProps = {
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
  lineThrough?: boolean | null
  isDisabled?: boolean | null
  isInvalid?: boolean | null
  disableAnimation?: boolean | null
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Checkbox: V2SlotDef<V2CheckboxSlot, V2CheckboxProps> = {
  slots: {
    base: 'group relative max-w-fit inline-flex items-center justify-start cursor-pointer tap-highlight-transparent p-2 -m-2 select-none',
    wrapper: [
      'relative',
      'inline-flex',
      'items-center',
      'justify-center',
      'shrink-0',
      'overflow-hidden',
      "before:content-['']",
      'before:absolute',
      'before:inset-0',
      'before:border-solid',
      'before:border-2',
      'before:box-border',
      'before:border-default',
      "after:content-['']",
      'after:absolute',
      'after:inset-0',
      'after:scale-50',
      'after:opacity-0',
      'after:origin-center',
      'group-data-[selected=true]:after:scale-100',
      'group-data-[selected=true]:after:opacity-100',
      'group-data-[hover=true]:before:bg-default-100',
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
    icon: 'z-10 w-4 h-3 opacity-0 group-data-[selected=true]:opacity-100 pointer-events-none',
    label: 'relative text-foreground select-none'
  },
  variants: {
    color: {
      default: {
        wrapper:
          'after:bg-default after:text-default-foreground text-default-foreground'
      },
      primary: {
        wrapper:
          'after:bg-primary after:text-primary-foreground text-primary-foreground'
      },
      secondary: {
        wrapper:
          'after:bg-secondary after:text-secondary-foreground text-secondary-foreground'
      },
      success: {
        wrapper:
          'after:bg-success after:text-success-foreground text-success-foreground'
      },
      warning: {
        wrapper:
          'after:bg-warning after:text-warning-foreground text-warning-foreground'
      },
      danger: {
        wrapper:
          'after:bg-danger after:text-danger-foreground text-danger-foreground'
      }
    },
    size: {
      sm: {
        wrapper: [
          'w-4 h-4 me-2',
          'rounded-[calc(var(--heroui-radius-medium)*0.5)]',
          'before:rounded-[calc(var(--heroui-radius-medium)*0.5)]',
          'after:rounded-[calc(var(--heroui-radius-medium)*0.5)]'
        ],
        label: 'text-sm',
        icon: 'w-3 h-2'
      },
      md: {
        wrapper: [
          'w-5 h-5 me-2',
          'rounded-[calc(var(--heroui-radius-medium)*0.6)]',
          'before:rounded-[calc(var(--heroui-radius-medium)*0.6)]',
          'after:rounded-[calc(var(--heroui-radius-medium)*0.6)]'
        ],
        label: 'text-base',
        icon: 'w-4 h-3'
      },
      lg: {
        wrapper: [
          'w-6 h-6 me-2',
          'rounded-[calc(var(--heroui-radius-medium)*0.7)]',
          'before:rounded-[calc(var(--heroui-radius-medium)*0.7)]',
          'after:rounded-[calc(var(--heroui-radius-medium)*0.7)]'
        ],
        label: 'text-lg',
        icon: 'w-5 h-4'
      }
    },
    radius: {
      none: { wrapper: 'rounded-none before:rounded-none after:rounded-none' },
      sm: {
        wrapper: [
          'rounded-[calc(var(--heroui-radius-medium)*0.5)]',
          'before:rounded-[calc(var(--heroui-radius-medium)*0.5)]',
          'after:rounded-[calc(var(--heroui-radius-medium)*0.5)]'
        ]
      },
      md: {
        wrapper: [
          'rounded-[calc(var(--heroui-radius-medium)*0.6)]',
          'before:rounded-[calc(var(--heroui-radius-medium)*0.6)]',
          'after:rounded-[calc(var(--heroui-radius-medium)*0.6)]'
        ]
      },
      lg: {
        wrapper: [
          'rounded-[calc(var(--heroui-radius-medium)*0.7)]',
          'before:rounded-[calc(var(--heroui-radius-medium)*0.7)]',
          'after:rounded-[calc(var(--heroui-radius-medium)*0.7)]'
        ]
      },
      full: { wrapper: 'rounded-full before:rounded-full after:rounded-full' }
    },
    lineThrough: {
      true: {
        label: [
          'inline-flex',
          'items-center',
          'justify-center',
          "before:content-['']",
          'before:absolute',
          'before:bg-foreground',
          'before:w-0',
          'before:h-0.5',
          'group-data-[selected=true]:opacity-60',
          'group-data-[selected=true]:before:w-full'
        ]
      }
    },
    isDisabled: { true: { base: 'opacity-50 pointer-events-none' } },
    isInvalid: {
      true: { wrapper: 'before:border-danger', label: 'text-danger' }
    },
    disableAnimation: {
      true: {
        wrapper: 'transition-none',
        icon: 'transition-none',
        label: 'transition-none'
      },
      false: {
        wrapper: [
          'before:transition-colors',
          'group-data-[pressed=true]:scale-95',
          'transition-transform',
          'after:transition-transform-opacity',
          'after:!ease-linear',
          'after:!duration-200',
          'motion-reduce:transition-none'
        ],
        icon: 'transition-opacity motion-reduce:transition-none',
        label:
          'transition-colors-opacity before:transition-width motion-reduce:transition-none'
      }
    }
  },
  defaultVariants: {
    color: 'primary',
    size: 'md',
    isDisabled: false,
    lineThrough: false
  }
}

// rac 口味: react-aria-components 元素 (data-hovered / data-focused)
export const v2CheckboxRac: V2SlotDef<V2CheckboxSlot, V2CheckboxProps> = {
  slots: {
    base: 'group relative max-w-fit inline-flex items-center justify-start cursor-pointer tap-highlight-transparent p-2 -m-2 select-none',
    wrapper: [
      'relative',
      'inline-flex',
      'items-center',
      'justify-center',
      'shrink-0',
      'overflow-hidden',
      "before:content-['']",
      'before:absolute',
      'before:inset-0',
      'before:border-solid',
      'before:border-2',
      'before:box-border',
      'before:border-default',
      "after:content-['']",
      'after:absolute',
      'after:inset-0',
      'after:scale-50',
      'after:opacity-0',
      'after:origin-center',
      'group-data-[selected=true]:after:scale-100',
      'group-data-[selected=true]:after:opacity-100',
      'group-data-[hovered=true]:before:bg-default-100',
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
    icon: 'z-10 w-4 h-3 opacity-0 group-data-[selected=true]:opacity-100 pointer-events-none',
    label: 'relative text-foreground select-none'
  },
  variants: {
    color: {
      default: {
        wrapper:
          'after:bg-default after:text-default-foreground text-default-foreground'
      },
      primary: {
        wrapper:
          'after:bg-primary after:text-primary-foreground text-primary-foreground'
      },
      secondary: {
        wrapper:
          'after:bg-secondary after:text-secondary-foreground text-secondary-foreground'
      },
      success: {
        wrapper:
          'after:bg-success after:text-success-foreground text-success-foreground'
      },
      warning: {
        wrapper:
          'after:bg-warning after:text-warning-foreground text-warning-foreground'
      },
      danger: {
        wrapper:
          'after:bg-danger after:text-danger-foreground text-danger-foreground'
      }
    },
    size: {
      sm: {
        wrapper: [
          'w-4 h-4 me-2',
          'rounded-[calc(var(--heroui-radius-medium)*0.5)]',
          'before:rounded-[calc(var(--heroui-radius-medium)*0.5)]',
          'after:rounded-[calc(var(--heroui-radius-medium)*0.5)]'
        ],
        label: 'text-sm',
        icon: 'w-3 h-2'
      },
      md: {
        wrapper: [
          'w-5 h-5 me-2',
          'rounded-[calc(var(--heroui-radius-medium)*0.6)]',
          'before:rounded-[calc(var(--heroui-radius-medium)*0.6)]',
          'after:rounded-[calc(var(--heroui-radius-medium)*0.6)]'
        ],
        label: 'text-base',
        icon: 'w-4 h-3'
      },
      lg: {
        wrapper: [
          'w-6 h-6 me-2',
          'rounded-[calc(var(--heroui-radius-medium)*0.7)]',
          'before:rounded-[calc(var(--heroui-radius-medium)*0.7)]',
          'after:rounded-[calc(var(--heroui-radius-medium)*0.7)]'
        ],
        label: 'text-lg',
        icon: 'w-5 h-4'
      }
    },
    radius: {
      none: { wrapper: 'rounded-none before:rounded-none after:rounded-none' },
      sm: {
        wrapper: [
          'rounded-[calc(var(--heroui-radius-medium)*0.5)]',
          'before:rounded-[calc(var(--heroui-radius-medium)*0.5)]',
          'after:rounded-[calc(var(--heroui-radius-medium)*0.5)]'
        ]
      },
      md: {
        wrapper: [
          'rounded-[calc(var(--heroui-radius-medium)*0.6)]',
          'before:rounded-[calc(var(--heroui-radius-medium)*0.6)]',
          'after:rounded-[calc(var(--heroui-radius-medium)*0.6)]'
        ]
      },
      lg: {
        wrapper: [
          'rounded-[calc(var(--heroui-radius-medium)*0.7)]',
          'before:rounded-[calc(var(--heroui-radius-medium)*0.7)]',
          'after:rounded-[calc(var(--heroui-radius-medium)*0.7)]'
        ]
      },
      full: { wrapper: 'rounded-full before:rounded-full after:rounded-full' }
    },
    lineThrough: {
      true: {
        label: [
          'inline-flex',
          'items-center',
          'justify-center',
          "before:content-['']",
          'before:absolute',
          'before:bg-foreground',
          'before:w-0',
          'before:h-0.5',
          'group-data-[selected=true]:opacity-60',
          'group-data-[selected=true]:before:w-full'
        ]
      }
    },
    isDisabled: { true: { base: 'opacity-50 pointer-events-none' } },
    isInvalid: {
      true: { wrapper: 'before:border-danger', label: 'text-danger' }
    },
    disableAnimation: {
      true: {
        wrapper: 'transition-none',
        icon: 'transition-none',
        label: 'transition-none'
      },
      false: {
        wrapper: [
          'before:transition-colors',
          'group-data-[pressed=true]:scale-95',
          'transition-transform',
          'after:transition-transform-opacity',
          'after:!ease-linear',
          'after:!duration-200',
          'motion-reduce:transition-none'
        ],
        icon: 'transition-opacity motion-reduce:transition-none',
        label:
          'transition-colors-opacity before:transition-width motion-reduce:transition-none'
      }
    }
  },
  defaultVariants: {
    color: 'primary',
    size: 'md',
    isDisabled: false,
    lineThrough: false
  }
}

export type V2CheckboxGroupSlot =
  'base' | 'label' | 'wrapper' | 'description' | 'errorMessage'

export type V2CheckboxGroupProps = {
  isRequired?: boolean | null
  isInvalid?: boolean | null
  disableAnimation?: boolean | null
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2CheckboxGroup: V2SlotDef<
  V2CheckboxGroupSlot,
  V2CheckboxGroupProps
> = {
  slots: {
    base: 'relative flex flex-col gap-2',
    label: 'relative text-base text-foreground-500',
    wrapper:
      'flex flex-col flex-wrap gap-2 data-[orientation=horizontal]:flex-row',
    description: 'text-sm text-foreground-400',
    errorMessage: 'text-sm text-danger'
  },
  variants: {
    isRequired: {
      true: { label: "after:content-['*'] after:text-danger after:ml-0.5" }
    },
    isInvalid: { true: { description: 'text-danger' } },
    disableAnimation: {
      true: {},
      false: {
        description:
          'transition-colors !duration-150 motion-reduce:transition-none'
      }
    }
  },
  defaultVariants: { isInvalid: false, isRequired: false }
}

// rac 口味: react-aria-components 元素 (data-hovered / data-focused); 这张表里没有要改写的前缀, 与 v2CheckboxGroup 相同
export const v2CheckboxGroupRac = v2CheckboxGroup
