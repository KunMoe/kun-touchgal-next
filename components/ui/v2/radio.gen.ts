// 生成文件, 不要手改: 由 B1 生成器 (gen-v2-tables.mjs, 不在仓库里) 从 @heroui/theme 2.4.19 的
// tv() 定义 (radio、radioGroup) 冻结而来; 主题包还装着的期间, 与上游逐字一致由
// components/ui/v2/__tests__/tables.test.ts 核对, 之后冻结不变。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2RadioSlot =
  | 'base'
  | 'wrapper'
  | 'hiddenInput'
  | 'labelWrapper'
  | 'control'
  | 'label'
  | 'description'

export type V2RadioProps = {
  color?:
    | 'default'
    | 'primary'
    | 'secondary'
    | 'success'
    | 'warning'
    | 'danger'
    | null
  size?: 'sm' | 'md' | 'lg' | null
  isDisabled?: boolean | null
  isInvalid?: boolean | null
  disableAnimation?: boolean | null
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Radio: V2SlotDef<V2RadioSlot, V2RadioProps> = {
  slots: {
    base: 'group relative max-w-fit inline-flex items-center justify-start cursor-pointer tap-highlight-transparent p-2 -m-2 select-none',
    wrapper: [
      'relative',
      'inline-flex',
      'items-center',
      'justify-center',
      'shrink-0',
      'overflow-hidden',
      'border-solid',
      'border-2',
      'box-border',
      'border-default',
      'rounded-full',
      'group-data-[hover-unselected=true]:bg-default-100',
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
    labelWrapper: 'flex flex-col ml-1',
    control: [
      'z-10',
      'w-2',
      'h-2',
      'opacity-0',
      'scale-0',
      'origin-center',
      'rounded-full',
      'group-data-[selected=true]:opacity-100',
      'group-data-[selected=true]:scale-100'
    ],
    label: 'relative text-foreground select-none',
    description: 'relative text-foreground-400'
  },
  variants: {
    color: {
      default: {
        control: 'bg-default-500 text-default-foreground',
        wrapper: 'group-data-[selected=true]:border-default-500'
      },
      primary: {
        control: 'bg-primary text-primary-foreground',
        wrapper: 'group-data-[selected=true]:border-primary'
      },
      secondary: {
        control: 'bg-secondary text-secondary-foreground',
        wrapper: 'group-data-[selected=true]:border-secondary'
      },
      success: {
        control: 'bg-success text-success-foreground',
        wrapper: 'group-data-[selected=true]:border-success'
      },
      warning: {
        control: 'bg-warning text-warning-foreground',
        wrapper: 'group-data-[selected=true]:border-warning'
      },
      danger: {
        control: 'bg-danger text-danger-foreground',
        wrapper: 'group-data-[selected=true]:border-danger'
      }
    },
    size: {
      sm: {
        wrapper: 'w-4 h-4',
        control: 'w-1.5 h-1.5',
        labelWrapper: 'ml-1',
        label: 'text-sm',
        description: 'text-xs'
      },
      md: {
        wrapper: 'w-5 h-5',
        control: 'w-2 h-2',
        labelWrapper: 'ms-2',
        label: 'text-base',
        description: 'text-sm'
      },
      lg: {
        wrapper: 'w-6 h-6',
        control: 'w-2.5 h-2.5',
        labelWrapper: 'ms-2',
        label: 'text-lg',
        description: 'text-base'
      }
    },
    isDisabled: { true: { base: 'opacity-50 pointer-events-none' } },
    isInvalid: {
      true: {
        control: 'bg-danger text-danger-foreground',
        wrapper: 'border-danger group-data-[selected=true]:border-danger',
        label: 'text-danger',
        description: 'text-danger-300'
      }
    },
    disableAnimation: {
      true: {},
      false: {
        wrapper: [
          'group-data-[pressed=true]:scale-95',
          'transition-transform-colors',
          'motion-reduce:transition-none'
        ],
        control: 'transition-transform-opacity motion-reduce:transition-none',
        label: 'transition-colors motion-reduce:transition-none',
        description: 'transition-colors motion-reduce:transition-none'
      }
    }
  },
  defaultVariants: {
    color: 'primary',
    size: 'md',
    isDisabled: false,
    isInvalid: false
  }
}

// rac 口味: react-aria-components 元素 (data-hovered / data-focused); 这张表里没有要改写的前缀, 与 v2Radio 相同
export const v2RadioRac = v2Radio

export type V2RadioGroupSlot =
  'base' | 'label' | 'wrapper' | 'description' | 'errorMessage'

export type V2RadioGroupProps = {
  isRequired?: boolean | null
  isInvalid?: boolean | null
  disableAnimation?: boolean | null
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2RadioGroup: V2SlotDef<V2RadioGroupSlot, V2RadioGroupProps> = {
  slots: {
    base: 'relative flex flex-col gap-2',
    label: 'relative text-foreground-500',
    wrapper:
      'flex flex-col flex-wrap gap-2 data-[orientation=horizontal]:flex-row',
    description: 'text-xs text-foreground-400',
    errorMessage: 'text-xs text-danger'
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

// rac 口味: react-aria-components 元素 (data-hovered / data-focused); 这张表里没有要改写的前缀, 与 v2RadioGroup 相同
export const v2RadioGroupRac = v2RadioGroup
