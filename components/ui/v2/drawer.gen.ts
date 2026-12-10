// 生成文件, 不要手改: 由 B1 生成器 (gen-v2-tables.mjs, 不在仓库里) 从 @heroui/theme 2.4.19 的
// tv() 定义 (drawer) 冻结而来; 主题包还装着的期间, 与上游逐字一致由
// components/ui/v2/__tests__/tables.test.ts 核对, 之后冻结不变。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2DrawerSlot = 'base'

export type V2DrawerProps = {
  size?:
    | 'xs'
    | 'sm'
    | 'md'
    | 'lg'
    | 'xl'
    | '2xl'
    | '3xl'
    | '4xl'
    | '5xl'
    | 'full'
    | null
  placement?: 'top' | 'right' | 'bottom' | 'left' | null
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Drawer: V2SlotDef<V2DrawerSlot, V2DrawerProps> = {
  slots: { base: ['absolute', 'm-0', 'sm:m-0', 'overflow-y-auto'] },
  variants: {
    size: {
      xs: { base: 'max-w-xs max-h-[20rem]' },
      sm: { base: 'max-w-sm max-h-[24rem]' },
      md: { base: 'max-w-md max-h-[28rem]' },
      lg: { base: 'max-w-lg max-h-[32rem]' },
      xl: { base: 'max-w-xl max-h-[36rem]' },
      '2xl': { base: 'max-w-2xl max-h-[42rem]' },
      '3xl': { base: 'max-w-3xl max-h-[48rem]' },
      '4xl': { base: 'max-w-4xl max-h-[56rem]' },
      '5xl': { base: 'max-w-5xl max-h-[64rem]' },
      full: { base: 'max-w-full max-h-full h-[100dvh] !rounded-none' }
    },
    placement: {
      top: { base: 'inset-x-0 top-0 max-w-[none] rounded-t-none' },
      right: { base: 'inset-y-0 right-0 max-h-[none] rounded-r-none' },
      bottom: { base: 'inset-x-0 bottom-0 max-w-[none] rounded-b-none' },
      left: { base: 'inset-y-0 left-0 max-h-[none] rounded-l-none' }
    }
  }
}

// rac 口味: react-aria-components 元素 (data-hovered / data-focused); 这张表里没有要改写的前缀, 与 v2Drawer 相同
export const v2DrawerRac = v2Drawer
