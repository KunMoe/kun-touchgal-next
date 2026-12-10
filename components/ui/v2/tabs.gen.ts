// 生成文件, 不要手改: 由 B1 生成器 (gen-v2-tables.mjs, 不在仓库里) 从 @heroui/theme 2.4.19 的
// tv() 定义 (tabs) 冻结而来; 主题包还装着的期间, 与上游逐字一致由
// components/ui/v2/__tests__/tables.test.ts 核对, 之后冻结不变。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2TabsSlot =
  'base' | 'tabList' | 'tab' | 'tabContent' | 'cursor' | 'panel' | 'tabWrapper'

export type V2TabsProps = {
  variant?: 'solid' | 'light' | 'underlined' | 'bordered' | null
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
  fullWidth?: boolean | null
  isDisabled?: boolean | null
  disableAnimation?: boolean | null
  placement?: 'top' | 'start' | 'end' | 'bottom' | null
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Tabs: V2SlotDef<V2TabsSlot, V2TabsProps> = {
  slots: {
    base: 'inline-flex',
    tabList: [
      'flex',
      'p-1',
      'h-fit',
      'gap-2',
      'items-center',
      'flex-nowrap',
      'overflow-x-scroll',
      'scrollbar-hide',
      'bg-default-100'
    ],
    tab: [
      'z-0',
      'w-full',
      'px-3',
      'py-1',
      'flex',
      'group',
      'relative',
      'justify-center',
      'items-center',
      'outline-hidden',
      'cursor-pointer',
      'transition-opacity',
      'tap-highlight-transparent',
      'data-[disabled=true]:cursor-not-allowed',
      'data-[disabled=true]:opacity-30',
      'data-[hover-unselected=true]:opacity-50',
      'outline-hidden',
      'data-[focus-visible=true]:z-10',
      'data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-solid',
      'data-[focus-visible=true]:outline-focus',
      'data-[focus-visible=true]:outline-offset-2'
    ],
    tabContent: [
      'relative',
      'z-10',
      'text-inherit',
      'whitespace-nowrap',
      'transition-colors',
      'text-default-500',
      'group-data-[selected=true]:text-foreground'
    ],
    cursor: ['absolute', 'z-0', 'bg-white'],
    panel: [
      'py-3',
      'px-1',
      'outline-hidden',
      'data-[inert=true]:hidden',
      'outline-hidden',
      'data-[focus-visible=true]:z-10',
      'data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-solid',
      'data-[focus-visible=true]:outline-focus',
      'data-[focus-visible=true]:outline-offset-2'
    ],
    tabWrapper: []
  },
  variants: {
    variant: {
      solid: { cursor: 'inset-0' },
      light: {
        tabList: 'bg-transparent dark:bg-transparent',
        cursor: 'inset-0'
      },
      underlined: {
        tabList: 'bg-transparent dark:bg-transparent',
        cursor: 'h-[2px] w-[80%] bottom-0 shadow-[0_1px_0px_0_rgba(0,0,0,0.05)]'
      },
      bordered: {
        tabList:
          'bg-transparent dark:bg-transparent border-2 border-default-200 shadow-xs',
        cursor: 'inset-0'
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
        tabList: 'rounded-(--heroui-radius-medium)',
        tab: 'h-7 text-xs rounded-(--heroui-radius-small)',
        cursor: 'rounded-(--heroui-radius-small)'
      },
      md: {
        tabList: 'rounded-(--heroui-radius-medium)',
        tab: 'h-8 text-sm rounded-(--heroui-radius-small)',
        cursor: 'rounded-(--heroui-radius-small)'
      },
      lg: {
        tabList: 'rounded-(--heroui-radius-large)',
        tab: 'h-9 text-base rounded-(--heroui-radius-medium)',
        cursor: 'rounded-(--heroui-radius-medium)'
      }
    },
    radius: {
      none: {
        tabList: 'rounded-none',
        tab: 'rounded-none',
        cursor: 'rounded-none'
      },
      sm: {
        tabList: 'rounded-(--heroui-radius-medium)',
        tab: 'rounded-(--heroui-radius-small)',
        cursor: 'rounded-(--heroui-radius-small)'
      },
      md: {
        tabList: 'rounded-(--heroui-radius-medium)',
        tab: 'rounded-(--heroui-radius-small)',
        cursor: 'rounded-(--heroui-radius-small)'
      },
      lg: {
        tabList: 'rounded-(--heroui-radius-large)',
        tab: 'rounded-(--heroui-radius-medium)',
        cursor: 'rounded-(--heroui-radius-medium)'
      },
      full: {
        tabList: 'rounded-full',
        tab: 'rounded-full',
        cursor: 'rounded-full'
      }
    },
    fullWidth: { true: { base: 'w-full', tabList: 'w-full' } },
    isDisabled: { true: { tabList: 'opacity-50 pointer-events-none' } },
    disableAnimation: {
      true: { tab: 'transition-none', tabContent: 'transition-none' }
    },
    placement: {
      top: {},
      start: { tabList: 'flex-col', panel: 'py-0 px-3', tabWrapper: 'flex' },
      end: {
        tabList: 'flex-col',
        panel: 'py-0 px-3',
        tabWrapper: 'flex flex-row-reverse'
      },
      bottom: { tabWrapper: 'flex flex-col-reverse' }
    }
  },
  compoundVariants: [
    {
      variant: ['solid', 'bordered', 'light'],
      color: 'default',
      class: {
        cursor: [
          'bg-background',
          'dark:bg-default',
          'shadow-(--heroui-box-shadow-small)'
        ],
        tabContent: 'group-data-[selected=true]:text-default-foreground'
      }
    },
    {
      variant: ['solid', 'bordered', 'light'],
      color: 'primary',
      class: {
        cursor: 'bg-primary text-primary-foreground',
        tabContent: 'group-data-[selected=true]:text-primary-foreground'
      }
    },
    {
      variant: ['solid', 'bordered', 'light'],
      color: 'secondary',
      class: {
        cursor: 'bg-secondary text-secondary-foreground',
        tabContent: 'group-data-[selected=true]:text-secondary-foreground'
      }
    },
    {
      variant: ['solid', 'bordered', 'light'],
      color: 'success',
      class: {
        cursor: 'bg-success text-success-foreground',
        tabContent: 'group-data-[selected=true]:text-success-foreground'
      }
    },
    {
      variant: ['solid', 'bordered', 'light'],
      color: 'warning',
      class: {
        cursor: 'bg-warning text-warning-foreground',
        tabContent: 'group-data-[selected=true]:text-warning-foreground'
      }
    },
    {
      variant: ['solid', 'bordered', 'light'],
      color: 'danger',
      class: {
        cursor: 'bg-danger text-danger-foreground',
        tabContent: 'group-data-[selected=true]:text-danger-foreground'
      }
    },
    {
      variant: 'underlined',
      color: 'default',
      class: {
        cursor: 'bg-foreground',
        tabContent: 'group-data-[selected=true]:text-foreground'
      }
    },
    {
      variant: 'underlined',
      color: 'primary',
      class: {
        cursor: 'bg-primary',
        tabContent: 'group-data-[selected=true]:text-primary'
      }
    },
    {
      variant: 'underlined',
      color: 'secondary',
      class: {
        cursor: 'bg-secondary',
        tabContent: 'group-data-[selected=true]:text-secondary'
      }
    },
    {
      variant: 'underlined',
      color: 'success',
      class: {
        cursor: 'bg-success',
        tabContent: 'group-data-[selected=true]:text-success'
      }
    },
    {
      variant: 'underlined',
      color: 'warning',
      class: {
        cursor: 'bg-warning',
        tabContent: 'group-data-[selected=true]:text-warning'
      }
    },
    {
      variant: 'underlined',
      color: 'danger',
      class: {
        cursor: 'bg-danger',
        tabContent: 'group-data-[selected=true]:text-danger'
      }
    },
    {
      disableAnimation: true,
      variant: 'underlined',
      class: {
        tab: [
          "after:content-['']",
          'after:absolute',
          'after:bottom-0',
          'after:h-[2px]',
          'after:w-[80%]',
          'after:opacity-0',
          'after:shadow-[0_1px_0px_0_rgba(0,0,0,0.05)]',
          'data-[selected=true]:after:opacity-100'
        ]
      }
    },
    {
      disableAnimation: true,
      color: 'default',
      variant: ['solid', 'bordered', 'light'],
      class: {
        tab: 'data-[selected=true]:bg-default data-[selected=true]:text-default-foreground'
      }
    },
    {
      disableAnimation: true,
      color: 'primary',
      variant: ['solid', 'bordered', 'light'],
      class: {
        tab: 'data-[selected=true]:bg-primary data-[selected=true]:text-primary-foreground'
      }
    },
    {
      disableAnimation: true,
      color: 'secondary',
      variant: ['solid', 'bordered', 'light'],
      class: {
        tab: 'data-[selected=true]:bg-secondary data-[selected=true]:text-secondary-foreground'
      }
    },
    {
      disableAnimation: true,
      color: 'success',
      variant: ['solid', 'bordered', 'light'],
      class: {
        tab: 'data-[selected=true]:bg-success data-[selected=true]:text-success-foreground'
      }
    },
    {
      disableAnimation: true,
      color: 'warning',
      variant: ['solid', 'bordered', 'light'],
      class: {
        tab: 'data-[selected=true]:bg-warning data-[selected=true]:text-warning-foreground'
      }
    },
    {
      disableAnimation: true,
      color: 'danger',
      variant: ['solid', 'bordered', 'light'],
      class: {
        tab: 'data-[selected=true]:bg-danger data-[selected=true]:text-danger-foreground'
      }
    },
    {
      disableAnimation: true,
      color: 'default',
      variant: 'underlined',
      class: { tab: 'data-[selected=true]:after:bg-foreground' }
    },
    {
      disableAnimation: true,
      color: 'primary',
      variant: 'underlined',
      class: { tab: 'data-[selected=true]:after:bg-primary' }
    },
    {
      disableAnimation: true,
      color: 'secondary',
      variant: 'underlined',
      class: { tab: 'data-[selected=true]:after:bg-secondary' }
    },
    {
      disableAnimation: true,
      color: 'success',
      variant: 'underlined',
      class: { tab: 'data-[selected=true]:after:bg-success' }
    },
    {
      disableAnimation: true,
      color: 'warning',
      variant: 'underlined',
      class: { tab: 'data-[selected=true]:after:bg-warning' }
    },
    {
      disableAnimation: true,
      color: 'danger',
      variant: 'underlined',
      class: { tab: 'data-[selected=true]:after:bg-danger' }
    }
  ],
  compoundSlots: [
    {
      variant: 'underlined',
      slots: ['tab', 'tabList', 'cursor'],
      class: ['rounded-none']
    }
  ],
  defaultVariants: {
    color: 'default',
    variant: 'solid',
    size: 'md',
    fullWidth: false,
    isDisabled: false
  }
}

// rac 口味: react-aria-components 元素 (data-hovered / data-focused); 这张表里没有要改写的前缀, 与 v2Tabs 相同
export const v2TabsRac = v2Tabs
