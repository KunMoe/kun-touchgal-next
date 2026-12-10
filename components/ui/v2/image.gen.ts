// 生成文件, 不要手改: 由 B1 生成器 (gen-v2-tables.mjs, 不在仓库里) 从 @heroui/theme 2.4.19 的
// tv() 定义 (image) 冻结而来; 主题包还装着的期间, 与上游逐字一致由
// components/ui/v2/__tests__/tables.test.ts 核对, 之后冻结不变。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2ImageSlot =
  'base' | 'wrapper' | 'zoomedWrapper' | 'img' | 'blurredImg'

export type V2ImageProps = {
  radius?: 'none' | 'sm' | 'md' | 'lg' | 'full' | null
  shadow?: 'none' | 'sm' | 'md' | 'lg' | null
  isZoomed?: boolean | null
  showSkeleton?: boolean | null
  disableAnimation?: boolean | null
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Image: V2SlotDef<V2ImageSlot, V2ImageProps> = {
  slots: {
    base: null,
    wrapper: 'relative shadow-black/5',
    zoomedWrapper: 'relative overflow-hidden rounded-inherit',
    img: 'relative z-10 opacity-0 shadow-black/5 data-[loaded=true]:opacity-100',
    blurredImg: [
      'absolute',
      'z-0',
      'inset-0',
      'w-full',
      'h-full',
      'object-cover',
      'filter',
      'blur-lg',
      'scale-105',
      'saturate-150',
      'opacity-30',
      'translate-y-1'
    ]
  },
  variants: {
    radius: { none: {}, sm: {}, md: {}, lg: {}, full: {} },
    shadow: {
      none: { wrapper: 'shadow-none', img: 'shadow-none' },
      sm: {
        wrapper: 'shadow-(--heroui-box-shadow-small)',
        img: 'shadow-(--heroui-box-shadow-small)'
      },
      md: {
        wrapper: 'shadow-(--heroui-box-shadow-medium)',
        img: 'shadow-(--heroui-box-shadow-medium)'
      },
      lg: {
        wrapper: 'shadow-(--heroui-box-shadow-large)',
        img: 'shadow-(--heroui-box-shadow-large)'
      }
    },
    isZoomed: {
      true: { img: ['object-cover', 'transform', 'hover:scale-125'] }
    },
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
      true: { img: 'transition-none' },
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
    {
      slots: ['wrapper', 'img', 'blurredImg', 'zoomedWrapper'],
      radius: 'none',
      class: 'rounded-none'
    },
    {
      slots: ['wrapper', 'img', 'blurredImg', 'zoomedWrapper'],
      radius: 'full',
      class: 'rounded-full'
    },
    {
      slots: ['wrapper', 'img', 'blurredImg', 'zoomedWrapper'],
      radius: 'sm',
      class: 'rounded-(--heroui-radius-small)'
    },
    {
      slots: ['wrapper', 'img', 'blurredImg', 'zoomedWrapper'],
      radius: 'md',
      class: 'rounded-md'
    },
    {
      slots: ['wrapper', 'img', 'blurredImg', 'zoomedWrapper'],
      radius: 'lg',
      class: 'rounded-(--heroui-radius-large)'
    }
  ],
  defaultVariants: {
    radius: 'lg',
    shadow: 'none',
    isZoomed: false,
    isBlurred: false,
    showSkeleton: false
  }
}

// rac 口味: react-aria-components 元素 (data-hovered / data-focused); 这张表里没有要改写的前缀, 与 v2Image 相同
export const v2ImageRac = v2Image
