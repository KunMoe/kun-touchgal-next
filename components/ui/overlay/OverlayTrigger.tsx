import { Children, cloneElement } from 'react'
import { mergeProps, mergeRefs, usePress } from 'react-aria'
import { cn } from '~/utils/cn'
import { KunButton } from '../Button'
import type { ReactElement, Ref, RefObject } from 'react'
import type { PressEvent } from 'react-aria'
import type { KunButtonProps } from '../Button'

// 浮层触发器 (气泡的 PopoverTrigger、下拉的 DropdownTrigger) 给子元素接属性只有这一份。
// - 子元素是 KunButton (RAC 的 Button): 属性经克隆交给它, 按压与键盘由它自己处理; 与子元素自己的
//   同名回调串联 (调用点写在触发按钮上的 onPress 照常触发)。KunButton 在别处的用法不受影响
// - 其它元素 (头像按钮、聊天气泡的 div): 这里补上按压 (usePress) 与 tabIndex 0, 不加 role; 只有
//   渲染成 <button> 的才写 type="button"。键盘回调排在 usePress 之前 (菜单的方向键先看到事件)
// 两种都写 v2 的 data-slot="trigger"; 类名在子元素自己的类名之前合并, 与 v2 的顺序相同 (KunButton
// 把收到的 className 排在自己的类名之后: 按钮类名 → trigger 槽位 → 调用点)。
// 不写 'use client': 只被同样是客户端的 components/ui 模块导入
export type KunTriggerAttributes = Pick<
  KunButtonProps,
  | 'id'
  | 'aria-expanded'
  | 'aria-haspopup'
  | 'aria-controls'
  | 'onKeyDown'
  | 'onKeyUp'
>

interface KunOverlayTriggerProps {
  // 调用点写的那一个触发元素
  children: ReactElement<TriggerChildProps>
  triggerRef: RefObject<HTMLElement | null>
  // hook 给的触发器属性, 去掉按压回调 (按压只走下面的 onPress)
  triggerProps: KunTriggerAttributes
  // 开关, 在按压抬起时触发 (与 v2 相同)
  onPress: (event: PressEvent) => void
  // 各族表里 trigger 槽位的类名
  className: string
}

// 子元素上读到与写上的属性
interface TriggerChildProps {
  className?: string
  ref?: Ref<HTMLElement>
  onPress?: (event: PressEvent) => void
  as?: unknown
  tabIndex?: number
  type?: 'button' | 'submit' | 'reset'
  'data-slot'?: 'trigger'
}

export const KunOverlayTrigger = ({
  children,
  triggerRef,
  triggerProps,
  onPress,
  className
}: KunOverlayTriggerProps) => {
  const child = Children.only(children)
  // KunButton 自己处理按压, 用不到这一份 (hook 不能按条件调用)
  const { pressProps } = usePress({ onPress, ref: triggerRef })
  const common = {
    'data-slot': 'trigger' as const,
    className: cn(className, child.props.className),
    ref: mergeRefs(child.props.ref, triggerRef)
  }

  if (child.type === KunButton) {
    return cloneElement(child, {
      ...mergeProps(child.props, triggerProps, { onPress }),
      ...common
    })
  }

  const rendersButton = child.type === 'button' || child.props.as === 'button'
  return cloneElement(child, {
    ...mergeProps(child.props, triggerProps, pressProps),
    tabIndex: 0,
    ...(rendersButton && { type: 'button' as const }),
    ...common
  })
}
