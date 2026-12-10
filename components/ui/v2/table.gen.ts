// 生成文件, 不要手改: 由 B1 生成器 (gen-v2-tables.mjs, 不在仓库里) 从 @heroui/theme 2.4.19 的
// tv() 定义 (table) 冻结而来; 主题包还装着的期间, 与上游逐字一致由
// components/ui/v2/__tests__/tables.test.ts 核对, 之后冻结不变。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2TableSlot =
  | 'base'
  | 'wrapper'
  | 'table'
  | 'thead'
  | 'tbody'
  | 'tr'
  | 'th'
  | 'td'
  | 'tfoot'
  | 'sortIcon'
  | 'emptyWrapper'
  | 'loadingWrapper'

export type V2TableProps = {
  color?:
    | 'default'
    | 'primary'
    | 'secondary'
    | 'success'
    | 'warning'
    | 'danger'
    | null
  layout?: 'auto' | 'fixed' | null
  shadow?: 'none' | 'sm' | 'md' | 'lg' | null
  hideHeader?: boolean | null
  isStriped?: boolean | null
  isCompact?: boolean | null
  isHeaderSticky?: boolean | null
  isSelectable?: boolean | null
  isMultiSelectable?: boolean | null
  radius?: 'none' | 'sm' | 'md' | 'lg' | null
  fullWidth?: boolean | null
  align?: 'start' | 'center' | 'end' | null
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Table: V2SlotDef<V2TableSlot, V2TableProps> = {
  slots: {
    base: 'flex flex-col relative gap-4',
    wrapper: [
      'p-4',
      'z-0',
      'flex',
      'flex-col',
      'relative',
      'justify-between',
      'gap-4',
      'shadow-(--heroui-box-shadow-small)',
      'bg-content1',
      'overflow-auto'
    ],
    table: 'min-w-full h-auto',
    thead: '[&>tr]:first:rounded-lg',
    tbody: 'after:block',
    tr: [
      'group/tr',
      'outline-hidden',
      'outline-hidden',
      'data-[focus-visible=true]:z-10',
      'data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-solid',
      'data-[focus-visible=true]:outline-focus',
      'data-[focus-visible=true]:outline-offset-2'
    ],
    th: [
      'group/th',
      'px-3',
      'h-10',
      'text-start',
      'align-middle',
      'bg-default-100',
      'whitespace-nowrap',
      'text-foreground-500',
      'text-xs',
      'font-semibold',
      'first:rounded-s-lg',
      'last:rounded-e-lg',
      'outline-hidden',
      'data-[sortable=true]:cursor-pointer',
      'data-[hover=true]:text-foreground-400',
      'outline-hidden',
      'data-[focus-visible=true]:z-10',
      'data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-solid',
      'data-[focus-visible=true]:outline-focus',
      'data-[focus-visible=true]:outline-offset-2'
    ],
    td: [
      'py-2',
      'px-3',
      'relative',
      'align-middle',
      'whitespace-normal',
      'text-sm',
      'font-normal',
      'outline-hidden',
      '[&>*]:z-1',
      '[&>*]:relative',
      'outline-hidden',
      'data-[focus-visible=true]:z-10',
      'data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-solid',
      'data-[focus-visible=true]:outline-focus',
      'data-[focus-visible=true]:outline-offset-2',
      'before:pointer-events-none',
      "before:content-['']",
      'before:absolute',
      'before:z-0',
      'before:inset-0',
      'before:opacity-0',
      'data-[selected=true]:before:opacity-100',
      'group-data-[disabled=true]/tr:text-foreground-300',
      'group-data-[disabled=true]/tr:cursor-not-allowed'
    ],
    tfoot: '',
    sortIcon: [
      'ms-2',
      'mb-px',
      'opacity-0',
      'text-inherit',
      'inline-block',
      'transition-transform-opacity',
      'data-[visible=true]:opacity-100',
      'group-data-[hover=true]/th:opacity-100',
      'data-[direction=ascending]:rotate-180'
    ],
    emptyWrapper: 'text-foreground-400 align-middle text-center h-40',
    loadingWrapper: 'absolute inset-0 flex items-center justify-center'
  },
  variants: {
    color: {
      default: {
        td: 'before:bg-default/60 data-[selected=true]:text-default-foreground'
      },
      primary: { td: 'before:bg-primary/20 data-[selected=true]:text-primary' },
      secondary: {
        td: 'before:bg-secondary/20 data-[selected=true]:text-secondary'
      },
      success: {
        td: 'before:bg-success/20 data-[selected=true]:text-success-600 dark:data-[selected=true]:text-success'
      },
      warning: {
        td: 'before:bg-warning/20 data-[selected=true]:text-warning-600 dark:data-[selected=true]:text-warning'
      },
      danger: {
        td: 'before:bg-danger/20 data-[selected=true]:text-danger dark:data-[selected=true]:text-danger-500'
      }
    },
    layout: { auto: { table: 'table-auto' }, fixed: { table: 'table-fixed' } },
    shadow: {
      none: { wrapper: 'shadow-none' },
      sm: { wrapper: 'shadow-(--heroui-box-shadow-small)' },
      md: { wrapper: 'shadow-(--heroui-box-shadow-medium)' },
      lg: { wrapper: 'shadow-(--heroui-box-shadow-large)' }
    },
    hideHeader: { true: { thead: 'hidden' } },
    isStriped: {
      true: {
        td: [
          'group-data-[odd=true]/tr:before:bg-default-100',
          'group-data-[odd=true]/tr:before:opacity-100',
          'group-data-[odd=true]/tr:before:-z-10'
        ]
      }
    },
    isCompact: { true: { td: 'py-1' }, false: {} },
    isHeaderSticky: {
      true: {
        thead:
          'sticky top-0 z-20 [&>tr]:first:shadow-(--heroui-box-shadow-small)'
      }
    },
    isSelectable: {
      true: {
        tr: 'cursor-default',
        td: [
          'group-aria-[selected=false]/tr:group-data-[hover=true]/tr:before:bg-default-100',
          'group-aria-[selected=false]/tr:group-data-[hover=true]/tr:before:opacity-70'
        ]
      }
    },
    isMultiSelectable: {
      true: {
        td: [
          'group-data-[first=true]/tr:first:before:rounded-ss-lg',
          'group-data-[first=true]/tr:last:before:rounded-se-lg',
          'group-data-[middle=true]/tr:before:rounded-none',
          'group-data-[last=true]/tr:first:before:rounded-es-lg',
          'group-data-[last=true]/tr:last:before:rounded-ee-lg'
        ]
      },
      false: { td: ['first:before:rounded-s-lg', 'last:before:rounded-e-lg'] }
    },
    radius: {
      none: {
        wrapper: 'rounded-none',
        th: [
          'first:rounded-s-none',
          'first:before:rounded-s-none',
          'last:rounded-e-none',
          'last:before:rounded-e-none'
        ],
        td: [
          'first:before:rounded-s-none',
          'last:before:rounded-e-none',
          'group-data-[first=true]/tr:first:before:rounded-ss-none',
          'group-data-[first=true]/tr:last:before:rounded-se-none',
          'group-data-[last=true]/tr:first:before:rounded-es-none',
          'group-data-[last=true]/tr:last:before:rounded-ee-none'
        ]
      },
      sm: { wrapper: 'rounded-(--heroui-radius-small)' },
      md: { wrapper: 'rounded-(--heroui-radius-medium)' },
      lg: { wrapper: 'rounded-(--heroui-radius-large)' }
    },
    fullWidth: { true: { base: 'w-full', wrapper: 'w-full', table: 'w-full' } },
    align: {
      start: { th: 'text-start', td: 'text-start' },
      center: { th: 'text-center', td: 'text-center' },
      end: { th: 'text-end', td: 'text-end' }
    }
  },
  compoundVariants: [
    {
      isStriped: true,
      color: 'default',
      class: {
        td: 'group-data-[odd=true]/tr:data-[selected=true]/tr:before:bg-default/60'
      }
    },
    {
      isStriped: true,
      color: 'primary',
      class: {
        td: 'group-data-[odd=true]/tr:data-[selected=true]/tr:before:bg-primary/20'
      }
    },
    {
      isStriped: true,
      color: 'secondary',
      class: {
        td: 'group-data-[odd=true]/tr:data-[selected=true]/tr:before:bg-secondary/20'
      }
    },
    {
      isStriped: true,
      color: 'success',
      class: {
        td: 'group-data-[odd=true]/tr:data-[selected=true]/tr:before:bg-success/20'
      }
    },
    {
      isStriped: true,
      color: 'warning',
      class: {
        td: 'group-data-[odd=true]/tr:data-[selected=true]/tr:before:bg-warning/20'
      }
    },
    {
      isStriped: true,
      color: 'danger',
      class: {
        td: 'group-data-[odd=true]/tr:data-[selected=true]/tr:before:bg-danger/20'
      }
    }
  ],
  defaultVariants: {
    layout: 'auto',
    shadow: 'sm',
    radius: 'lg',
    color: 'default',
    isCompact: false,
    hideHeader: false,
    isStriped: false,
    fullWidth: true,
    align: 'start'
  }
}

// rac 口味: react-aria-components 元素 (data-hovered / data-focused)
export const v2TableRac: V2SlotDef<V2TableSlot, V2TableProps> = {
  slots: {
    base: 'flex flex-col relative gap-4',
    wrapper: [
      'p-4',
      'z-0',
      'flex',
      'flex-col',
      'relative',
      'justify-between',
      'gap-4',
      'shadow-(--heroui-box-shadow-small)',
      'bg-content1',
      'overflow-auto'
    ],
    table: 'min-w-full h-auto',
    thead: '[&>tr]:first:rounded-lg',
    tbody: 'after:block',
    tr: [
      'group/tr',
      'outline-hidden',
      'outline-hidden',
      'data-[focus-visible=true]:z-10',
      'data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-solid',
      'data-[focus-visible=true]:outline-focus',
      'data-[focus-visible=true]:outline-offset-2'
    ],
    th: [
      'group/th',
      'px-3',
      'h-10',
      'text-start',
      'align-middle',
      'bg-default-100',
      'whitespace-nowrap',
      'text-foreground-500',
      'text-xs',
      'font-semibold',
      'first:rounded-s-lg',
      'last:rounded-e-lg',
      'outline-hidden',
      'data-[sortable=true]:cursor-pointer',
      'data-[hovered=true]:text-foreground-400',
      'outline-hidden',
      'data-[focus-visible=true]:z-10',
      'data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-solid',
      'data-[focus-visible=true]:outline-focus',
      'data-[focus-visible=true]:outline-offset-2'
    ],
    td: [
      'py-2',
      'px-3',
      'relative',
      'align-middle',
      'whitespace-normal',
      'text-sm',
      'font-normal',
      'outline-hidden',
      '[&>*]:z-1',
      '[&>*]:relative',
      'outline-hidden',
      'data-[focus-visible=true]:z-10',
      'data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-solid',
      'data-[focus-visible=true]:outline-focus',
      'data-[focus-visible=true]:outline-offset-2',
      'before:pointer-events-none',
      "before:content-['']",
      'before:absolute',
      'before:z-0',
      'before:inset-0',
      'before:opacity-0',
      'data-[selected=true]:before:opacity-100',
      'group-data-[disabled=true]/tr:text-foreground-300',
      'group-data-[disabled=true]/tr:cursor-not-allowed'
    ],
    tfoot: '',
    sortIcon: [
      'ms-2',
      'mb-px',
      'opacity-0',
      'text-inherit',
      'inline-block',
      'transition-transform-opacity',
      'data-[visible=true]:opacity-100',
      'group-data-[hover=true]/th:opacity-100',
      'data-[direction=ascending]:rotate-180'
    ],
    emptyWrapper: 'text-foreground-400 align-middle text-center h-40',
    loadingWrapper: 'absolute inset-0 flex items-center justify-center'
  },
  variants: {
    color: {
      default: {
        td: 'before:bg-default/60 data-[selected=true]:text-default-foreground'
      },
      primary: { td: 'before:bg-primary/20 data-[selected=true]:text-primary' },
      secondary: {
        td: 'before:bg-secondary/20 data-[selected=true]:text-secondary'
      },
      success: {
        td: 'before:bg-success/20 data-[selected=true]:text-success-600 dark:data-[selected=true]:text-success'
      },
      warning: {
        td: 'before:bg-warning/20 data-[selected=true]:text-warning-600 dark:data-[selected=true]:text-warning'
      },
      danger: {
        td: 'before:bg-danger/20 data-[selected=true]:text-danger dark:data-[selected=true]:text-danger-500'
      }
    },
    layout: { auto: { table: 'table-auto' }, fixed: { table: 'table-fixed' } },
    shadow: {
      none: { wrapper: 'shadow-none' },
      sm: { wrapper: 'shadow-(--heroui-box-shadow-small)' },
      md: { wrapper: 'shadow-(--heroui-box-shadow-medium)' },
      lg: { wrapper: 'shadow-(--heroui-box-shadow-large)' }
    },
    hideHeader: { true: { thead: 'hidden' } },
    isStriped: {
      true: {
        td: [
          'group-data-[odd=true]/tr:before:bg-default-100',
          'group-data-[odd=true]/tr:before:opacity-100',
          'group-data-[odd=true]/tr:before:-z-10'
        ]
      }
    },
    isCompact: { true: { td: 'py-1' }, false: {} },
    isHeaderSticky: {
      true: {
        thead:
          'sticky top-0 z-20 [&>tr]:first:shadow-(--heroui-box-shadow-small)'
      }
    },
    isSelectable: {
      true: {
        tr: 'cursor-default',
        td: [
          'group-aria-[selected=false]/tr:group-data-[hover=true]/tr:before:bg-default-100',
          'group-aria-[selected=false]/tr:group-data-[hover=true]/tr:before:opacity-70'
        ]
      }
    },
    isMultiSelectable: {
      true: {
        td: [
          'group-data-[first=true]/tr:first:before:rounded-ss-lg',
          'group-data-[first=true]/tr:last:before:rounded-se-lg',
          'group-data-[middle=true]/tr:before:rounded-none',
          'group-data-[last=true]/tr:first:before:rounded-es-lg',
          'group-data-[last=true]/tr:last:before:rounded-ee-lg'
        ]
      },
      false: { td: ['first:before:rounded-s-lg', 'last:before:rounded-e-lg'] }
    },
    radius: {
      none: {
        wrapper: 'rounded-none',
        th: [
          'first:rounded-s-none',
          'first:before:rounded-s-none',
          'last:rounded-e-none',
          'last:before:rounded-e-none'
        ],
        td: [
          'first:before:rounded-s-none',
          'last:before:rounded-e-none',
          'group-data-[first=true]/tr:first:before:rounded-ss-none',
          'group-data-[first=true]/tr:last:before:rounded-se-none',
          'group-data-[last=true]/tr:first:before:rounded-es-none',
          'group-data-[last=true]/tr:last:before:rounded-ee-none'
        ]
      },
      sm: { wrapper: 'rounded-(--heroui-radius-small)' },
      md: { wrapper: 'rounded-(--heroui-radius-medium)' },
      lg: { wrapper: 'rounded-(--heroui-radius-large)' }
    },
    fullWidth: { true: { base: 'w-full', wrapper: 'w-full', table: 'w-full' } },
    align: {
      start: { th: 'text-start', td: 'text-start' },
      center: { th: 'text-center', td: 'text-center' },
      end: { th: 'text-end', td: 'text-end' }
    }
  },
  compoundVariants: [
    {
      isStriped: true,
      color: 'default',
      class: {
        td: 'group-data-[odd=true]/tr:data-[selected=true]/tr:before:bg-default/60'
      }
    },
    {
      isStriped: true,
      color: 'primary',
      class: {
        td: 'group-data-[odd=true]/tr:data-[selected=true]/tr:before:bg-primary/20'
      }
    },
    {
      isStriped: true,
      color: 'secondary',
      class: {
        td: 'group-data-[odd=true]/tr:data-[selected=true]/tr:before:bg-secondary/20'
      }
    },
    {
      isStriped: true,
      color: 'success',
      class: {
        td: 'group-data-[odd=true]/tr:data-[selected=true]/tr:before:bg-success/20'
      }
    },
    {
      isStriped: true,
      color: 'warning',
      class: {
        td: 'group-data-[odd=true]/tr:data-[selected=true]/tr:before:bg-warning/20'
      }
    },
    {
      isStriped: true,
      color: 'danger',
      class: {
        td: 'group-data-[odd=true]/tr:data-[selected=true]/tr:before:bg-danger/20'
      }
    }
  ],
  defaultVariants: {
    layout: 'auto',
    shadow: 'sm',
    radius: 'lg',
    color: 'default',
    isCompact: false,
    hideHeader: false,
    isStriped: false,
    fullWidth: true,
    align: 'start'
  }
}
