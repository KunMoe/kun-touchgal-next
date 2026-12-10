// 生成文件, 不要手改: 由 B1 生成器 (gen-v2-tables.mjs, 不在仓库里) 从 @heroui/theme 2.4.19 的
// tv() 定义 (card) 冻结而来; 主题包还装着的期间, 与上游逐字一致由
// components/ui/v2/__tests__/tables.test.ts 核对, 之后冻结不变。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2CardSlot = 'base' | 'header' | 'body' | 'footer'

export type V2CardProps = {
  shadow?: 'none' | 'sm' | 'md' | 'lg' | null
  radius?: 'none' | 'sm' | 'md' | 'lg' | null
  fullWidth?: boolean | null
  isHoverable?: boolean | null
  isPressable?: boolean | null
  isBlurred?: boolean | null
  isFooterBlurred?: boolean | null
  isDisabled?: boolean | null
  disableAnimation?: boolean | null
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Card: V2SlotDef<V2CardSlot, V2CardProps> = {
  slots: {
    base: [
      'flex',
      'flex-col',
      'relative',
      'overflow-hidden',
      'h-auto',
      'outline-hidden',
      'text-foreground',
      'box-border',
      'bg-content1',
      'outline-hidden',
      'data-[focus-visible=true]:z-10',
      'data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-solid',
      'data-[focus-visible=true]:outline-focus',
      'data-[focus-visible=true]:outline-offset-2'
    ],
    header: [
      'flex',
      'p-3',
      'z-10',
      'w-full',
      'justify-start',
      'items-center',
      'shrink-0',
      'overflow-inherit',
      'color-inherit',
      'subpixel-antialiased'
    ],
    body: [
      'relative',
      'flex',
      'flex-1',
      'w-full',
      'p-3',
      'flex-auto',
      'flex-col',
      'place-content-inherit',
      'align-items-inherit',
      'h-auto',
      'break-words',
      'text-left',
      'overflow-y-auto',
      'subpixel-antialiased'
    ],
    footer: [
      'p-3',
      'h-auto',
      'flex',
      'w-full',
      'items-center',
      'overflow-hidden',
      'color-inherit',
      'subpixel-antialiased'
    ]
  },
  variants: {
    shadow: {
      none: { base: 'shadow-none' },
      sm: { base: 'shadow-(--heroui-box-shadow-small)' },
      md: { base: 'shadow-(--heroui-box-shadow-medium)' },
      lg: { base: 'shadow-(--heroui-box-shadow-large)' }
    },
    radius: {
      none: {
        base: 'rounded-none',
        header: 'rounded-none',
        footer: 'rounded-none'
      },
      sm: {
        base: 'rounded-(--heroui-radius-small)',
        header: 'rounded-t-(--heroui-radius-small)',
        footer: 'rounded-b-(--heroui-radius-small)'
      },
      md: {
        base: 'rounded-(--heroui-radius-medium)',
        header: 'rounded-t-(--heroui-radius-medium)',
        footer: 'rounded-b-(--heroui-radius-medium)'
      },
      lg: {
        base: 'rounded-(--heroui-radius-large)',
        header: 'rounded-t-(--heroui-radius-large)',
        footer: 'rounded-b-(--heroui-radius-large)'
      }
    },
    fullWidth: { true: { base: 'w-full' } },
    isHoverable: {
      true: {
        base: 'data-[hover=true]:bg-content2 dark:data-[hover=true]:bg-content2'
      }
    },
    isPressable: { true: { base: 'cursor-pointer' } },
    isBlurred: {
      true: {
        base: [
          'bg-background/80',
          'dark:bg-background/20',
          'backdrop-blur-md',
          'backdrop-saturate-150'
        ]
      }
    },
    isFooterBlurred: {
      true: {
        footer: ['bg-background/10', 'backdrop-blur', 'backdrop-saturate-150']
      }
    },
    isDisabled: { true: { base: 'opacity-50 cursor-not-allowed' } },
    disableAnimation: {
      true: '',
      false: {
        base: 'transition-transform-background motion-reduce:transition-none'
      }
    }
  },
  compoundVariants: [
    {
      isPressable: true,
      class: 'data-[pressed=true]:scale-[0.97] tap-highlight-transparent'
    }
  ],
  defaultVariants: {
    radius: 'lg',
    shadow: 'md',
    fullWidth: false,
    isHoverable: false,
    isPressable: false,
    isDisabled: false,
    isFooterBlurred: false
  }
}

// pseudo 口味: 没有 JS 状态的原生元素 (hover: / active: / focus-visible:)
export const v2CardPseudo: V2SlotDef<V2CardSlot, V2CardProps> = {
  slots: {
    base: [
      'flex',
      'flex-col',
      'relative',
      'overflow-hidden',
      'h-auto',
      'outline-hidden',
      'text-foreground',
      'box-border',
      'bg-content1',
      'outline-hidden',
      'focus-visible:z-10',
      'focus-visible:outline-2 focus-visible:outline-solid',
      'focus-visible:outline-focus',
      'focus-visible:outline-offset-2'
    ],
    header: [
      'flex',
      'p-3',
      'z-10',
      'w-full',
      'justify-start',
      'items-center',
      'shrink-0',
      'overflow-inherit',
      'color-inherit',
      'subpixel-antialiased'
    ],
    body: [
      'relative',
      'flex',
      'flex-1',
      'w-full',
      'p-3',
      'flex-auto',
      'flex-col',
      'place-content-inherit',
      'align-items-inherit',
      'h-auto',
      'break-words',
      'text-left',
      'overflow-y-auto',
      'subpixel-antialiased'
    ],
    footer: [
      'p-3',
      'h-auto',
      'flex',
      'w-full',
      'items-center',
      'overflow-hidden',
      'color-inherit',
      'subpixel-antialiased'
    ]
  },
  variants: {
    shadow: {
      none: { base: 'shadow-none' },
      sm: { base: 'shadow-(--heroui-box-shadow-small)' },
      md: { base: 'shadow-(--heroui-box-shadow-medium)' },
      lg: { base: 'shadow-(--heroui-box-shadow-large)' }
    },
    radius: {
      none: {
        base: 'rounded-none',
        header: 'rounded-none',
        footer: 'rounded-none'
      },
      sm: {
        base: 'rounded-(--heroui-radius-small)',
        header: 'rounded-t-(--heroui-radius-small)',
        footer: 'rounded-b-(--heroui-radius-small)'
      },
      md: {
        base: 'rounded-(--heroui-radius-medium)',
        header: 'rounded-t-(--heroui-radius-medium)',
        footer: 'rounded-b-(--heroui-radius-medium)'
      },
      lg: {
        base: 'rounded-(--heroui-radius-large)',
        header: 'rounded-t-(--heroui-radius-large)',
        footer: 'rounded-b-(--heroui-radius-large)'
      }
    },
    fullWidth: { true: { base: 'w-full' } },
    isHoverable: { true: { base: 'hover:bg-content2 dark:hover:bg-content2' } },
    isPressable: { true: { base: 'cursor-pointer' } },
    isBlurred: {
      true: {
        base: [
          'bg-background/80',
          'dark:bg-background/20',
          'backdrop-blur-md',
          'backdrop-saturate-150'
        ]
      }
    },
    isFooterBlurred: {
      true: {
        footer: ['bg-background/10', 'backdrop-blur', 'backdrop-saturate-150']
      }
    },
    isDisabled: { true: { base: 'opacity-50 cursor-not-allowed' } },
    disableAnimation: {
      true: '',
      false: {
        base: 'transition-transform-background motion-reduce:transition-none'
      }
    }
  },
  compoundVariants: [
    {
      isPressable: true,
      class: 'active:scale-[0.97] tap-highlight-transparent'
    }
  ],
  defaultVariants: {
    radius: 'lg',
    shadow: 'md',
    fullWidth: false,
    isHoverable: false,
    isPressable: false,
    isDisabled: false,
    isFooterBlurred: false
  }
}
