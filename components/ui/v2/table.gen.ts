// 冻结数据, 不再生成: 由 B1 生成器 (不在仓库里) 从 @heroui/theme 2.4.19 的 tv() 定义 (table)
// 冻结而来。主题包已经删了, 这里是这张表唯一的来源。收尾时按适配层的调用点裁过: 调用点的属性类型取不到的
// 变体取值、没有适配层读的槽位、条件不可能成立的 compoundVariants / compoundSlots 与没有导入方的口味都已
// 删掉, 调用点拿得到的类名逐字未变。变体属性类型只收调用点现在传得出的取值 (调用点没传过的键不在类型里):
// 适配层要用新的取值时这里先编译不过, 从 git 历史里这个文件裁剪之前的版本 (类名已按下面三样改写过) 抄回
// 要用的取值、槽位与条件。
// 类名: 有取值相同的 Tailwind 自带写法的 v2 刻度名换成自带写法 (scale.ts), 颜色名与其余 v2 名不变; 口味
// (v2 / rac / pseudo) 只改写交互状态前缀; 带前缀的 2px 轮廓宽度类后补同前缀的 solid 线型类。理由见 engine.ts 文件头。
// 上游许可: MIT License, Copyright (c) 2020 Next UI Inc. (全文见同目录 LICENSE.heroui-theme)

import type { V2SlotDef } from './engine'

export type V2TableSlot =
  | 'base'
  | 'wrapper'
  | 'table'
  | 'thead'
  | 'tbody'
  | 'tr'
  | 'th'
  | 'td'
  | 'emptyWrapper'

export type V2TableProps = { isSelectable: boolean; isMultiSelectable: boolean }

// v2 口味: 适配层自己写 v2 的 data-hover / data-focus / data-pressed 等属性
export const v2Table: V2SlotDef<V2TableSlot, V2TableProps> = {
  slots: {
    base: 'flex flex-col relative gap-4',
    wrapper: [
      'p-4',
      'z-0',
      'flex',
      'flex-col',
      'relative',
      'justify-between',
      'gap-4',
      'shadow-(--heroui-box-shadow-small)',
      'bg-content1',
      'overflow-auto'
    ],
    table: 'min-w-full h-auto',
    thead: '[&>tr]:first:rounded-lg',
    tbody: 'after:block',
    tr: [
      'group/tr',
      'outline-hidden',
      'outline-hidden',
      'data-[focus-visible=true]:z-10',
      'data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-solid',
      'data-[focus-visible=true]:outline-focus',
      'data-[focus-visible=true]:outline-offset-2'
    ],
    th: [
      'group/th',
      'px-3',
      'h-10',
      'text-start',
      'align-middle',
      'bg-default-100',
      'whitespace-nowrap',
      'text-foreground-500',
      'text-xs',
      'font-semibold',
      'first:rounded-s-lg',
      'last:rounded-e-lg',
      'outline-hidden',
      'data-[sortable=true]:cursor-pointer',
      'data-[hover=true]:text-foreground-400',
      'outline-hidden',
      'data-[focus-visible=true]:z-10',
      'data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-solid',
      'data-[focus-visible=true]:outline-focus',
      'data-[focus-visible=true]:outline-offset-2'
    ],
    td: [
      'py-2',
      'px-3',
      'relative',
      'align-middle',
      'whitespace-normal',
      'text-sm',
      'font-normal',
      'outline-hidden',
      '[&>*]:z-1',
      '[&>*]:relative',
      'outline-hidden',
      'data-[focus-visible=true]:z-10',
      'data-[focus-visible=true]:outline-2 data-[focus-visible=true]:outline-solid',
      'data-[focus-visible=true]:outline-focus',
      'data-[focus-visible=true]:outline-offset-2',
      'before:pointer-events-none',
      "before:content-['']",
      'before:absolute',
      'before:z-0',
      'before:inset-0',
      'before:opacity-0',
      'data-[selected=true]:before:opacity-100',
      'group-data-[disabled=true]/tr:text-foreground-300',
      'group-data-[disabled=true]/tr:cursor-not-allowed'
    ],
    emptyWrapper: 'text-foreground-400 align-middle text-center h-40'
  },
  variants: {
    color: {
      default: {
        td: 'before:bg-default/60 data-[selected=true]:text-default-foreground'
      }
    },
    layout: { auto: { table: 'table-auto' } },
    shadow: { sm: { wrapper: 'shadow-(--heroui-box-shadow-small)' } },
    isSelectable: {
      true: {
        tr: 'cursor-default',
        td: [
          'group-aria-[selected=false]/tr:group-data-[hover=true]/tr:before:bg-default-100',
          'group-aria-[selected=false]/tr:group-data-[hover=true]/tr:before:opacity-70'
        ]
      }
    },
    isMultiSelectable: {
      true: {
        td: [
          'group-data-[first=true]/tr:first:before:rounded-ss-lg',
          'group-data-[first=true]/tr:last:before:rounded-se-lg',
          'group-data-[middle=true]/tr:before:rounded-none',
          'group-data-[last=true]/tr:first:before:rounded-es-lg',
          'group-data-[last=true]/tr:last:before:rounded-ee-lg'
        ]
      },
      false: { td: ['first:before:rounded-s-lg', 'last:before:rounded-e-lg'] }
    },
    radius: { lg: { wrapper: 'rounded-(--heroui-radius-large)' } },
    fullWidth: { true: { base: 'w-full', wrapper: 'w-full', table: 'w-full' } },
    align: { start: { th: 'text-start', td: 'text-start' } }
  },
  defaultVariants: {
    layout: 'auto',
    shadow: 'sm',
    radius: 'lg',
    color: 'default',
    fullWidth: true,
    align: 'start'
  }
}
