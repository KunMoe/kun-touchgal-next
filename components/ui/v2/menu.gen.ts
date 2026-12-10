// 生成文件, 不要手改: 由 B1 生成器 (gen-v2-tables.mjs, 不在仓库里) 从 @heroui/theme 2.4.19 的
// tv() 定义 (menu、menuItem、menuSection) 冻结而来; 主题包还装着的期间, 与上游逐字一致由
// components/ui/v2/__tests__/tables.test.ts 核对, 之后冻结不变。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2MenuSlot = 'base' | 'list' | 'emptyContent'

export type V2MenuProps = Record<string, never>

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Menu: V2SlotDef<V2MenuSlot, V2MenuProps> = {
  slots: {
    base: 'w-full relative flex flex-col gap-1 p-1 overflow-clip',
    list: 'w-full flex flex-col gap-0.5 outline-hidden',
    emptyContent: [
      'h-10',
      'px-2',
      'py-1.5',
      'w-full',
      'h-full',
      'text-foreground-400',
      'text-start'
    ]
  },
  variants: {}
}

// rac 口味: react-aria-components 元素 (data-hovered / data-focused); 这张表里没有要改写的前缀, 与 v2Menu 相同
export const v2MenuRac = v2Menu

export type V2MenuItemSlot =
  'base' | 'wrapper' | 'title' | 'description' | 'selectedIcon' | 'shortcut'

export type V2MenuItemProps = {
  variant?: 'solid' | 'bordered' | 'light' | 'faded' | 'flat' | 'shadow' | null
  color?:
    | 'default'
    | 'primary'
    | 'secondary'
    | 'success'
    | 'warning'
    | 'danger'
    | null
  showDivider?: boolean | null
  isDisabled?: boolean | null
  disableAnimation?: boolean | null
  hasTitleTextChild?: boolean | null
  hasDescriptionTextChild?: boolean | null
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2MenuItem: V2SlotDef<V2MenuItemSlot, V2MenuItemProps> = {
  slots: {
    base: [
      'flex',
      'group',
      'gap-2',
      'items-center',
      'justify-between',
      'relative',
      'px-2',
      'py-1.5',
      'w-full',
      'h-full',
      'box-border',
      'rounded-(--heroui-radius-small)',
      'subpixel-antialiased',
      'outline-hidden',
      'cursor-pointer',
      'tap-highlight-transparent',
      'outline-hidden',
      'data-[focus-visible=true]:z-10',
      'data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-solid',
      'data-[focus-visible=true]:outline-focus',
      'data-[focus-visible=true]:outline-offset-2',
      'data-[focus-visible=true]:dark:ring-offset-background-content1'
    ],
    wrapper: 'w-full flex flex-col items-start justify-center',
    title: 'flex-1 text-sm font-normal',
    description: [
      'w-full',
      'text-xs',
      'text-foreground-500',
      'group-hover:text-current'
    ],
    selectedIcon: ['text-inherit', 'w-3', 'h-3', 'shrink-0'],
    shortcut: [
      'px-1',
      'py-0.5',
      'rounded-sm',
      'font-sans',
      'text-foreground-500',
      'text-xs',
      'border',
      'border-default-300',
      'group-hover:border-current'
    ]
  },
  variants: {
    variant: {
      solid: { base: '' },
      bordered: { base: 'border-2 border-transparent bg-transparent' },
      light: { base: 'bg-transparent' },
      faded: {
        base: [
          'border border-transparent hover:border-default data-[hover=true]:bg-default-100',
          'data-[selectable=true]:focus:border-default data-[selectable=true]:focus:bg-default-100'
        ]
      },
      flat: { base: '' },
      shadow: { base: 'data-[hover=true]:shadow-lg' }
    },
    color: {
      default: {},
      primary: {},
      secondary: {},
      success: {},
      warning: {},
      danger: {}
    },
    showDivider: {
      true: {
        base: [
          'mb-1.5',
          "after:content-['']",
          'after:absolute',
          'after:-bottom-1',
          'after:left-0',
          'after:right-0',
          'after:h-px',
          'after:bg-divider'
        ]
      },
      false: {}
    },
    isDisabled: { true: { base: 'opacity-50 pointer-events-none' } },
    disableAnimation: {
      true: {},
      false: { base: 'data-[hover=true]:transition-colors' }
    },
    hasTitleTextChild: { true: { title: 'truncate' } },
    hasDescriptionTextChild: { true: { description: 'truncate' } }
  },
  compoundVariants: [
    {
      variant: 'solid',
      color: 'default',
      class: {
        base: [
          'data-[hover=true]:bg-default',
          'data-[hover=true]:text-default-foreground',
          'data-[selectable=true]:focus:bg-default',
          'data-[selectable=true]:focus:text-default-foreground'
        ]
      }
    },
    {
      variant: 'solid',
      color: 'primary',
      class: {
        base: [
          'data-[hover=true]:bg-primary data-[hover=true]:text-primary-foreground',
          'data-[selectable=true]:focus:bg-primary data-[selectable=true]:focus:text-primary-foreground'
        ]
      }
    },
    {
      variant: 'solid',
      color: 'secondary',
      class: {
        base: [
          'data-[hover=true]:bg-secondary data-[hover=true]:text-secondary-foreground',
          'data-[selectable=true]:focus:bg-secondary data-[selectable=true]:focus:text-secondary-foreground'
        ]
      }
    },
    {
      variant: 'solid',
      color: 'success',
      class: {
        base: [
          'data-[hover=true]:bg-success data-[hover=true]:text-success-foreground',
          'data-[selectable=true]:focus:bg-success data-[selectable=true]:focus:text-success-foreground'
        ]
      }
    },
    {
      variant: 'solid',
      color: 'warning',
      class: {
        base: [
          'data-[hover=true]:bg-warning data-[hover=true]:text-warning-foreground',
          'data-[selectable=true]:focus:bg-warning data-[selectable=true]:focus:text-warning-foreground'
        ]
      }
    },
    {
      variant: 'solid',
      color: 'danger',
      class: {
        base: [
          'data-[hover=true]:bg-danger data-[hover=true]:text-danger-foreground',
          'data-[selectable=true]:focus:bg-danger data-[selectable=true]:focus:text-danger-foreground'
        ]
      }
    },
    {
      variant: 'shadow',
      color: 'default',
      class: {
        base: [
          'data-[hover=true]:shadow-default/50 data-[hover=true]:bg-default data-[hover=true]:text-default-foreground',
          'data-[selectable=true]:focus:shadow-default/50 data-[selectable=true]:focus:bg-default data-[selectable=true]:focus:text-default-foreground'
        ]
      }
    },
    {
      variant: 'shadow',
      color: 'primary',
      class: {
        base: [
          'data-[hover=true]:shadow-primary/30 data-[hover=true]:bg-primary data-[hover=true]:text-primary-foreground',
          'data-[selectable=true]:focus:shadow-primary/30 data-[selectable=true]:focus:bg-primary data-[selectable=true]:focus:text-primary-foreground'
        ]
      }
    },
    {
      variant: 'shadow',
      color: 'secondary',
      class: {
        base: [
          'data-[hover=true]:shadow-secondary/30 data-[hover=true]:bg-secondary data-[hover=true]:text-secondary-foreground',
          'data-[selectable=true]:focus:shadow-secondary/30 data-[selectable=true]:focus:bg-secondary data-[selectable=true]:focus:text-secondary-foreground'
        ]
      }
    },
    {
      variant: 'shadow',
      color: 'success',
      class: {
        base: [
          'data-[hover=true]:shadow-success/30 data-[hover=true]:bg-success data-[hover=true]:text-success-foreground',
          'data-[selectable=true]:focus:shadow-success/30 data-[selectable=true]:focus:bg-success data-[selectable=true]:focus:text-success-foreground'
        ]
      }
    },
    {
      variant: 'shadow',
      color: 'warning',
      class: {
        base: [
          'data-[hover=true]:shadow-warning/30 data-[hover=true]:bg-warning data-[hover=true]:text-warning-foreground',
          'data-[selectable=true]:focus:shadow-warning/30 data-[selectable=true]:focus:bg-warning data-[selectable=true]:focus:text-warning-foreground'
        ]
      }
    },
    {
      variant: 'shadow',
      color: 'danger',
      class: {
        base: [
          'data-[hover=true]:shadow-danger/30 data-[hover=true]:bg-danger data-[hover=true]:text-danger-foreground',
          'data-[selectable=true]:focus:shadow-danger/30 data-[selectable=true]:focus:bg-danger data-[selectable=true]:focus:text-danger-foreground'
        ]
      }
    },
    {
      variant: 'bordered',
      color: 'default',
      class: {
        base: [
          'data-[hover=true]:border-default',
          'data-[selectable=true]:focus:border-default'
        ]
      }
    },
    {
      variant: 'bordered',
      color: 'primary',
      class: {
        base: [
          'data-[hover=true]:border-primary data-[hover=true]:text-primary',
          'data-[selectable=true]:focus:border-primary data-[selectable=true]:focus:text-primary'
        ]
      }
    },
    {
      variant: 'bordered',
      color: 'secondary',
      class: {
        base: [
          'data-[hover=true]:border-secondary data-[hover=true]:text-secondary',
          'data-[selectable=true]:focus:border-secondary data-[selectable=true]:focus:text-secondary'
        ]
      }
    },
    {
      variant: 'bordered',
      color: 'success',
      class: {
        base: [
          'data-[hover=true]:border-success data-[hover=true]:text-success',
          'data-[selectable=true]:focus:border-success data-[selectable=true]:focus:text-success'
        ]
      }
    },
    {
      variant: 'bordered',
      color: 'warning',
      class: {
        base: [
          'data-[hover=true]:border-warning data-[hover=true]:text-warning',
          'data-[selectable=true]:focus:border-warning data-[selectable=true]:focus:text-warning'
        ]
      }
    },
    {
      variant: 'bordered',
      color: 'danger',
      class: {
        base: [
          'data-[hover=true]:border-danger data-[hover=true]:text-danger',
          'data-[selectable=true]:focus:border-danger data-[selectable=true]:focus:text-danger'
        ]
      }
    },
    {
      variant: 'flat',
      color: 'default',
      class: {
        base: [
          'data-[hover=true]:bg-default/40',
          'data-[hover=true]:text-default-foreground',
          'data-[selectable=true]:focus:bg-default/40',
          'data-[selectable=true]:focus:text-default-foreground'
        ]
      }
    },
    {
      variant: 'flat',
      color: 'primary',
      class: {
        base: [
          'data-[hover=true]:bg-primary/20 data-[hover=true]:text-primary',
          'data-[selectable=true]:focus:bg-primary/20 data-[selectable=true]:focus:text-primary'
        ]
      }
    },
    {
      variant: 'flat',
      color: 'secondary',
      class: {
        base: [
          'data-[hover=true]:bg-secondary/20 data-[hover=true]:text-secondary',
          'data-[selectable=true]:focus:bg-secondary/20 data-[selectable=true]:focus:text-secondary'
        ]
      }
    },
    {
      variant: 'flat',
      color: 'success',
      class: {
        base: [
          'data-[hover=true]:bg-success/20 data-[hover=true]:text-success',
          'data-[selectable=true]:focus:bg-success/20 data-[selectable=true]:focus:text-success'
        ]
      }
    },
    {
      variant: 'flat',
      color: 'warning',
      class: {
        base: [
          'data-[hover=true]:bg-warning/20 data-[hover=true]:text-warning',
          'data-[selectable=true]:focus:bg-warning/20 data-[selectable=true]:focus:text-warning'
        ]
      }
    },
    {
      variant: 'flat',
      color: 'danger',
      class: {
        base: [
          'data-[hover=true]:bg-danger/20 data-[hover=true]:text-danger',
          'data-[selectable=true]:focus:bg-danger/20 data-[selectable=true]:focus:text-danger'
        ]
      }
    },
    {
      variant: 'faded',
      color: 'default',
      class: {
        base: [
          'data-[hover=true]:text-default-foreground',
          'data-[selectable=true]:focus:text-default-foreground'
        ]
      }
    },
    {
      variant: 'faded',
      color: 'primary',
      class: {
        base: [
          'data-[hover=true]:text-primary',
          'data-[selectable=true]:focus:text-primary'
        ]
      }
    },
    {
      variant: 'faded',
      color: 'secondary',
      class: {
        base: [
          'data-[hover=true]:text-secondary',
          'data-[selectable=true]:focus:text-secondary'
        ]
      }
    },
    {
      variant: 'faded',
      color: 'success',
      class: {
        base: [
          'data-[hover=true]:text-success',
          'data-[selectable=true]:focus:text-success'
        ]
      }
    },
    {
      variant: 'faded',
      color: 'warning',
      class: {
        base: [
          'data-[hover=true]:text-warning',
          'data-[selectable=true]:focus:text-warning'
        ]
      }
    },
    {
      variant: 'faded',
      color: 'danger',
      class: {
        base: [
          'data-[hover=true]:text-danger',
          'data-[selectable=true]:focus:text-danger'
        ]
      }
    },
    {
      variant: 'light',
      color: 'default',
      class: {
        base: [
          'data-[hover=true]:text-default-500',
          'data-[selectable=true]:focus:text-default-500'
        ]
      }
    },
    {
      variant: 'light',
      color: 'primary',
      class: {
        base: [
          'data-[hover=true]:text-primary',
          'data-[selectable=true]:focus:text-primary'
        ]
      }
    },
    {
      variant: 'light',
      color: 'secondary',
      class: {
        base: [
          'data-[hover=true]:text-secondary',
          'data-[selectable=true]:focus:text-secondary'
        ]
      }
    },
    {
      variant: 'light',
      color: 'success',
      class: {
        base: [
          'data-[hover=true]:text-success',
          'data-[selectable=true]:focus:text-success'
        ]
      }
    },
    {
      variant: 'light',
      color: 'warning',
      class: {
        base: [
          'data-[hover=true]:text-warning',
          'data-[selectable=true]:focus:text-warning'
        ]
      }
    },
    {
      variant: 'light',
      color: 'danger',
      class: {
        base: [
          'data-[hover=true]:text-danger',
          'data-[selectable=true]:focus:text-danger'
        ]
      }
    }
  ],
  defaultVariants: { variant: 'solid', color: 'default', showDivider: false }
}

// rac 口味: react-aria-components 元素 (data-hovered / data-focused)
export const v2MenuItemRac: V2SlotDef<V2MenuItemSlot, V2MenuItemProps> = {
  slots: {
    base: [
      'flex',
      'group',
      'gap-2',
      'items-center',
      'justify-between',
      'relative',
      'px-2',
      'py-1.5',
      'w-full',
      'h-full',
      'box-border',
      'rounded-(--heroui-radius-small)',
      'subpixel-antialiased',
      'outline-hidden',
      'cursor-pointer',
      'tap-highlight-transparent',
      'outline-hidden',
      'data-[focus-visible=true]:z-10',
      'data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-solid',
      'data-[focus-visible=true]:outline-focus',
      'data-[focus-visible=true]:outline-offset-2',
      'data-[focus-visible=true]:dark:ring-offset-background-content1'
    ],
    wrapper: 'w-full flex flex-col items-start justify-center',
    title: 'flex-1 text-sm font-normal',
    description: [
      'w-full',
      'text-xs',
      'text-foreground-500',
      'group-hover:text-current'
    ],
    selectedIcon: ['text-inherit', 'w-3', 'h-3', 'shrink-0'],
    shortcut: [
      'px-1',
      'py-0.5',
      'rounded-sm',
      'font-sans',
      'text-foreground-500',
      'text-xs',
      'border',
      'border-default-300',
      'group-hover:border-current'
    ]
  },
  variants: {
    variant: {
      solid: { base: '' },
      bordered: { base: 'border-2 border-transparent bg-transparent' },
      light: { base: 'bg-transparent' },
      faded: {
        base: [
          'border border-transparent hover:border-default data-[hovered=true]:bg-default-100',
          'data-[selectable=true]:focus:border-default data-[selectable=true]:focus:bg-default-100'
        ]
      },
      flat: { base: '' },
      shadow: { base: 'data-[hovered=true]:shadow-lg' }
    },
    color: {
      default: {},
      primary: {},
      secondary: {},
      success: {},
      warning: {},
      danger: {}
    },
    showDivider: {
      true: {
        base: [
          'mb-1.5',
          "after:content-['']",
          'after:absolute',
          'after:-bottom-1',
          'after:left-0',
          'after:right-0',
          'after:h-px',
          'after:bg-divider'
        ]
      },
      false: {}
    },
    isDisabled: { true: { base: 'opacity-50 pointer-events-none' } },
    disableAnimation: {
      true: {},
      false: { base: 'data-[hovered=true]:transition-colors' }
    },
    hasTitleTextChild: { true: { title: 'truncate' } },
    hasDescriptionTextChild: { true: { description: 'truncate' } }
  },
  compoundVariants: [
    {
      variant: 'solid',
      color: 'default',
      class: {
        base: [
          'data-[hovered=true]:bg-default',
          'data-[hovered=true]:text-default-foreground',
          'data-[selectable=true]:focus:bg-default',
          'data-[selectable=true]:focus:text-default-foreground'
        ]
      }
    },
    {
      variant: 'solid',
      color: 'primary',
      class: {
        base: [
          'data-[hovered=true]:bg-primary data-[hovered=true]:text-primary-foreground',
          'data-[selectable=true]:focus:bg-primary data-[selectable=true]:focus:text-primary-foreground'
        ]
      }
    },
    {
      variant: 'solid',
      color: 'secondary',
      class: {
        base: [
          'data-[hovered=true]:bg-secondary data-[hovered=true]:text-secondary-foreground',
          'data-[selectable=true]:focus:bg-secondary data-[selectable=true]:focus:text-secondary-foreground'
        ]
      }
    },
    {
      variant: 'solid',
      color: 'success',
      class: {
        base: [
          'data-[hovered=true]:bg-success data-[hovered=true]:text-success-foreground',
          'data-[selectable=true]:focus:bg-success data-[selectable=true]:focus:text-success-foreground'
        ]
      }
    },
    {
      variant: 'solid',
      color: 'warning',
      class: {
        base: [
          'data-[hovered=true]:bg-warning data-[hovered=true]:text-warning-foreground',
          'data-[selectable=true]:focus:bg-warning data-[selectable=true]:focus:text-warning-foreground'
        ]
      }
    },
    {
      variant: 'solid',
      color: 'danger',
      class: {
        base: [
          'data-[hovered=true]:bg-danger data-[hovered=true]:text-danger-foreground',
          'data-[selectable=true]:focus:bg-danger data-[selectable=true]:focus:text-danger-foreground'
        ]
      }
    },
    {
      variant: 'shadow',
      color: 'default',
      class: {
        base: [
          'data-[hovered=true]:shadow-default/50 data-[hovered=true]:bg-default data-[hovered=true]:text-default-foreground',
          'data-[selectable=true]:focus:shadow-default/50 data-[selectable=true]:focus:bg-default data-[selectable=true]:focus:text-default-foreground'
        ]
      }
    },
    {
      variant: 'shadow',
      color: 'primary',
      class: {
        base: [
          'data-[hovered=true]:shadow-primary/30 data-[hovered=true]:bg-primary data-[hovered=true]:text-primary-foreground',
          'data-[selectable=true]:focus:shadow-primary/30 data-[selectable=true]:focus:bg-primary data-[selectable=true]:focus:text-primary-foreground'
        ]
      }
    },
    {
      variant: 'shadow',
      color: 'secondary',
      class: {
        base: [
          'data-[hovered=true]:shadow-secondary/30 data-[hovered=true]:bg-secondary data-[hovered=true]:text-secondary-foreground',
          'data-[selectable=true]:focus:shadow-secondary/30 data-[selectable=true]:focus:bg-secondary data-[selectable=true]:focus:text-secondary-foreground'
        ]
      }
    },
    {
      variant: 'shadow',
      color: 'success',
      class: {
        base: [
          'data-[hovered=true]:shadow-success/30 data-[hovered=true]:bg-success data-[hovered=true]:text-success-foreground',
          'data-[selectable=true]:focus:shadow-success/30 data-[selectable=true]:focus:bg-success data-[selectable=true]:focus:text-success-foreground'
        ]
      }
    },
    {
      variant: 'shadow',
      color: 'warning',
      class: {
        base: [
          'data-[hovered=true]:shadow-warning/30 data-[hovered=true]:bg-warning data-[hovered=true]:text-warning-foreground',
          'data-[selectable=true]:focus:shadow-warning/30 data-[selectable=true]:focus:bg-warning data-[selectable=true]:focus:text-warning-foreground'
        ]
      }
    },
    {
      variant: 'shadow',
      color: 'danger',
      class: {
        base: [
          'data-[hovered=true]:shadow-danger/30 data-[hovered=true]:bg-danger data-[hovered=true]:text-danger-foreground',
          'data-[selectable=true]:focus:shadow-danger/30 data-[selectable=true]:focus:bg-danger data-[selectable=true]:focus:text-danger-foreground'
        ]
      }
    },
    {
      variant: 'bordered',
      color: 'default',
      class: {
        base: [
          'data-[hovered=true]:border-default',
          'data-[selectable=true]:focus:border-default'
        ]
      }
    },
    {
      variant: 'bordered',
      color: 'primary',
      class: {
        base: [
          'data-[hovered=true]:border-primary data-[hovered=true]:text-primary',
          'data-[selectable=true]:focus:border-primary data-[selectable=true]:focus:text-primary'
        ]
      }
    },
    {
      variant: 'bordered',
      color: 'secondary',
      class: {
        base: [
          'data-[hovered=true]:border-secondary data-[hovered=true]:text-secondary',
          'data-[selectable=true]:focus:border-secondary data-[selectable=true]:focus:text-secondary'
        ]
      }
    },
    {
      variant: 'bordered',
      color: 'success',
      class: {
        base: [
          'data-[hovered=true]:border-success data-[hovered=true]:text-success',
          'data-[selectable=true]:focus:border-success data-[selectable=true]:focus:text-success'
        ]
      }
    },
    {
      variant: 'bordered',
      color: 'warning',
      class: {
        base: [
          'data-[hovered=true]:border-warning data-[hovered=true]:text-warning',
          'data-[selectable=true]:focus:border-warning data-[selectable=true]:focus:text-warning'
        ]
      }
    },
    {
      variant: 'bordered',
      color: 'danger',
      class: {
        base: [
          'data-[hovered=true]:border-danger data-[hovered=true]:text-danger',
          'data-[selectable=true]:focus:border-danger data-[selectable=true]:focus:text-danger'
        ]
      }
    },
    {
      variant: 'flat',
      color: 'default',
      class: {
        base: [
          'data-[hovered=true]:bg-default/40',
          'data-[hovered=true]:text-default-foreground',
          'data-[selectable=true]:focus:bg-default/40',
          'data-[selectable=true]:focus:text-default-foreground'
        ]
      }
    },
    {
      variant: 'flat',
      color: 'primary',
      class: {
        base: [
          'data-[hovered=true]:bg-primary/20 data-[hovered=true]:text-primary',
          'data-[selectable=true]:focus:bg-primary/20 data-[selectable=true]:focus:text-primary'
        ]
      }
    },
    {
      variant: 'flat',
      color: 'secondary',
      class: {
        base: [
          'data-[hovered=true]:bg-secondary/20 data-[hovered=true]:text-secondary',
          'data-[selectable=true]:focus:bg-secondary/20 data-[selectable=true]:focus:text-secondary'
        ]
      }
    },
    {
      variant: 'flat',
      color: 'success',
      class: {
        base: [
          'data-[hovered=true]:bg-success/20 data-[hovered=true]:text-success',
          'data-[selectable=true]:focus:bg-success/20 data-[selectable=true]:focus:text-success'
        ]
      }
    },
    {
      variant: 'flat',
      color: 'warning',
      class: {
        base: [
          'data-[hovered=true]:bg-warning/20 data-[hovered=true]:text-warning',
          'data-[selectable=true]:focus:bg-warning/20 data-[selectable=true]:focus:text-warning'
        ]
      }
    },
    {
      variant: 'flat',
      color: 'danger',
      class: {
        base: [
          'data-[hovered=true]:bg-danger/20 data-[hovered=true]:text-danger',
          'data-[selectable=true]:focus:bg-danger/20 data-[selectable=true]:focus:text-danger'
        ]
      }
    },
    {
      variant: 'faded',
      color: 'default',
      class: {
        base: [
          'data-[hovered=true]:text-default-foreground',
          'data-[selectable=true]:focus:text-default-foreground'
        ]
      }
    },
    {
      variant: 'faded',
      color: 'primary',
      class: {
        base: [
          'data-[hovered=true]:text-primary',
          'data-[selectable=true]:focus:text-primary'
        ]
      }
    },
    {
      variant: 'faded',
      color: 'secondary',
      class: {
        base: [
          'data-[hovered=true]:text-secondary',
          'data-[selectable=true]:focus:text-secondary'
        ]
      }
    },
    {
      variant: 'faded',
      color: 'success',
      class: {
        base: [
          'data-[hovered=true]:text-success',
          'data-[selectable=true]:focus:text-success'
        ]
      }
    },
    {
      variant: 'faded',
      color: 'warning',
      class: {
        base: [
          'data-[hovered=true]:text-warning',
          'data-[selectable=true]:focus:text-warning'
        ]
      }
    },
    {
      variant: 'faded',
      color: 'danger',
      class: {
        base: [
          'data-[hovered=true]:text-danger',
          'data-[selectable=true]:focus:text-danger'
        ]
      }
    },
    {
      variant: 'light',
      color: 'default',
      class: {
        base: [
          'data-[hovered=true]:text-default-500',
          'data-[selectable=true]:focus:text-default-500'
        ]
      }
    },
    {
      variant: 'light',
      color: 'primary',
      class: {
        base: [
          'data-[hovered=true]:text-primary',
          'data-[selectable=true]:focus:text-primary'
        ]
      }
    },
    {
      variant: 'light',
      color: 'secondary',
      class: {
        base: [
          'data-[hovered=true]:text-secondary',
          'data-[selectable=true]:focus:text-secondary'
        ]
      }
    },
    {
      variant: 'light',
      color: 'success',
      class: {
        base: [
          'data-[hovered=true]:text-success',
          'data-[selectable=true]:focus:text-success'
        ]
      }
    },
    {
      variant: 'light',
      color: 'warning',
      class: {
        base: [
          'data-[hovered=true]:text-warning',
          'data-[selectable=true]:focus:text-warning'
        ]
      }
    },
    {
      variant: 'light',
      color: 'danger',
      class: {
        base: [
          'data-[hovered=true]:text-danger',
          'data-[selectable=true]:focus:text-danger'
        ]
      }
    }
  ],
  defaultVariants: { variant: 'solid', color: 'default', showDivider: false }
}

export type V2MenuSectionSlot = 'base' | 'heading' | 'group' | 'divider'

export type V2MenuSectionProps = Record<string, never>

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2MenuSection: V2SlotDef<V2MenuSectionSlot, V2MenuSectionProps> = {
  slots: {
    base: 'relative mb-2',
    heading: 'pl-1 text-xs text-foreground-500',
    group: 'data-[has-title=true]:pt-1',
    divider: 'mt-2'
  },
  variants: {}
}

// rac 口味: react-aria-components 元素 (data-hovered / data-focused); 这张表里没有要改写的前缀, 与 v2MenuSection 相同
export const v2MenuSectionRac = v2MenuSection
