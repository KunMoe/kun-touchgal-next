// 冻结数据, 不再生成: 由 B1 生成器 (不在仓库里) 从 @heroui/theme 2.4.19 的 tv() 定义 (popover)
// 冻结而来。主题包已经删了, 这里是这张表唯一的来源。收尾时按适配层的调用点裁过: 调用点的属性类型取不到的
// 变体取值、没有适配层读的槽位、条件不可能成立的 compoundVariants / compoundSlots 与没有导入方的口味都已
// 删掉, 调用点拿得到的类名逐字未变。变体属性类型只收调用点现在传得出的取值 (调用点没传过的键不在类型里):
// 适配层要用新的取值时这里先编译不过, 从 git 历史里这个文件裁剪之前的版本 (类名已按下面三样改写过) 抄回
// 要用的取值、槽位与条件。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2PopoverSlot = 'base' | 'content' | 'trigger'

export type V2PopoverProps = {
  size?: 'sm' | 'md'
  color?: 'default' | 'primary' | 'danger'
  radius?: 'md'
  shadow?: 'sm'
  disableAnimation?: boolean
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Popover: V2SlotDef<V2PopoverSlot, V2PopoverProps> = {
  slots: {
    base: [
      'z-0',
      'relative',
      'bg-transparent',
      "before:content-['']",
      'before:hidden',
      'before:z-[-1]',
      'before:absolute',
      'before:rotate-45',
      'before:w-2.5',
      'before:h-2.5',
      'before:rounded-sm',
      'data-[arrow=true]:before:block',
      'data-[placement=top]:before:-bottom-[calc(theme(spacing.5)/4_-_1.5px)]',
      'data-[placement=top]:before:left-1/2',
      'data-[placement=top]:before:-translate-x-1/2',
      'data-[placement=top-start]:before:-bottom-[calc(theme(spacing.5)/4_-_1.5px)]',
      'data-[placement=top-start]:before:left-3',
      'data-[placement=top-end]:before:-bottom-[calc(theme(spacing.5)/4_-_1.5px)]',
      'data-[placement=top-end]:before:right-3',
      'data-[placement=bottom]:before:-top-[calc(theme(spacing.5)/4_-_1.5px)]',
      'data-[placement=bottom]:before:left-1/2',
      'data-[placement=bottom]:before:-translate-x-1/2',
      'data-[placement=bottom-start]:before:-top-[calc(theme(spacing.5)/4_-_1.5px)]',
      'data-[placement=bottom-start]:before:left-3',
      'data-[placement=bottom-end]:before:-top-[calc(theme(spacing.5)/4_-_1.5px)]',
      'data-[placement=bottom-end]:before:right-3',
      'data-[placement=left]:before:-right-[calc(theme(spacing.5)/4_-_2px)]',
      'data-[placement=left]:before:top-1/2',
      'data-[placement=left]:before:-translate-y-1/2',
      'data-[placement=left-start]:before:-right-[calc(theme(spacing.5)/4_-_3px)]',
      'data-[placement=left-start]:before:top-1/4',
      'data-[placement=left-end]:before:-right-[calc(theme(spacing.5)/4_-_3px)]',
      'data-[placement=left-end]:before:bottom-1/4',
      'data-[placement=right]:before:-left-[calc(theme(spacing.5)/4_-_2px)]',
      'data-[placement=right]:before:top-1/2',
      'data-[placement=right]:before:-translate-y-1/2',
      'data-[placement=right-start]:before:-left-[calc(theme(spacing.5)/4_-_3px)]',
      'data-[placement=right-start]:before:top-1/4',
      'data-[placement=right-end]:before:-left-[calc(theme(spacing.5)/4_-_3px)]',
      'data-[placement=right-end]:before:bottom-1/4',
      'outline-hidden',
      'data-[focus-visible=true]:z-10',
      'data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-solid',
      'data-[focus-visible=true]:outline-focus',
      'data-[focus-visible=true]:outline-offset-2'
    ],
    content: [
      'z-10',
      'px-2.5',
      'py-1',
      'w-full',
      'inline-flex',
      'flex-col',
      'items-center',
      'justify-center',
      'box-border',
      'subpixel-antialiased',
      'outline-hidden',
      'box-border'
    ],
    trigger: ['z-10']
  },
  variants: {
    size: { sm: { content: 'text-xs' }, md: { content: 'text-sm' } },
    color: {
      default: {
        base: 'before:bg-content1 before:shadow-(--heroui-box-shadow-small)',
        content: 'bg-content1'
      },
      primary: {
        base: 'before:bg-primary',
        content: 'bg-primary text-primary-foreground'
      },
      danger: {
        base: 'before:bg-danger',
        content: 'bg-danger text-danger-foreground'
      }
    },
    radius: {
      md: { content: 'rounded-(--heroui-radius-medium)' },
      lg: { content: 'rounded-(--heroui-radius-large)' }
    },
    shadow: {
      sm: { content: 'shadow-(--heroui-box-shadow-small)' },
      md: { content: 'shadow-(--heroui-box-shadow-medium)' }
    },
    triggerScaleOnOpen: {
      true: {
        trigger: [
          'aria-expanded:scale-[0.97]',
          'aria-expanded:opacity-70',
          'subpixel-antialiased'
        ]
      }
    },
    disableAnimation: { true: { base: 'animate-none' } }
  },
  defaultVariants: {
    color: 'default',
    radius: 'lg',
    size: 'md',
    shadow: 'md',
    triggerScaleOnOpen: true
  }
}
