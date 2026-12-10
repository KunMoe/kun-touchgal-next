// 生成文件, 不要手改: 由 B1 生成器 (gen-v2-tables.mjs, 不在仓库里) 从 @heroui/theme 2.4.19 的
// tv() 定义 (scrollShadow) 冻结而来; 主题包还装着的期间, 与上游逐字一致由
// components/ui/v2/__tests__/tables.test.ts 核对, 之后冻结不变。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2BaseDef } from './engine'

export type V2ScrollShadowProps = {
  orientation?: 'vertical' | 'horizontal' | null
  hideScrollBar?: boolean | null
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2ScrollShadow: V2BaseDef<V2ScrollShadowProps> = {
  base: [],
  variants: {
    orientation: {
      vertical: [
        'overflow-y-auto',
        'data-[top-scroll=true]:[mask-image:linear-gradient(0deg,#000_calc(100%_-_var(--scroll-shadow-size)),transparent)]',
        'data-[bottom-scroll=true]:[mask-image:linear-gradient(180deg,#000_calc(100%_-_var(--scroll-shadow-size)),transparent)]',
        'data-[top-bottom-scroll=true]:[mask-image:linear-gradient(#000,#000,transparent_0,#000_var(--scroll-shadow-size),#000_calc(100%_-_var(--scroll-shadow-size)),transparent)]'
      ],
      horizontal: [
        'overflow-x-auto',
        'data-[left-scroll=true]:[mask-image:linear-gradient(270deg,#000_calc(100%_-_var(--scroll-shadow-size)),transparent)]',
        'data-[right-scroll=true]:[mask-image:linear-gradient(90deg,#000_calc(100%_-_var(--scroll-shadow-size)),transparent)]',
        'data-[left-right-scroll=true]:[mask-image:linear-gradient(to_right,#000,#000,transparent_0,#000_var(--scroll-shadow-size),#000_calc(100%_-_var(--scroll-shadow-size)),transparent)]'
      ]
    },
    hideScrollBar: { true: 'scrollbar-hide', false: '' }
  },
  defaultVariants: { orientation: 'vertical', hideScrollBar: false }
}

// rac 口味: react-aria-components 元素 (data-hovered / data-focused); 这张表里没有要改写的前缀, 与 v2ScrollShadow 相同
export const v2ScrollShadowRac = v2ScrollShadow
