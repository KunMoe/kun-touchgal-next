// 生成文件, 不要手改: 由 B1 生成器 (gen-v2-tables.mjs, 不在仓库里) 从 @heroui/theme 2.4.19 的
// tv() 定义 (skeleton) 冻结而来; 主题包还装着的期间, 与上游逐字一致由
// components/ui/v2/__tests__/tables.test.ts 核对, 之后冻结不变。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2SkeletonSlot = 'base' | 'content'

export type V2SkeletonProps = { disableAnimation?: boolean | null }

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Skeleton: V2SlotDef<V2SkeletonSlot, V2SkeletonProps> = {
  slots: {
    base: [
      'group',
      'relative',
      'overflow-hidden',
      'bg-content3 dark:bg-content2',
      'pointer-events-none',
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
      'dark:after:bg-content2',
      'data-[loaded=true]:pointer-events-auto',
      'data-[loaded=true]:overflow-visible',
      'data-[loaded=true]:!bg-transparent',
      'data-[loaded=true]:before:opacity-0 data-[loaded=true]:before:-z-10 data-[loaded=true]:before:animate-none',
      'data-[loaded=true]:after:opacity-0'
    ],
    content: ['opacity-0', 'group-data-[loaded=true]:opacity-100']
  },
  variants: {
    disableAnimation: {
      true: {
        base: 'before:animate-none before:transition-none after:transition-none',
        content: 'transition-none'
      },
      false: {
        base: 'transition-background !duration-300',
        content:
          'transition-opacity motion-reduce:transition-none !duration-300'
      }
    }
  }
}
