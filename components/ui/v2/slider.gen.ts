// 冻结数据, 不再生成: 由 B1 生成器 (不在仓库里) 从 @heroui/theme 2.4.19 的 tv() 定义 (slider)
// 冻结而来。主题包已经删了, 这里是这张表唯一的来源。收尾时按适配层的调用点裁过: 调用点的属性类型取不到的
// 变体取值、没有适配层读的槽位、条件不可能成立的 compoundVariants / compoundSlots 与没有导入方的口味都已
// 删掉, 调用点拿得到的类名逐字未变。变体属性类型只收调用点现在传得出的取值 (调用点没传过的键不在类型里):
// 适配层要用新的取值时这里先编译不过, 从 git 历史里这个文件裁剪之前的版本 (类名已按下面三样改写过) 抄回
// 要用的取值、槽位与条件。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2SliderSlot =
  | 'base'
  | 'labelWrapper'
  | 'label'
  | 'value'
  | 'trackWrapper'
  | 'track'
  | 'filler'
  | 'thumb'

export type V2SliderProps = {
  size?: 'sm' | 'md'
  isVertical: false
  isDisabled: boolean
  disableAnimation: false
}

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Slider: V2SlotDef<V2SliderSlot, V2SliderProps> = {
  slots: {
    base: 'flex flex-col w-full gap-1',
    labelWrapper: 'w-full flex justify-between items-center',
    label: '',
    value: '',
    trackWrapper: 'relative flex gap-2',
    track: ['flex', 'w-full', 'relative', 'rounded-full', 'bg-default-300/50'],
    filler: 'h-full absolute',
    thumb: [
      'flex',
      'justify-center',
      'items-center',
      'before:absolute',
      'before:w-11',
      'before:h-11',
      'before:rounded-full',
      'after:shadow-(--heroui-box-shadow-small)',
      'after:shadow-(--heroui-box-shadow-small)',
      'after:bg-background',
      'data-[focused=true]:z-10',
      [
        'outline-hidden',
        'data-[focus-visible=true]:z-10',
        'data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-solid',
        'data-[focus-visible=true]:outline-focus',
        'data-[focus-visible=true]:outline-offset-2'
      ]
    ]
  },
  variants: {
    size: {
      sm: {
        label: 'text-sm',
        value: 'text-sm',
        thumb: 'w-5 h-5 after:w-4 after:h-4'
      },
      md: {
        thumb: 'w-6 h-6 after:w-5 after:h-5',
        label: 'text-sm',
        value: 'text-sm'
      }
    },
    radius: { full: { thumb: 'rounded-full after:rounded-full' } },
    color: { primary: { filler: 'bg-primary', thumb: 'bg-primary' } },
    isVertical: {
      false: {
        thumb: 'top-1/2',
        trackWrapper: 'items-center',
        track: 'border-x-transparent'
      }
    },
    isDisabled: {
      false: { thumb: ['cursor-grab', 'data-[dragging=true]:cursor-grabbing'] },
      true: { base: 'opacity-50', thumb: 'cursor-default' }
    },
    showOutline: { false: { thumb: 'ring-transparent border-0' } },
    disableAnimation: {
      false: {
        thumb: 'after:transition-all motion-reduce:after:transition-none'
      }
    },
    disableThumbScale: {
      false: { thumb: 'data-[dragging=true]:after:scale-80' }
    }
  },
  compoundVariants: [
    {
      size: ['sm', 'md'],
      showOutline: false,
      class: { thumb: 'shadow-(--heroui-box-shadow-small)' }
    },
    {
      size: 'sm',
      isVertical: false,
      class: {
        track:
          'h-1 my-[calc((theme(spacing.5)-theme(spacing.1))/2)] border-x-[calc(theme(spacing.5)/2)]'
      }
    },
    {
      size: 'md',
      isVertical: false,
      class: {
        track:
          'h-3 my-[calc((theme(spacing.6)-theme(spacing.3))/2)] border-x-[calc(theme(spacing.6)/2)]'
      }
    },
    {
      color: 'primary',
      isVertical: false,
      class: {
        track:
          'data-[fill-start=true]:border-s-primary data-[fill-end=true]:border-e-primary'
      }
    }
  ],
  defaultVariants: {
    size: 'md',
    color: 'primary',
    radius: 'full',
    isDisabled: false,
    disableThumbScale: false,
    showOutline: false
  }
}
