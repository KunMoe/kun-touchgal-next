// 生成文件, 不要手改: 由 B1 生成器 (gen-v2-tables.mjs, 不在仓库里) 从 @heroui/theme 2.4.19 的
// tv() 定义 (navbar) 冻结而来; 主题包还装着的期间, 与上游逐字一致由
// components/ui/v2/__tests__/tables.test.ts 核对, 之后冻结不变。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2NavbarSlot =
  | 'base'
  | 'wrapper'
  | 'toggle'
  | 'srOnly'
  | 'toggleIcon'
  | 'brand'
  | 'content'
  | 'item'
  | 'menu'
  | 'menuItem'

export type V2NavbarProps = {
  position?: 'static' | 'sticky' | null
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | 'full' | null
  hideOnScroll?: boolean | null
  isBordered?: boolean | null
  isBlurred?: boolean | null
  disableAnimation?: boolean | null
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Navbar: V2SlotDef<V2NavbarSlot, V2NavbarProps> = {
  slots: {
    base: [
      'flex',
      'z-40',
      'w-full',
      'h-auto',
      'items-center',
      'justify-center',
      'data-[menu-open=true]:border-none'
    ],
    wrapper: [
      'z-40',
      'flex',
      'px-6',
      'gap-4',
      'w-full',
      'flex-row',
      'relative',
      'flex-nowrap',
      'items-center',
      'justify-between',
      'h-[var(--navbar-height)]'
    ],
    toggle: [
      'group',
      'flex',
      'items-center',
      'justify-center',
      'w-6',
      'h-full',
      'outline-hidden',
      'rounded-(--heroui-radius-small)',
      'tap-highlight-transparent',
      'outline-hidden',
      'data-[focus-visible=true]:z-10',
      'data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-solid',
      'data-[focus-visible=true]:outline-focus',
      'data-[focus-visible=true]:outline-offset-2'
    ],
    srOnly: ['sr-only'],
    toggleIcon: [
      'w-full',
      'h-full',
      'pointer-events-none',
      'flex',
      'flex-col',
      'items-center',
      'justify-center',
      'text-inherit',
      'group-data-[pressed=true]:opacity-70',
      'transition-opacity',
      "before:content-['']",
      'before:block',
      'before:h-px',
      'before:w-6',
      'before:bg-current',
      'before:transition-transform',
      'before:duration-150',
      'before:-translate-y-1',
      'before:rotate-0',
      'group-data-[open=true]:before:translate-y-px',
      'group-data-[open=true]:before:rotate-45',
      "after:content-['']",
      'after:block',
      'after:h-px',
      'after:w-6',
      'after:bg-current',
      'after:transition-transform',
      'after:duration-150',
      'after:translate-y-1',
      'after:rotate-0',
      'group-data-[open=true]:after:translate-y-0',
      'group-data-[open=true]:after:-rotate-45'
    ],
    brand: [
      'flex',
      'basis-0',
      'flex-row',
      'flex-grow',
      'flex-nowrap',
      'justify-start',
      'bg-transparent',
      'items-center',
      'no-underline',
      'text-base',
      'whitespace-nowrap',
      'box-border'
    ],
    content: [
      'flex',
      'gap-4',
      'h-full',
      'flex-row',
      'flex-nowrap',
      'items-center',
      'data-[justify=start]:justify-start',
      'data-[justify=start]:flex-grow',
      'data-[justify=start]:basis-0',
      'data-[justify=center]:justify-center',
      'data-[justify=end]:justify-end',
      'data-[justify=end]:flex-grow',
      'data-[justify=end]:basis-0'
    ],
    item: [
      'text-base',
      'whitespace-nowrap',
      'box-border',
      'list-none',
      'data-[active=true]:font-semibold'
    ],
    menu: [
      'z-30',
      'px-6',
      'pt-2',
      'fixed',
      'flex',
      'max-w-full',
      'top-[var(--navbar-height)]',
      'inset-x-0',
      'bottom-0',
      'w-screen',
      'flex-col',
      'gap-2',
      'overflow-y-auto'
    ],
    menuItem: ['text-lg', 'data-[active=true]:font-semibold']
  },
  variants: {
    position: {
      static: { base: 'static' },
      sticky: { base: 'sticky top-0 inset-x-0' }
    },
    maxWidth: {
      sm: { wrapper: 'max-w-[640px]' },
      md: { wrapper: 'max-w-[768px]' },
      lg: { wrapper: 'max-w-[1024px]' },
      xl: { wrapper: 'max-w-[1280px]' },
      '2xl': { wrapper: 'max-w-[1536px]' },
      full: { wrapper: 'max-w-full' }
    },
    hideOnScroll: { true: { base: ['sticky', 'top-0', 'inset-x-0'] } },
    isBordered: { true: { base: ['border-b', 'border-divider'] } },
    isBlurred: {
      false: { base: 'bg-background', menu: 'bg-background' },
      true: {
        base: [
          'backdrop-blur-lg',
          'data-[menu-open=true]:backdrop-blur-xl',
          'backdrop-saturate-150',
          'bg-background/70'
        ],
        menu: ['backdrop-blur-xl', 'backdrop-saturate-150', 'bg-background/70']
      }
    },
    disableAnimation: {
      true: {
        menu: [
          'hidden',
          'h-[calc(100dvh_-_var(--navbar-height))]',
          'data-[open=true]:flex'
        ]
      }
    }
  },
  defaultVariants: { maxWidth: 'lg', position: 'sticky', isBlurred: true }
}

// rac 口味: react-aria-components 元素 (data-hovered / data-focused); 这张表里没有要改写的前缀, 与 v2Navbar 相同
export const v2NavbarRac = v2Navbar
