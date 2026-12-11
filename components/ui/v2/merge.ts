import { extendTailwindMerge } from 'tailwind-merge'

// HeroUI v2 的 tailwind-merge 配置, 从 @heroui/theme 2.4.19 的 twMergeConfig 逐字抄来 (抄的时候与它
// 逐项比对过)。主题包已经删了, 这里是这份配置唯一的来源: 解析器 (v2TwMerge) 与 utils/cn.ts 都从这里取,
// 行为由 __tests__/merge.test.ts 钉住。
// 为什么要有这份配置: v2 的类名 (text-small、rounded-large、border-medium、opacity-disabled 等) 不是
// Tailwind 自带的刻度, tailwind-merge 的默认配置不认识它们, 会把 text-small 当成文字颜色、把
// border-medium 当成边框颜色, 与真正的颜色类互相删掉。v2 主题包的 tv() 用的就是这份配置合并类名,
// 冻结的表 (*.gen.ts) 要与 v2 的输出相同, 合并配置也必须相同。表里的刻度名已换成 Tailwind 自带的写法
// (scale.ts), 但这份配置仍然需要: 表里还留着 v2 名 (opacity-hover、bg-stripe-*、transition-background
// 等), 两种配置对它们的归类不同 (bg-stripe-gradient-* 在这里是背景图、在默认配置里是背景色), 调用点
// 传来的类也还可能是 v2 名。
//
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

const COMMON_UNITS = ['small', 'medium', 'large']

export const v2TwMergeConfig = {
  theme: {
    spacing: ['divider'],
    radius: COMMON_UNITS
  },
  classGroups: {
    shadow: [{ shadow: COMMON_UNITS }],
    opacity: [{ opacity: ['disabled'] }],
    'font-size': [{ text: ['tiny', ...COMMON_UNITS] }],
    'border-w': [{ border: COMMON_UNITS }],
    'bg-image': [
      'bg-stripe-gradient-default',
      'bg-stripe-gradient-primary',
      'bg-stripe-gradient-secondary',
      'bg-stripe-gradient-success',
      'bg-stripe-gradient-warning',
      'bg-stripe-gradient-danger'
    ],
    // 上游由 v2 插件的工具类表现算 (名字里带 .transition 的键), 这里冻结成算出来的结果
    transition: [
      'transition-background',
      'transition-colors-opacity',
      'transition-width',
      'transition-height',
      'transition-size',
      'transition-left',
      'transition-transform-opacity',
      'transition-transform-background',
      'transition-transform-colors',
      'transition-transform-colors-opacity'
    ]
  }
}

// 与 v2 主题包的 tv() 内部的合并实例同构: extend 进默认配置 (tailwind-variants 1.0.0 把配置放在顶层
// 再 extend 一遍, 顶层的 theme / classGroups 不被 tailwind-merge 读取, 等价于只 extend)。utils/cn.ts
// 用同一份配置另建一个实例, 两者不共用缓存
export const v2TwMerge = extendTailwindMerge({ extend: v2TwMergeConfig })
