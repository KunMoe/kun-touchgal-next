// 冻结数据, 不再生成: 由 B1 生成器 (不在仓库里) 从 @heroui/theme 2.4.19 的 tv() 定义 (avatar)
// 冻结而来。主题包已经删了, 这里是这张表唯一的来源。收尾时按适配层的调用点裁过: 调用点的属性类型取不到的
// 变体取值、没有适配层读的槽位、条件不可能成立的 compoundVariants / compoundSlots 与没有导入方的口味都已
// 删掉, 调用点拿得到的类名逐字未变。变体属性类型只收调用点现在传得出的取值 (调用点没传过的键不在类型里):
// 适配层要用新的取值时这里先编译不过, 从 git 历史里这个文件裁剪之前的版本 (类名已按下面三样改写过) 抄回
// 要用的取值、槽位与条件。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2AvatarSlot = 'base' | 'img' | 'name' | 'icon'

export type V2AvatarProps = {
  size?: 'sm' | 'md' | 'lg'
  color?: 'primary' | 'secondary'
  radius?: 'none' | 'full'
  isBordered?: boolean
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Avatar: V2SlotDef<V2AvatarSlot, V2AvatarProps> = {
  slots: {
    base: [
      'flex',
      'relative',
      'justify-center',
      'items-center',
      'box-border',
      'overflow-hidden',
      'align-middle',
      'text-white',
      'z-0',
      'outline-hidden',
      'data-[focus-visible=true]:z-10',
      'data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-solid',
      'data-[focus-visible=true]:outline-focus',
      'data-[focus-visible=true]:outline-offset-2'
    ],
    img: [
      'flex',
      'object-cover',
      'w-full',
      'h-full',
      'transition-opacity',
      '!duration-500',
      'opacity-0',
      'data-[loaded=true]:opacity-100'
    ],
    name: [
      'absolute',
      'top-1/2',
      'left-1/2',
      '-translate-x-1/2',
      '-translate-y-1/2',
      'font-normal',
      'text-center',
      'text-inherit'
    ],
    icon: [
      'absolute',
      'top-1/2',
      'left-1/2',
      '-translate-x-1/2',
      '-translate-y-1/2',
      'flex',
      'items-center',
      'justify-center',
      'text-inherit',
      'w-full',
      'h-full'
    ]
  },
  variants: {
    size: {
      sm: { base: 'w-8 h-8 text-xs' },
      md: { base: 'w-10 h-10 text-xs' },
      lg: { base: 'w-14 h-14 text-sm' }
    },
    color: {
      default: { base: 'bg-default text-default-foreground' },
      primary: { base: 'bg-primary text-primary-foreground' },
      secondary: { base: 'bg-secondary text-secondary-foreground' }
    },
    radius: { none: { base: 'rounded-none' }, full: { base: 'rounded-full' } },
    isBordered: {
      true: {
        base: 'ring-2 ring-offset-2 ring-offset-background dark:ring-offset-background-dark'
      }
    }
  },
  compoundVariants: [
    { color: 'default', isBordered: true, class: { base: 'ring-default' } },
    { color: 'primary', isBordered: true, class: { base: 'ring-primary' } },
    { color: 'secondary', isBordered: true, class: { base: 'ring-secondary' } }
  ],
  defaultVariants: { size: 'md', color: 'default', radius: 'full' }
}
