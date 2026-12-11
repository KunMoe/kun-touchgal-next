// 冻结数据, 不再生成: 由 B1 生成器 (不在仓库里) 从 @heroui/theme 2.4.19 的 tv() 定义 (link、linkAnchorClasses)
// 冻结而来。主题包已经删了, 这里是这张表唯一的来源。收尾时按适配层的调用点裁过: 调用点的属性类型取不到的
// 变体取值、没有适配层读的槽位、条件不可能成立的 compoundVariants / compoundSlots 与没有导入方的口味都已
// 删掉, 调用点拿得到的类名逐字未变。变体属性类型只收调用点现在传得出的取值 (调用点没传过的键不在类型里):
// 适配层要用新的取值时这里先编译不过, 从 git 历史里这个文件裁剪之前的版本 (类名已按下面三样改写过) 抄回
// 要用的取值、槽位与条件。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2BaseDef } from './engine'

export type V2LinkProps = {
  size?: 'sm'
  color?: 'foreground' | 'primary'
  underline?: 'hover' | 'always'
  isDisabled?: boolean
}

// pseudo 口味: 没有 JS 状态的原生元素 (hover: / active: / focus-visible:)
export const v2LinkPseudo: V2BaseDef<V2LinkProps> = {
  base: [
    'relative inline-flex items-center outline-hidden tap-highlight-transparent',
    'outline-hidden',
    'focus-visible:z-10',
    'focus-visible:outline-2 focus-visible:outline-solid',
    'focus-visible:outline-focus',
    'focus-visible:outline-offset-2'
  ],
  variants: {
    size: { sm: 'text-sm', md: 'text-base' },
    color: { foreground: 'text-foreground', primary: 'text-primary' },
    underline: {
      none: 'no-underline',
      hover: 'hover:underline',
      always: 'underline'
    },
    isBlock: {
      false: 'hover:opacity-hover active:opacity-50 transition-opacity'
    },
    isDisabled: { true: 'opacity-50 cursor-default pointer-events-none' }
  },
  compoundVariants: [
    {
      underline: ['hover', 'always', 'active', 'focus'],
      class: 'underline-offset-4'
    }
  ],
  defaultVariants: {
    color: 'primary',
    size: 'md',
    isBlock: false,
    underline: 'none',
    isDisabled: false
  }
}

// 不是 tv() 表, 是上游导出的固定类名串
export const v2LinkAnchorClasses = 'flex mx-1 text-current self-center'
