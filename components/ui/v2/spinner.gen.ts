// 冻结数据, 不再生成: 由 B1 生成器 (不在仓库里) 从 @heroui/theme 2.4.19 的 tv() 定义 (spinner)
// 冻结而来。主题包已经删了, 这里是这张表唯一的来源。收尾时按适配层的调用点裁过: 调用点的属性类型取不到的
// 变体取值、没有适配层读的槽位、条件不可能成立的 compoundVariants / compoundSlots 与没有导入方的口味都已
// 删掉, 调用点拿得到的类名逐字未变。变体属性类型只收调用点现在传得出的取值 (调用点没传过的键不在类型里):
// 适配层要用新的取值时这里先编译不过, 从 git 历史里这个文件裁剪之前的版本 (类名已按下面三样改写过) 抄回
// 要用的取值、槽位与条件。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2SpinnerSlot = 'base' | 'wrapper' | 'circle1' | 'circle2'

export type V2SpinnerProps = {
  size?: 'sm' | 'md' | 'lg'
  color?: 'current' | 'primary'
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Spinner: V2SlotDef<V2SpinnerSlot, V2SpinnerProps> = {
  slots: {
    base: 'relative inline-flex flex-col gap-2 items-center justify-center',
    wrapper: 'relative flex',
    circle1: 'absolute w-full h-full rounded-full',
    circle2: 'absolute w-full h-full rounded-full'
  },
  variants: {
    size: {
      sm: { wrapper: 'w-5 h-5', circle1: 'border-2', circle2: 'border-2' },
      md: { wrapper: 'w-8 h-8', circle1: 'border-3', circle2: 'border-3' },
      lg: { wrapper: 'w-10 h-10', circle1: 'border-3', circle2: 'border-3' }
    },
    color: {
      current: { circle1: 'border-b-current', circle2: 'border-b-current' },
      primary: { circle1: 'border-b-primary', circle2: 'border-b-primary' }
    },
    variant: {
      default: {
        circle1: [
          'animate-spinner-ease-spin',
          'border-solid',
          'border-t-transparent',
          'border-l-transparent',
          'border-r-transparent'
        ],
        circle2: [
          'opacity-75',
          'animate-spinner-linear-spin',
          'border-dotted',
          'border-t-transparent',
          'border-l-transparent',
          'border-r-transparent'
        ]
      }
    }
  },
  defaultVariants: { size: 'md', color: 'primary', variant: 'default' }
}
