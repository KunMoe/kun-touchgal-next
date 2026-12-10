// 生成文件, 不要手改: 由 B1 生成器 (gen-v2-tables.mjs, 不在仓库里) 从 @heroui/theme 2.4.19 的
// tv() 定义 (autocomplete) 冻结而来; 主题包还装着的期间, 与上游逐字一致由
// components/ui/v2/__tests__/tables.test.ts 核对, 之后冻结不变。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2AutocompleteSlot =
  | 'base'
  | 'listboxWrapper'
  | 'listbox'
  | 'popoverContent'
  | 'endContentWrapper'
  | 'clearButton'
  | 'selectorButton'

export type V2AutocompleteProps = {
  isClearable?: boolean | null
  disableAnimation?: boolean | null
  disableSelectorIconRotation?: boolean | null
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Autocomplete: V2SlotDef<
  V2AutocompleteSlot,
  V2AutocompleteProps
> = {
  slots: {
    base: 'group inline-flex flex-column w-full',
    listboxWrapper: 'scroll-py-6 w-full',
    listbox: '',
    popoverContent: 'w-full p-1 overflow-hidden',
    endContentWrapper: 'relative flex h-full items-center -mr-2',
    clearButton: [
      'text-base',
      'translate-x-1',
      'cursor-text',
      'opacity-0',
      'pointer-events-none',
      'text-default-500',
      'group-data-[invalid=true]:text-danger',
      'data-[visible=true]:opacity-100',
      'data-[visible=true]:pointer-events-auto',
      'data-[visible=true]:cursor-pointer',
      'sm:data-[visible=true]:opacity-0',
      'sm:data-[visible=true]:pointer-events-none',
      'sm:group-data-[hover=true]:data-[visible=true]:opacity-100',
      'sm:group-data-[hover=true]:data-[visible=true]:pointer-events-auto'
    ],
    selectorButton: 'text-base'
  },
  variants: {
    isClearable: { true: {}, false: { clearButton: 'hidden' } },
    disableAnimation: {
      true: { selectorButton: 'transition-none' },
      false: {
        selectorButton:
          'transition-transform duration-150 ease motion-reduce:transition-none'
      }
    },
    disableSelectorIconRotation: {
      true: {},
      false: { selectorButton: 'data-[open=true]:rotate-180' }
    }
  },
  defaultVariants: { isClearable: true, disableSelectorIconRotation: false }
}

// rac 口味: react-aria-components 元素 (data-hovered / data-focused)
export const v2AutocompleteRac: V2SlotDef<
  V2AutocompleteSlot,
  V2AutocompleteProps
> = {
  slots: {
    base: 'group inline-flex flex-column w-full',
    listboxWrapper: 'scroll-py-6 w-full',
    listbox: '',
    popoverContent: 'w-full p-1 overflow-hidden',
    endContentWrapper: 'relative flex h-full items-center -mr-2',
    clearButton: [
      'text-base',
      'translate-x-1',
      'cursor-text',
      'opacity-0',
      'pointer-events-none',
      'text-default-500',
      'group-data-[invalid=true]:text-danger',
      'data-[visible=true]:opacity-100',
      'data-[visible=true]:pointer-events-auto',
      'data-[visible=true]:cursor-pointer',
      'sm:data-[visible=true]:opacity-0',
      'sm:data-[visible=true]:pointer-events-none',
      'sm:group-data-[hovered=true]:data-[visible=true]:opacity-100',
      'sm:group-data-[hovered=true]:data-[visible=true]:pointer-events-auto'
    ],
    selectorButton: 'text-base'
  },
  variants: {
    isClearable: { true: {}, false: { clearButton: 'hidden' } },
    disableAnimation: {
      true: { selectorButton: 'transition-none' },
      false: {
        selectorButton:
          'transition-transform duration-150 ease motion-reduce:transition-none'
      }
    },
    disableSelectorIconRotation: {
      true: {},
      false: { selectorButton: 'data-[open=true]:rotate-180' }
    }
  },
  defaultVariants: { isClearable: true, disableSelectorIconRotation: false }
}
