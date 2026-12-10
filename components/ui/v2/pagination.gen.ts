// 生成文件, 不要手改: 由 B1 生成器 (gen-v2-tables.mjs, 不在仓库里) 从 @heroui/theme 2.4.19 的
// tv() 定义 (pagination) 冻结而来; 主题包还装着的期间, 与上游逐字一致由
// components/ui/v2/__tests__/tables.test.ts 核对, 之后冻结不变。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2PaginationSlot =
  | 'base'
  | 'wrapper'
  | 'item'
  | 'prev'
  | 'next'
  | 'cursor'
  | 'forwardIcon'
  | 'ellipsis'
  | 'chevronNext'

export type V2PaginationProps = {
  variant?: 'bordered' | 'light' | 'flat' | 'faded' | null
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
  isCompact?: boolean | null
  isDisabled?: boolean | null
  showShadow?: boolean | null
  disableCursorAnimation?: boolean | null
  disableAnimation?: boolean | null
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Pagination: V2SlotDef<V2PaginationSlot, V2PaginationProps> = {
  slots: {
    base: ['p-2.5', '-m-2.5', 'overflow-x-scroll', 'scrollbar-hide'],
    wrapper: [
      'flex',
      'flex-nowrap',
      'h-fit',
      'max-w-fit',
      'relative',
      'gap-1',
      'items-center',
      'overflow-visible'
    ],
    item: ['tap-highlight-transparent', 'select-none', 'touch-none'],
    prev: '',
    next: '',
    cursor: [
      'absolute',
      'flex',
      'overflow-visible',
      'items-center',
      'justify-center',
      'origin-center',
      'left-0',
      'select-none',
      'touch-none',
      'pointer-events-none',
      'z-20'
    ],
    forwardIcon: [
      'hidden',
      'group-hover:block',
      'group-data-[focus-visible=true]:block',
      'data-[before=true]:rotate-180'
    ],
    ellipsis: 'group-hover:hidden group-data-[focus-visible=true]:hidden',
    chevronNext: 'rotate-180'
  },
  variants: {
    variant: {
      bordered: {
        item: [
          'border-2',
          'border-default',
          'bg-transparent',
          'data-[hover=true]:bg-default-100'
        ]
      },
      light: { item: 'bg-transparent' },
      flat: {},
      faded: { item: ['border-2', 'border-default'] }
    },
    color: {
      default: { cursor: 'bg-default text-default-foreground' },
      primary: { cursor: 'bg-primary text-primary-foreground' },
      secondary: { cursor: 'bg-secondary text-secondary-foreground' },
      success: { cursor: 'bg-success text-success-foreground' },
      warning: { cursor: 'bg-warning text-warning-foreground' },
      danger: { cursor: 'bg-danger text-danger-foreground' }
    },
    size: { sm: {}, md: {}, lg: {} },
    radius: { none: {}, sm: {}, md: {}, lg: {}, full: {} },
    isCompact: {
      true: {
        wrapper: 'gap-0 shadow-xs',
        item: [
          'shadow-none',
          'first-of-type:rounded-e-none',
          'last-of-type:rounded-s-none',
          '[&:not(:first-of-type):not(:last-of-type)]:rounded-none'
        ],
        prev: '!rounded-e-none',
        next: '!rounded-s-none'
      }
    },
    isDisabled: { true: { base: 'opacity-50 pointer-events-none' } },
    showShadow: { true: {} },
    disableCursorAnimation: { true: { cursor: 'hidden' } },
    disableAnimation: {
      true: { item: 'transition-none', cursor: 'transition-none' },
      false: {
        item: [
          'data-[pressed=true]:scale-[0.97]',
          'transition-transform-background'
        ],
        cursor: [
          'data-[moving=true]:transition-transform',
          '!data-[moving=true]:duration-300',
          'opacity-0',
          'data-[moving]:opacity-100'
        ]
      }
    }
  },
  compoundVariants: [
    {
      showShadow: true,
      color: 'default',
      class: {
        cursor: [
          'shadow-lg shadow-default/50 bg-default text-default-foreground',
          'shadow-md'
        ]
      }
    },
    {
      showShadow: true,
      color: 'primary',
      class: {
        cursor: [
          'shadow-lg shadow-primary/40 bg-primary text-primary-foreground',
          'shadow-md'
        ]
      }
    },
    {
      showShadow: true,
      color: 'secondary',
      class: {
        cursor: [
          'shadow-lg shadow-secondary/40 bg-secondary text-secondary-foreground',
          'shadow-md'
        ]
      }
    },
    {
      showShadow: true,
      color: 'success',
      class: {
        cursor: [
          'shadow-lg shadow-success/40 bg-success text-success-foreground',
          'shadow-md'
        ]
      }
    },
    {
      showShadow: true,
      color: 'warning',
      class: {
        cursor: [
          'shadow-lg shadow-warning/40 bg-warning text-warning-foreground',
          'shadow-md'
        ]
      }
    },
    {
      showShadow: true,
      color: 'danger',
      class: {
        cursor: [
          'shadow-lg shadow-danger/40 bg-danger text-danger-foreground',
          'shadow-md'
        ]
      }
    },
    {
      isCompact: true,
      variant: 'bordered',
      class: {
        item: '[&:not(:first-of-type)]:ms-[calc(theme(borderWidth.2)*-1)]'
      }
    },
    {
      disableCursorAnimation: true,
      color: 'default',
      class: {
        item: [
          'data-[active=true]:bg-default-400',
          'data-[active=true]:border-default-400',
          'data-[active=true]:text-default-foreground'
        ]
      }
    },
    {
      disableCursorAnimation: true,
      color: 'primary',
      class: {
        item: [
          'data-[active=true]:bg-primary',
          'data-[active=true]:border-primary',
          'data-[active=true]:text-primary-foreground'
        ]
      }
    },
    {
      disableCursorAnimation: true,
      color: 'secondary',
      class: {
        item: [
          'data-[active=true]:bg-secondary',
          'data-[active=true]:border-secondary',
          'data-[active=true]:text-secondary-foreground'
        ]
      }
    },
    {
      disableCursorAnimation: true,
      color: 'success',
      class: {
        item: [
          'data-[active=true]:bg-success',
          'data-[active=true]:border-success',
          'data-[active=true]:text-success-foreground'
        ]
      }
    },
    {
      disableCursorAnimation: true,
      color: 'warning',
      class: {
        item: [
          'data-[active=true]:bg-warning',
          'data-[active=true]:border-warning',
          'data-[active=true]:text-warning-foreground'
        ]
      }
    },
    {
      disableCursorAnimation: true,
      color: 'danger',
      class: {
        item: [
          'data-[active=true]:bg-danger',
          'data-[active=true]:border-danger',
          'data-[active=true]:text-danger-foreground'
        ]
      }
    },
    {
      disableCursorAnimation: true,
      showShadow: true,
      color: 'default',
      class: {
        item: [
          'data-[active=true]:shadow-md',
          'data-[active=true]:shadow-default/50'
        ]
      }
    },
    {
      disableCursorAnimation: true,
      showShadow: true,
      color: 'primary',
      class: {
        item: [
          'data-[active=true]:shadow-md',
          'data-[active=true]:shadow-primary/40'
        ]
      }
    },
    {
      disableCursorAnimation: true,
      showShadow: true,
      color: 'secondary',
      class: {
        item: [
          'data-[active=true]:shadow-md',
          'data-[active=true]:shadow-secondary/40'
        ]
      }
    },
    {
      disableCursorAnimation: true,
      showShadow: true,
      color: 'success',
      class: {
        item: [
          'data-[active=true]:shadow-md',
          'data-[active=true]:shadow-success/40'
        ]
      }
    },
    {
      disableCursorAnimation: true,
      showShadow: true,
      color: 'warning',
      class: {
        item: [
          'data-[active=true]:shadow-md',
          'data-[active=true]:shadow-warning/40'
        ]
      }
    },
    {
      disableCursorAnimation: true,
      showShadow: true,
      color: 'danger',
      class: {
        item: [
          'data-[active=true]:shadow-md',
          'data-[active=true]:shadow-danger/40'
        ]
      }
    }
  ],
  compoundSlots: [
    {
      slots: ['item', 'prev', 'next'],
      class: [
        'flex',
        'flex-wrap',
        'truncate',
        'box-border',
        'outline-hidden',
        'items-center',
        'justify-center',
        'text-default-foreground',
        'outline-hidden',
        'data-[focus-visible=true]:z-10',
        'data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-solid',
        'data-[focus-visible=true]:outline-focus',
        'data-[focus-visible=true]:outline-offset-2',
        'data-[disabled=true]:text-default-300',
        'data-[disabled=true]:pointer-events-none'
      ]
    },
    {
      slots: ['item', 'prev', 'next'],
      variant: ['flat', 'bordered', 'faded'],
      class: ['shadow-xs']
    },
    {
      slots: ['item', 'prev', 'next'],
      variant: 'flat',
      class: [
        'bg-default-100',
        '[&[data-hover=true]:not([data-active=true])]:bg-default-200',
        'active:bg-default-300'
      ]
    },
    {
      slots: ['item', 'prev', 'next'],
      variant: 'faded',
      class: [
        'bg-default-50',
        '[&[data-hover=true]:not([data-active=true])]:bg-default-100',
        'active:bg-default-200'
      ]
    },
    {
      slots: ['item', 'prev', 'next'],
      variant: 'light',
      class: [
        '[&[data-hover=true]:not([data-active=true])]:bg-default-100',
        'active:bg-default-200'
      ]
    },
    {
      slots: ['item', 'cursor', 'prev', 'next'],
      size: 'sm',
      class: 'min-w-8 w-8 h-8 text-xs'
    },
    {
      slots: ['item', 'cursor', 'prev', 'next'],
      size: 'md',
      class: 'min-w-9 w-9 h-9 text-sm'
    },
    {
      slots: ['item', 'cursor', 'prev', 'next'],
      size: 'lg',
      class: 'min-w-10 w-10 h-10 text-base'
    },
    {
      slots: ['wrapper', 'item', 'cursor', 'prev', 'next'],
      radius: 'none',
      class: 'rounded-none'
    },
    {
      slots: ['wrapper', 'item', 'cursor', 'prev', 'next'],
      radius: 'sm',
      class: 'rounded-(--heroui-radius-small)'
    },
    {
      slots: ['wrapper', 'item', 'cursor', 'prev', 'next'],
      radius: 'md',
      class: 'rounded-(--heroui-radius-medium)'
    },
    {
      slots: ['wrapper', 'item', 'cursor', 'prev', 'next'],
      radius: 'lg',
      class: 'rounded-(--heroui-radius-large)'
    },
    {
      slots: ['wrapper', 'item', 'cursor', 'prev', 'next'],
      radius: 'full',
      class: 'rounded-full'
    }
  ],
  defaultVariants: {
    variant: 'flat',
    color: 'primary',
    size: 'md',
    radius: 'md',
    isCompact: false,
    isDisabled: false,
    showShadow: false,
    disableCursorAnimation: false
  }
}

// rac 口味: react-aria-components 元素 (data-hovered / data-focused)
export const v2PaginationRac: V2SlotDef<V2PaginationSlot, V2PaginationProps> = {
  slots: {
    base: ['p-2.5', '-m-2.5', 'overflow-x-scroll', 'scrollbar-hide'],
    wrapper: [
      'flex',
      'flex-nowrap',
      'h-fit',
      'max-w-fit',
      'relative',
      'gap-1',
      'items-center',
      'overflow-visible'
    ],
    item: ['tap-highlight-transparent', 'select-none', 'touch-none'],
    prev: '',
    next: '',
    cursor: [
      'absolute',
      'flex',
      'overflow-visible',
      'items-center',
      'justify-center',
      'origin-center',
      'left-0',
      'select-none',
      'touch-none',
      'pointer-events-none',
      'z-20'
    ],
    forwardIcon: [
      'hidden',
      'group-hover:block',
      'group-data-[focus-visible=true]:block',
      'data-[before=true]:rotate-180'
    ],
    ellipsis: 'group-hover:hidden group-data-[focus-visible=true]:hidden',
    chevronNext: 'rotate-180'
  },
  variants: {
    variant: {
      bordered: {
        item: [
          'border-2',
          'border-default',
          'bg-transparent',
          'data-[hovered=true]:bg-default-100'
        ]
      },
      light: { item: 'bg-transparent' },
      flat: {},
      faded: { item: ['border-2', 'border-default'] }
    },
    color: {
      default: { cursor: 'bg-default text-default-foreground' },
      primary: { cursor: 'bg-primary text-primary-foreground' },
      secondary: { cursor: 'bg-secondary text-secondary-foreground' },
      success: { cursor: 'bg-success text-success-foreground' },
      warning: { cursor: 'bg-warning text-warning-foreground' },
      danger: { cursor: 'bg-danger text-danger-foreground' }
    },
    size: { sm: {}, md: {}, lg: {} },
    radius: { none: {}, sm: {}, md: {}, lg: {}, full: {} },
    isCompact: {
      true: {
        wrapper: 'gap-0 shadow-xs',
        item: [
          'shadow-none',
          'first-of-type:rounded-e-none',
          'last-of-type:rounded-s-none',
          '[&:not(:first-of-type):not(:last-of-type)]:rounded-none'
        ],
        prev: '!rounded-e-none',
        next: '!rounded-s-none'
      }
    },
    isDisabled: { true: { base: 'opacity-50 pointer-events-none' } },
    showShadow: { true: {} },
    disableCursorAnimation: { true: { cursor: 'hidden' } },
    disableAnimation: {
      true: { item: 'transition-none', cursor: 'transition-none' },
      false: {
        item: [
          'data-[pressed=true]:scale-[0.97]',
          'transition-transform-background'
        ],
        cursor: [
          'data-[moving=true]:transition-transform',
          '!data-[moving=true]:duration-300',
          'opacity-0',
          'data-[moving]:opacity-100'
        ]
      }
    }
  },
  compoundVariants: [
    {
      showShadow: true,
      color: 'default',
      class: {
        cursor: [
          'shadow-lg shadow-default/50 bg-default text-default-foreground',
          'shadow-md'
        ]
      }
    },
    {
      showShadow: true,
      color: 'primary',
      class: {
        cursor: [
          'shadow-lg shadow-primary/40 bg-primary text-primary-foreground',
          'shadow-md'
        ]
      }
    },
    {
      showShadow: true,
      color: 'secondary',
      class: {
        cursor: [
          'shadow-lg shadow-secondary/40 bg-secondary text-secondary-foreground',
          'shadow-md'
        ]
      }
    },
    {
      showShadow: true,
      color: 'success',
      class: {
        cursor: [
          'shadow-lg shadow-success/40 bg-success text-success-foreground',
          'shadow-md'
        ]
      }
    },
    {
      showShadow: true,
      color: 'warning',
      class: {
        cursor: [
          'shadow-lg shadow-warning/40 bg-warning text-warning-foreground',
          'shadow-md'
        ]
      }
    },
    {
      showShadow: true,
      color: 'danger',
      class: {
        cursor: [
          'shadow-lg shadow-danger/40 bg-danger text-danger-foreground',
          'shadow-md'
        ]
      }
    },
    {
      isCompact: true,
      variant: 'bordered',
      class: {
        item: '[&:not(:first-of-type)]:ms-[calc(theme(borderWidth.2)*-1)]'
      }
    },
    {
      disableCursorAnimation: true,
      color: 'default',
      class: {
        item: [
          'data-[active=true]:bg-default-400',
          'data-[active=true]:border-default-400',
          'data-[active=true]:text-default-foreground'
        ]
      }
    },
    {
      disableCursorAnimation: true,
      color: 'primary',
      class: {
        item: [
          'data-[active=true]:bg-primary',
          'data-[active=true]:border-primary',
          'data-[active=true]:text-primary-foreground'
        ]
      }
    },
    {
      disableCursorAnimation: true,
      color: 'secondary',
      class: {
        item: [
          'data-[active=true]:bg-secondary',
          'data-[active=true]:border-secondary',
          'data-[active=true]:text-secondary-foreground'
        ]
      }
    },
    {
      disableCursorAnimation: true,
      color: 'success',
      class: {
        item: [
          'data-[active=true]:bg-success',
          'data-[active=true]:border-success',
          'data-[active=true]:text-success-foreground'
        ]
      }
    },
    {
      disableCursorAnimation: true,
      color: 'warning',
      class: {
        item: [
          'data-[active=true]:bg-warning',
          'data-[active=true]:border-warning',
          'data-[active=true]:text-warning-foreground'
        ]
      }
    },
    {
      disableCursorAnimation: true,
      color: 'danger',
      class: {
        item: [
          'data-[active=true]:bg-danger',
          'data-[active=true]:border-danger',
          'data-[active=true]:text-danger-foreground'
        ]
      }
    },
    {
      disableCursorAnimation: true,
      showShadow: true,
      color: 'default',
      class: {
        item: [
          'data-[active=true]:shadow-md',
          'data-[active=true]:shadow-default/50'
        ]
      }
    },
    {
      disableCursorAnimation: true,
      showShadow: true,
      color: 'primary',
      class: {
        item: [
          'data-[active=true]:shadow-md',
          'data-[active=true]:shadow-primary/40'
        ]
      }
    },
    {
      disableCursorAnimation: true,
      showShadow: true,
      color: 'secondary',
      class: {
        item: [
          'data-[active=true]:shadow-md',
          'data-[active=true]:shadow-secondary/40'
        ]
      }
    },
    {
      disableCursorAnimation: true,
      showShadow: true,
      color: 'success',
      class: {
        item: [
          'data-[active=true]:shadow-md',
          'data-[active=true]:shadow-success/40'
        ]
      }
    },
    {
      disableCursorAnimation: true,
      showShadow: true,
      color: 'warning',
      class: {
        item: [
          'data-[active=true]:shadow-md',
          'data-[active=true]:shadow-warning/40'
        ]
      }
    },
    {
      disableCursorAnimation: true,
      showShadow: true,
      color: 'danger',
      class: {
        item: [
          'data-[active=true]:shadow-md',
          'data-[active=true]:shadow-danger/40'
        ]
      }
    }
  ],
  compoundSlots: [
    {
      slots: ['item', 'prev', 'next'],
      class: [
        'flex',
        'flex-wrap',
        'truncate',
        'box-border',
        'outline-hidden',
        'items-center',
        'justify-center',
        'text-default-foreground',
        'outline-hidden',
        'data-[focus-visible=true]:z-10',
        'data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-solid',
        'data-[focus-visible=true]:outline-focus',
        'data-[focus-visible=true]:outline-offset-2',
        'data-[disabled=true]:text-default-300',
        'data-[disabled=true]:pointer-events-none'
      ]
    },
    {
      slots: ['item', 'prev', 'next'],
      variant: ['flat', 'bordered', 'faded'],
      class: ['shadow-xs']
    },
    {
      slots: ['item', 'prev', 'next'],
      variant: 'flat',
      class: [
        'bg-default-100',
        '[&[data-hover=true]:not([data-active=true])]:bg-default-200',
        'active:bg-default-300'
      ]
    },
    {
      slots: ['item', 'prev', 'next'],
      variant: 'faded',
      class: [
        'bg-default-50',
        '[&[data-hover=true]:not([data-active=true])]:bg-default-100',
        'active:bg-default-200'
      ]
    },
    {
      slots: ['item', 'prev', 'next'],
      variant: 'light',
      class: [
        '[&[data-hover=true]:not([data-active=true])]:bg-default-100',
        'active:bg-default-200'
      ]
    },
    {
      slots: ['item', 'cursor', 'prev', 'next'],
      size: 'sm',
      class: 'min-w-8 w-8 h-8 text-xs'
    },
    {
      slots: ['item', 'cursor', 'prev', 'next'],
      size: 'md',
      class: 'min-w-9 w-9 h-9 text-sm'
    },
    {
      slots: ['item', 'cursor', 'prev', 'next'],
      size: 'lg',
      class: 'min-w-10 w-10 h-10 text-base'
    },
    {
      slots: ['wrapper', 'item', 'cursor', 'prev', 'next'],
      radius: 'none',
      class: 'rounded-none'
    },
    {
      slots: ['wrapper', 'item', 'cursor', 'prev', 'next'],
      radius: 'sm',
      class: 'rounded-(--heroui-radius-small)'
    },
    {
      slots: ['wrapper', 'item', 'cursor', 'prev', 'next'],
      radius: 'md',
      class: 'rounded-(--heroui-radius-medium)'
    },
    {
      slots: ['wrapper', 'item', 'cursor', 'prev', 'next'],
      radius: 'lg',
      class: 'rounded-(--heroui-radius-large)'
    },
    {
      slots: ['wrapper', 'item', 'cursor', 'prev', 'next'],
      radius: 'full',
      class: 'rounded-full'
    }
  ],
  defaultVariants: {
    variant: 'flat',
    color: 'primary',
    size: 'md',
    radius: 'md',
    isCompact: false,
    isDisabled: false,
    showShadow: false,
    disableCursorAnimation: false
  }
}
