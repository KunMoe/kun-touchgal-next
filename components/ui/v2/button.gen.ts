// 生成文件, 不要手改: 由 B1 生成器 (gen-v2-tables.mjs, 不在仓库里) 从 @heroui/theme 2.4.19 的
// tv() 定义 (button) 冻结而来; 主题包还装着的期间, 与上游逐字一致由
// components/ui/v2/__tests__/tables.test.ts 核对, 之后冻结不变。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2BaseDef } from './engine'

export type V2ButtonProps = {
  variant?:
    | 'solid'
    | 'bordered'
    | 'light'
    | 'flat'
    | 'faded'
    | 'shadow'
    | 'ghost'
    | null
  size?: 'sm' | 'md' | 'lg' | null
  color?:
    | 'default'
    | 'primary'
    | 'secondary'
    | 'success'
    | 'warning'
    | 'danger'
    | null
  radius?: 'none' | 'sm' | 'md' | 'lg' | 'full' | null
  fullWidth?: boolean | null
  isDisabled?: boolean | null
  isInGroup?: boolean | null
  isIconOnly?: boolean | null
  disableAnimation?: boolean | null
  isRounded?: boolean | null
}

// rac 口味: react-aria-components 元素 (data-hovered / data-focused)
export const v2ButtonRac: V2BaseDef<V2ButtonProps> = {
  base: [
    'z-0',
    'group',
    'relative',
    'inline-flex',
    'items-center',
    'justify-center',
    'box-border',
    'appearance-none',
    'outline-hidden',
    'select-none',
    'whitespace-nowrap',
    'min-w-max',
    'font-normal',
    'subpixel-antialiased',
    'overflow-hidden',
    'tap-highlight-transparent',
    'transform-gpu data-[pressed=true]:scale-[0.97]',
    'cursor-pointer',
    'outline-hidden',
    'data-[focus-visible=true]:z-10',
    'data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-solid',
    'data-[focus-visible=true]:outline-focus',
    'data-[focus-visible=true]:outline-offset-2'
  ],
  variants: {
    variant: {
      solid: '',
      bordered: 'border-2 bg-transparent',
      light: 'bg-transparent',
      flat: '',
      faded: 'border-2',
      shadow: '',
      ghost: 'border-2 bg-transparent'
    },
    size: {
      sm: 'px-3 min-w-16 h-8 text-xs gap-2 rounded-(--heroui-radius-small)',
      md: 'px-4 min-w-20 h-10 text-sm gap-2 rounded-(--heroui-radius-medium)',
      lg: 'px-6 min-w-24 h-12 text-base gap-3 rounded-(--heroui-radius-large)'
    },
    color: {
      default: '',
      primary: '',
      secondary: '',
      success: '',
      warning: '',
      danger: ''
    },
    radius: {
      none: 'rounded-none',
      sm: 'rounded-(--heroui-radius-small)',
      md: 'rounded-(--heroui-radius-medium)',
      lg: 'rounded-(--heroui-radius-large)',
      full: 'rounded-full'
    },
    fullWidth: { true: 'w-full' },
    isDisabled: { true: 'opacity-50 pointer-events-none' },
    isInGroup: { true: '[&:not(:first-child):not(:last-child)]:rounded-none' },
    isIconOnly: {
      true: 'px-0 !gap-0',
      false: '[&>svg]:max-w-[theme(spacing.8)]'
    },
    disableAnimation: {
      true: '!transition-none data-[pressed=true]:scale-100',
      false: 'transition-transform-colors-opacity motion-reduce:transition-none'
    }
  },
  compoundVariants: [
    {
      variant: 'solid',
      color: 'default',
      class: 'bg-default text-default-foreground'
    },
    {
      variant: 'solid',
      color: 'primary',
      class: 'bg-primary text-primary-foreground'
    },
    {
      variant: 'solid',
      color: 'secondary',
      class: 'bg-secondary text-secondary-foreground'
    },
    {
      variant: 'solid',
      color: 'success',
      class: 'bg-success text-success-foreground'
    },
    {
      variant: 'solid',
      color: 'warning',
      class: 'bg-warning text-warning-foreground'
    },
    {
      variant: 'solid',
      color: 'danger',
      class: 'bg-danger text-danger-foreground'
    },
    {
      variant: 'shadow',
      color: 'default',
      class: 'shadow-lg shadow-default/50 bg-default text-default-foreground'
    },
    {
      variant: 'shadow',
      color: 'primary',
      class: 'shadow-lg shadow-primary/40 bg-primary text-primary-foreground'
    },
    {
      variant: 'shadow',
      color: 'secondary',
      class:
        'shadow-lg shadow-secondary/40 bg-secondary text-secondary-foreground'
    },
    {
      variant: 'shadow',
      color: 'success',
      class: 'shadow-lg shadow-success/40 bg-success text-success-foreground'
    },
    {
      variant: 'shadow',
      color: 'warning',
      class: 'shadow-lg shadow-warning/40 bg-warning text-warning-foreground'
    },
    {
      variant: 'shadow',
      color: 'danger',
      class: 'shadow-lg shadow-danger/40 bg-danger text-danger-foreground'
    },
    {
      variant: 'bordered',
      color: 'default',
      class: 'bg-transparent border-default text-foreground'
    },
    {
      variant: 'bordered',
      color: 'primary',
      class: 'bg-transparent border-primary text-primary'
    },
    {
      variant: 'bordered',
      color: 'secondary',
      class: 'bg-transparent border-secondary text-secondary'
    },
    {
      variant: 'bordered',
      color: 'success',
      class: 'bg-transparent border-success text-success'
    },
    {
      variant: 'bordered',
      color: 'warning',
      class: 'bg-transparent border-warning text-warning'
    },
    {
      variant: 'bordered',
      color: 'danger',
      class: 'bg-transparent border-danger text-danger'
    },
    {
      variant: 'flat',
      color: 'default',
      class: 'bg-default/40 text-default-700'
    },
    {
      variant: 'flat',
      color: 'primary',
      class: 'bg-primary/20 text-primary-600'
    },
    {
      variant: 'flat',
      color: 'secondary',
      class: 'bg-secondary/20 text-secondary-600'
    },
    {
      variant: 'flat',
      color: 'success',
      class: 'bg-success/20 text-success-700 dark:text-success'
    },
    {
      variant: 'flat',
      color: 'warning',
      class: 'bg-warning/20 text-warning-700 dark:text-warning'
    },
    {
      variant: 'flat',
      color: 'danger',
      class: 'bg-danger/20 text-danger-600 dark:text-danger-500'
    },
    {
      variant: 'faded',
      color: 'default',
      class: 'border-default bg-default-100 text-default-foreground'
    },
    {
      variant: 'faded',
      color: 'primary',
      class: 'border-default bg-default-100 text-primary'
    },
    {
      variant: 'faded',
      color: 'secondary',
      class: 'border-default bg-default-100 text-secondary'
    },
    {
      variant: 'faded',
      color: 'success',
      class: 'border-default bg-default-100 text-success'
    },
    {
      variant: 'faded',
      color: 'warning',
      class: 'border-default bg-default-100 text-warning'
    },
    {
      variant: 'faded',
      color: 'danger',
      class: 'border-default bg-default-100 text-danger'
    },
    {
      variant: 'light',
      color: 'default',
      class: [
        'bg-transparent text-default-foreground',
        'data-[hovered=true]:bg-default/40'
      ]
    },
    {
      variant: 'light',
      color: 'primary',
      class: [
        'bg-transparent text-primary',
        'data-[hovered=true]:bg-primary/20'
      ]
    },
    {
      variant: 'light',
      color: 'secondary',
      class: [
        'bg-transparent text-secondary',
        'data-[hovered=true]:bg-secondary/20'
      ]
    },
    {
      variant: 'light',
      color: 'success',
      class: [
        'bg-transparent text-success',
        'data-[hovered=true]:bg-success/20'
      ]
    },
    {
      variant: 'light',
      color: 'warning',
      class: [
        'bg-transparent text-warning',
        'data-[hovered=true]:bg-warning/20'
      ]
    },
    {
      variant: 'light',
      color: 'danger',
      class: ['bg-transparent text-danger', 'data-[hovered=true]:bg-danger/20']
    },
    {
      variant: 'ghost',
      color: 'default',
      class: [
        'border-default text-default-foreground',
        'data-[hovered=true]:!bg-default'
      ]
    },
    {
      variant: 'ghost',
      color: 'primary',
      class: [
        'border-primary text-primary',
        'data-[hovered=true]:!bg-primary data-[hovered=true]:!text-primary-foreground'
      ]
    },
    {
      variant: 'ghost',
      color: 'secondary',
      class: [
        'border-secondary text-secondary',
        'data-[hovered=true]:!bg-secondary data-[hovered=true]:!text-secondary-foreground'
      ]
    },
    {
      variant: 'ghost',
      color: 'success',
      class: [
        'border-success text-success',
        'data-[hovered=true]:!bg-success data-[hovered=true]:!text-success-foreground'
      ]
    },
    {
      variant: 'ghost',
      color: 'warning',
      class: [
        'border-warning text-warning',
        'data-[hovered=true]:!bg-warning data-[hovered=true]:!text-warning-foreground'
      ]
    },
    {
      variant: 'ghost',
      color: 'danger',
      class: [
        'border-danger text-danger',
        'data-[hovered=true]:!bg-danger data-[hovered=true]:!text-danger-foreground'
      ]
    },
    {
      isInGroup: true,
      class:
        'rounded-none first:rounded-s-(--heroui-radius-medium) last:rounded-e-(--heroui-radius-medium)'
    },
    {
      isInGroup: true,
      size: 'sm',
      class:
        'rounded-none first:rounded-s-(--heroui-radius-small) last:rounded-e-(--heroui-radius-small)'
    },
    {
      isInGroup: true,
      size: 'md',
      class:
        'rounded-none first:rounded-s-(--heroui-radius-medium) last:rounded-e-(--heroui-radius-medium)'
    },
    {
      isInGroup: true,
      size: 'lg',
      class:
        'rounded-none first:rounded-s-(--heroui-radius-large) last:rounded-e-(--heroui-radius-large)'
    },
    {
      isInGroup: true,
      isRounded: true,
      class: 'rounded-none first:rounded-s-full last:rounded-e-full'
    },
    {
      isInGroup: true,
      radius: 'none',
      class: 'rounded-none first:rounded-s-none last:rounded-e-none'
    },
    {
      isInGroup: true,
      radius: 'sm',
      class:
        'rounded-none first:rounded-s-(--heroui-radius-small) last:rounded-e-(--heroui-radius-small)'
    },
    {
      isInGroup: true,
      radius: 'md',
      class:
        'rounded-none first:rounded-s-(--heroui-radius-medium) last:rounded-e-(--heroui-radius-medium)'
    },
    {
      isInGroup: true,
      radius: 'lg',
      class:
        'rounded-none first:rounded-s-(--heroui-radius-large) last:rounded-e-(--heroui-radius-large)'
    },
    {
      isInGroup: true,
      radius: 'full',
      class: 'rounded-none first:rounded-s-full last:rounded-e-full'
    },
    {
      isInGroup: true,
      variant: ['ghost', 'bordered'],
      color: 'default',
      className: [
        '[&+.border-2.border-default]:ms-[calc(var(--heroui-border-width-medium)*-1)]'
      ]
    },
    {
      isInGroup: true,
      variant: ['ghost', 'bordered'],
      color: 'primary',
      className: [
        '[&+.border-2.border-primary]:ms-[calc(var(--heroui-border-width-medium)*-1)]'
      ]
    },
    {
      isInGroup: true,
      variant: ['ghost', 'bordered'],
      color: 'secondary',
      className: [
        '[&+.border-2.border-secondary]:ms-[calc(var(--heroui-border-width-medium)*-1)]'
      ]
    },
    {
      isInGroup: true,
      variant: ['ghost', 'bordered'],
      color: 'success',
      className: [
        '[&+.border-2.border-success]:ms-[calc(var(--heroui-border-width-medium)*-1)]'
      ]
    },
    {
      isInGroup: true,
      variant: ['ghost', 'bordered'],
      color: 'warning',
      className: [
        '[&+.border-2.border-warning]:ms-[calc(var(--heroui-border-width-medium)*-1)]'
      ]
    },
    {
      isInGroup: true,
      variant: ['ghost', 'bordered'],
      color: 'danger',
      className: [
        '[&+.border-2.border-danger]:ms-[calc(var(--heroui-border-width-medium)*-1)]'
      ]
    },
    { isIconOnly: true, size: 'sm', class: 'min-w-8 w-8 h-8' },
    { isIconOnly: true, size: 'md', class: 'min-w-10 w-10 h-10' },
    { isIconOnly: true, size: 'lg', class: 'min-w-12 w-12 h-12' },
    {
      variant: ['solid', 'faded', 'flat', 'bordered', 'shadow'],
      class: 'data-[hovered=true]:opacity-hover'
    }
  ],
  defaultVariants: {
    size: 'md',
    variant: 'solid',
    color: 'default',
    fullWidth: false,
    isDisabled: false,
    isInGroup: false
  }
}

// pseudo 口味: 没有 JS 状态的原生元素 (hover: / active: / focus-visible:)
export const v2ButtonPseudo: V2BaseDef<V2ButtonProps> = {
  base: [
    'z-0',
    'group',
    'relative',
    'inline-flex',
    'items-center',
    'justify-center',
    'box-border',
    'appearance-none',
    'outline-hidden',
    'select-none',
    'whitespace-nowrap',
    'min-w-max',
    'font-normal',
    'subpixel-antialiased',
    'overflow-hidden',
    'tap-highlight-transparent',
    'transform-gpu active:scale-[0.97]',
    'cursor-pointer',
    'outline-hidden',
    'focus-visible:z-10',
    'focus-visible:outline-2 focus-visible:outline-solid',
    'focus-visible:outline-focus',
    'focus-visible:outline-offset-2'
  ],
  variants: {
    variant: {
      solid: '',
      bordered: 'border-2 bg-transparent',
      light: 'bg-transparent',
      flat: '',
      faded: 'border-2',
      shadow: '',
      ghost: 'border-2 bg-transparent'
    },
    size: {
      sm: 'px-3 min-w-16 h-8 text-xs gap-2 rounded-(--heroui-radius-small)',
      md: 'px-4 min-w-20 h-10 text-sm gap-2 rounded-(--heroui-radius-medium)',
      lg: 'px-6 min-w-24 h-12 text-base gap-3 rounded-(--heroui-radius-large)'
    },
    color: {
      default: '',
      primary: '',
      secondary: '',
      success: '',
      warning: '',
      danger: ''
    },
    radius: {
      none: 'rounded-none',
      sm: 'rounded-(--heroui-radius-small)',
      md: 'rounded-(--heroui-radius-medium)',
      lg: 'rounded-(--heroui-radius-large)',
      full: 'rounded-full'
    },
    fullWidth: { true: 'w-full' },
    isDisabled: { true: 'opacity-50 pointer-events-none' },
    isInGroup: { true: '[&:not(:first-child):not(:last-child)]:rounded-none' },
    isIconOnly: {
      true: 'px-0 !gap-0',
      false: '[&>svg]:max-w-[theme(spacing.8)]'
    },
    disableAnimation: {
      true: '!transition-none active:scale-100',
      false: 'transition-transform-colors-opacity motion-reduce:transition-none'
    }
  },
  compoundVariants: [
    {
      variant: 'solid',
      color: 'default',
      class: 'bg-default text-default-foreground'
    },
    {
      variant: 'solid',
      color: 'primary',
      class: 'bg-primary text-primary-foreground'
    },
    {
      variant: 'solid',
      color: 'secondary',
      class: 'bg-secondary text-secondary-foreground'
    },
    {
      variant: 'solid',
      color: 'success',
      class: 'bg-success text-success-foreground'
    },
    {
      variant: 'solid',
      color: 'warning',
      class: 'bg-warning text-warning-foreground'
    },
    {
      variant: 'solid',
      color: 'danger',
      class: 'bg-danger text-danger-foreground'
    },
    {
      variant: 'shadow',
      color: 'default',
      class: 'shadow-lg shadow-default/50 bg-default text-default-foreground'
    },
    {
      variant: 'shadow',
      color: 'primary',
      class: 'shadow-lg shadow-primary/40 bg-primary text-primary-foreground'
    },
    {
      variant: 'shadow',
      color: 'secondary',
      class:
        'shadow-lg shadow-secondary/40 bg-secondary text-secondary-foreground'
    },
    {
      variant: 'shadow',
      color: 'success',
      class: 'shadow-lg shadow-success/40 bg-success text-success-foreground'
    },
    {
      variant: 'shadow',
      color: 'warning',
      class: 'shadow-lg shadow-warning/40 bg-warning text-warning-foreground'
    },
    {
      variant: 'shadow',
      color: 'danger',
      class: 'shadow-lg shadow-danger/40 bg-danger text-danger-foreground'
    },
    {
      variant: 'bordered',
      color: 'default',
      class: 'bg-transparent border-default text-foreground'
    },
    {
      variant: 'bordered',
      color: 'primary',
      class: 'bg-transparent border-primary text-primary'
    },
    {
      variant: 'bordered',
      color: 'secondary',
      class: 'bg-transparent border-secondary text-secondary'
    },
    {
      variant: 'bordered',
      color: 'success',
      class: 'bg-transparent border-success text-success'
    },
    {
      variant: 'bordered',
      color: 'warning',
      class: 'bg-transparent border-warning text-warning'
    },
    {
      variant: 'bordered',
      color: 'danger',
      class: 'bg-transparent border-danger text-danger'
    },
    {
      variant: 'flat',
      color: 'default',
      class: 'bg-default/40 text-default-700'
    },
    {
      variant: 'flat',
      color: 'primary',
      class: 'bg-primary/20 text-primary-600'
    },
    {
      variant: 'flat',
      color: 'secondary',
      class: 'bg-secondary/20 text-secondary-600'
    },
    {
      variant: 'flat',
      color: 'success',
      class: 'bg-success/20 text-success-700 dark:text-success'
    },
    {
      variant: 'flat',
      color: 'warning',
      class: 'bg-warning/20 text-warning-700 dark:text-warning'
    },
    {
      variant: 'flat',
      color: 'danger',
      class: 'bg-danger/20 text-danger-600 dark:text-danger-500'
    },
    {
      variant: 'faded',
      color: 'default',
      class: 'border-default bg-default-100 text-default-foreground'
    },
    {
      variant: 'faded',
      color: 'primary',
      class: 'border-default bg-default-100 text-primary'
    },
    {
      variant: 'faded',
      color: 'secondary',
      class: 'border-default bg-default-100 text-secondary'
    },
    {
      variant: 'faded',
      color: 'success',
      class: 'border-default bg-default-100 text-success'
    },
    {
      variant: 'faded',
      color: 'warning',
      class: 'border-default bg-default-100 text-warning'
    },
    {
      variant: 'faded',
      color: 'danger',
      class: 'border-default bg-default-100 text-danger'
    },
    {
      variant: 'light',
      color: 'default',
      class: ['bg-transparent text-default-foreground', 'hover:bg-default/40']
    },
    {
      variant: 'light',
      color: 'primary',
      class: ['bg-transparent text-primary', 'hover:bg-primary/20']
    },
    {
      variant: 'light',
      color: 'secondary',
      class: ['bg-transparent text-secondary', 'hover:bg-secondary/20']
    },
    {
      variant: 'light',
      color: 'success',
      class: ['bg-transparent text-success', 'hover:bg-success/20']
    },
    {
      variant: 'light',
      color: 'warning',
      class: ['bg-transparent text-warning', 'hover:bg-warning/20']
    },
    {
      variant: 'light',
      color: 'danger',
      class: ['bg-transparent text-danger', 'hover:bg-danger/20']
    },
    {
      variant: 'ghost',
      color: 'default',
      class: ['border-default text-default-foreground', 'hover:!bg-default']
    },
    {
      variant: 'ghost',
      color: 'primary',
      class: [
        'border-primary text-primary',
        'hover:!bg-primary hover:!text-primary-foreground'
      ]
    },
    {
      variant: 'ghost',
      color: 'secondary',
      class: [
        'border-secondary text-secondary',
        'hover:!bg-secondary hover:!text-secondary-foreground'
      ]
    },
    {
      variant: 'ghost',
      color: 'success',
      class: [
        'border-success text-success',
        'hover:!bg-success hover:!text-success-foreground'
      ]
    },
    {
      variant: 'ghost',
      color: 'warning',
      class: [
        'border-warning text-warning',
        'hover:!bg-warning hover:!text-warning-foreground'
      ]
    },
    {
      variant: 'ghost',
      color: 'danger',
      class: [
        'border-danger text-danger',
        'hover:!bg-danger hover:!text-danger-foreground'
      ]
    },
    {
      isInGroup: true,
      class:
        'rounded-none first:rounded-s-(--heroui-radius-medium) last:rounded-e-(--heroui-radius-medium)'
    },
    {
      isInGroup: true,
      size: 'sm',
      class:
        'rounded-none first:rounded-s-(--heroui-radius-small) last:rounded-e-(--heroui-radius-small)'
    },
    {
      isInGroup: true,
      size: 'md',
      class:
        'rounded-none first:rounded-s-(--heroui-radius-medium) last:rounded-e-(--heroui-radius-medium)'
    },
    {
      isInGroup: true,
      size: 'lg',
      class:
        'rounded-none first:rounded-s-(--heroui-radius-large) last:rounded-e-(--heroui-radius-large)'
    },
    {
      isInGroup: true,
      isRounded: true,
      class: 'rounded-none first:rounded-s-full last:rounded-e-full'
    },
    {
      isInGroup: true,
      radius: 'none',
      class: 'rounded-none first:rounded-s-none last:rounded-e-none'
    },
    {
      isInGroup: true,
      radius: 'sm',
      class:
        'rounded-none first:rounded-s-(--heroui-radius-small) last:rounded-e-(--heroui-radius-small)'
    },
    {
      isInGroup: true,
      radius: 'md',
      class:
        'rounded-none first:rounded-s-(--heroui-radius-medium) last:rounded-e-(--heroui-radius-medium)'
    },
    {
      isInGroup: true,
      radius: 'lg',
      class:
        'rounded-none first:rounded-s-(--heroui-radius-large) last:rounded-e-(--heroui-radius-large)'
    },
    {
      isInGroup: true,
      radius: 'full',
      class: 'rounded-none first:rounded-s-full last:rounded-e-full'
    },
    {
      isInGroup: true,
      variant: ['ghost', 'bordered'],
      color: 'default',
      className: [
        '[&+.border-2.border-default]:ms-[calc(var(--heroui-border-width-medium)*-1)]'
      ]
    },
    {
      isInGroup: true,
      variant: ['ghost', 'bordered'],
      color: 'primary',
      className: [
        '[&+.border-2.border-primary]:ms-[calc(var(--heroui-border-width-medium)*-1)]'
      ]
    },
    {
      isInGroup: true,
      variant: ['ghost', 'bordered'],
      color: 'secondary',
      className: [
        '[&+.border-2.border-secondary]:ms-[calc(var(--heroui-border-width-medium)*-1)]'
      ]
    },
    {
      isInGroup: true,
      variant: ['ghost', 'bordered'],
      color: 'success',
      className: [
        '[&+.border-2.border-success]:ms-[calc(var(--heroui-border-width-medium)*-1)]'
      ]
    },
    {
      isInGroup: true,
      variant: ['ghost', 'bordered'],
      color: 'warning',
      className: [
        '[&+.border-2.border-warning]:ms-[calc(var(--heroui-border-width-medium)*-1)]'
      ]
    },
    {
      isInGroup: true,
      variant: ['ghost', 'bordered'],
      color: 'danger',
      className: [
        '[&+.border-2.border-danger]:ms-[calc(var(--heroui-border-width-medium)*-1)]'
      ]
    },
    { isIconOnly: true, size: 'sm', class: 'min-w-8 w-8 h-8' },
    { isIconOnly: true, size: 'md', class: 'min-w-10 w-10 h-10' },
    { isIconOnly: true, size: 'lg', class: 'min-w-12 w-12 h-12' },
    {
      variant: ['solid', 'faded', 'flat', 'bordered', 'shadow'],
      class: 'hover:opacity-hover'
    }
  ],
  defaultVariants: {
    size: 'md',
    variant: 'solid',
    color: 'default',
    fullWidth: false,
    isDisabled: false,
    isInGroup: false
  }
}
