// 冻结数据, 不再生成: 由 B1 生成器 (不在仓库里) 从 @heroui/theme 2.4.19 的 tv() 定义 (autocomplete)
// 冻结而来。主题包已经删了, 这里是这张表唯一的来源。收尾时按适配层的调用点裁过: 调用点的属性类型取不到的
// 变体取值、没有适配层读的槽位、条件不可能成立的 compoundVariants / compoundSlots 与没有导入方的口味都已
// 删掉, 调用点拿得到的类名逐字未变。变体属性类型只收调用点现在传得出的取值 (调用点没传过的键不在类型里):
// 适配层要用新的取值时这里先编译不过, 从 git 历史里这个文件裁剪之前的版本 (类名已按下面三样改写过) 抄回
// 要用的取值、槽位与条件。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2AutocompleteSlot =
  | 'base'
  | 'listboxWrapper'
  | 'popoverContent'
  | 'endContentWrapper'
  | 'clearButton'
  | 'selectorButton'

export type V2AutocompleteProps = {
  isClearable?: true
  disableAnimation: false
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Autocomplete: V2SlotDef<
  V2AutocompleteSlot,
  V2AutocompleteProps
> = {
  slots: {
    base: 'group inline-flex flex-column w-full',
    listboxWrapper: 'scroll-py-6 w-full',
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
    disableAnimation: {
      false: {
        selectorButton:
          'transition-transform duration-150 ease motion-reduce:transition-none'
      }
    },
    disableSelectorIconRotation: {
      false: { selectorButton: 'data-[open=true]:rotate-180' }
    }
  },
  defaultVariants: { disableSelectorIconRotation: false }
}
