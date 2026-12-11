// 冻结数据, 不再生成: 由 B1 生成器 (不在仓库里) 从 @heroui/theme 2.4.19 的 tv() 定义 (image)
// 冻结而来。主题包已经删了, 这里是这张表唯一的来源。收尾时按适配层的调用点裁过: 调用点的属性类型取不到的
// 变体取值、没有适配层读的槽位、条件不可能成立的 compoundVariants / compoundSlots 与没有导入方的口味都已
// 删掉, 调用点拿得到的类名逐字未变。变体属性类型只收调用点现在传得出的取值 (调用点没传过的键不在类型里):
// 适配层要用新的取值时这里先编译不过, 从 git 历史里这个文件裁剪之前的版本 (类名已按下面三样改写过) 抄回
// 要用的取值、槽位与条件。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2ImageSlot = 'wrapper' | 'img'

export type V2ImageProps = {
  radius?: 'none' | 'lg'
  showSkeleton: boolean
  disableAnimation: false
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Image: V2SlotDef<V2ImageSlot, V2ImageProps> = {
  slots: {
    wrapper: 'relative shadow-black/5',
    img: 'relative z-10 opacity-0 shadow-black/5 data-[loaded=true]:opacity-100'
  },
  variants: {
    shadow: { none: { wrapper: 'shadow-none', img: 'shadow-none' } },
    showSkeleton: {
      true: {
        wrapper: [
          'group',
          'relative',
          'overflow-hidden',
          'bg-content3 dark:bg-content2'
        ],
        img: 'opacity-0'
      }
    },
    disableAnimation: {
      false: {
        img: 'transition-transform-opacity motion-reduce:transition-none !duration-300'
      }
    }
  },
  compoundVariants: [
    {
      showSkeleton: true,
      disableAnimation: false,
      class: {
        wrapper: [
          'before:opacity-100',
          'before:absolute',
          'before:inset-0',
          'before:-translate-x-full',
          'before:animate-shimmer',
          'before:border-t',
          'before:border-content4/30',
          'before:bg-gradient-to-r',
          'before:from-transparent',
          'before:via-content4',
          'dark:before:via-default-700/10',
          'before:to-transparent',
          'after:opacity-100',
          'after:absolute',
          'after:inset-0',
          'after:-z-10',
          'after:bg-content3',
          'dark:after:bg-content2'
        ]
      }
    }
  ],
  compoundSlots: [
    { slots: ['wrapper', 'img'], radius: 'none', class: 'rounded-none' },
    {
      slots: ['wrapper', 'img'],
      radius: 'lg',
      class: 'rounded-(--heroui-radius-large)'
    }
  ],
  defaultVariants: { radius: 'lg', shadow: 'none', showSkeleton: false }
}
