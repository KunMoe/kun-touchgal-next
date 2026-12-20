'use client'

import { Button as RacButton, ProgressBar } from 'react-aria-components'
import { kunButtonIcon, kunButtonRacClass } from './buttonClass'
import { KunSpinnerRings, kunSpinnerSlots } from './Spinner'
import type { ReactNode, Ref } from 'react'
import type { ButtonProps as RacButtonProps } from 'react-aria-components'
import type { KunButtonLook, KunIconOnlyName } from './buttonClass'

// 在途 (这个按钮自己发起的请求还没回来) 用 isPending, 状态禁用 (倒计时、到了边界、没选东西) 用
// isDisabled。元素与交互是 react-aria-components 的 Button, 外观是冻结的 HeroUI 2.8.1 类名表
// (./buttonClass)。在途交给它的 isPending: 不落原生 disabled (持有焦点的按钮被原生禁用后焦点
// 掉到 body, 弹窗关闭时也还不回这个触发按钮), 改写 aria-disabled 与 data-pending, 按压、回车 /
// 空格与悬停都被吞掉, type="submit" 在途期间由 RAC 换成 button: 只有一个文本框的表单按回车仍会
// 隐式提交 (没有提交按钮时的 HTML 规则), 防重复提交靠 KunForm (utils/kunSubmitGate.ts), 不靠这个按钮。
// 两者同真按 isDisabled 处理 (原生禁用), 与 v2 一样仍画在途指示; 在途的外观与禁用相同, 因为 v2
// 取类名时把 isLoading 并进了 isDisabled。RAC 只往元素上转它认识的属性, title 与 aria-busy 经
// render 补回 (在途时缺省写 aria-busy, 与 v2 时代的 KunButton 相同)。
// 只收调用点用到的属性: onClick / isLoading / disabled 不在其中 (按压只走 onPress 这一条会被在途
// 与禁用挡住的通道; isLoading 是 v2 的名字; disabled 会被 RAC 丢掉), 没有水波纹 (所有者裁定)。
// Tooltip 克隆这个按钮时塞进来的触发器属性 (指针、键盘、焦点事件与 aria-describedby) 不在
// 类型里, 经剩余属性原样交给 RAC
interface KunButtonBaseProps
  extends
    KunButtonLook,
    Pick<
      RacButtonProps,
      | 'onPress'
      | 'type'
      | 'onFocus'
      | 'onPointerEnter'
      | 'onMouseEnter'
      | 'onMouseDown'
      | 'aria-label'
      | 'aria-describedby'
      | 'aria-expanded'
      | 'aria-controls'
      | 'aria-disabled'
      // 浮层触发器 (overlay/OverlayTrigger.tsx) 克隆进来的
      | 'aria-haspopup'
      | 'id'
      | 'onKeyDown'
      | 'onKeyUp'
      // aria-activedescendant 式列表的选项里的鼠标快捷按钮 (components/search/SearchHistory.tsx):
      // 焦点留在输入框里, 键盘有等价的按键
      | 'excludeFromTabOrder'
      | 'preventFocusOnPress'
    > {
  isPending?: boolean
  startContent?: ReactNode
  endContent?: ReactNode
  // 调用点只用来关掉在途指示 (按钮里另有进度显示)
  spinner?: null
  children?: ReactNode
  title?: string
  'aria-busy'?: boolean
  ref?: Ref<HTMLButtonElement>
}

export type KunButtonProps = KunButtonBaseProps & KunIconOnlyName

// 与 v2 use-button 里按钮尺寸到 spinner 尺寸的映射相同
const SPINNER_SIZE = { sm: 'sm', md: 'sm', lg: 'md' } as const

export const KunButton = ({
  color,
  variant,
  size = 'md',
  radius,
  isIconOnly,
  fullWidth,
  isDisabled,
  isPending = false,
  startContent,
  endContent,
  spinner,
  className,
  children,
  title,
  'aria-busy': ariaBusy,
  ...rest
}: KunButtonProps) => {
  const pending = isPending && !isDisabled
  const busy = ariaBusy ?? (pending || undefined)
  const spinnerSlots = kunSpinnerSlots({
    color: 'current',
    size: SPINNER_SIZE[size]
  })

  return (
    <RacButton
      {...rest}
      className={kunButtonRacClass({
        color,
        variant,
        size,
        radius,
        isIconOnly,
        fullWidth,
        isDisabled: isDisabled || isPending,
        className
      })}
      isDisabled={isDisabled}
      isPending={pending}
      render={(props) => <button {...props} title={title} aria-busy={busy} />}
    >
      {kunButtonIcon(startContent)}
      {isPending && spinner !== null && (
        // RAC 的 Button 把进度条的 id 交给里面的 ProgressBar: 按钮带 aria-label 时, 在途期间
        // 它的可及名是「<名字> 加载中」, 获得焦点的在途按钮开始与结束时由 RAC 播报
        <ProgressBar
          isIndeterminate
          aria-label="加载中"
          className={spinnerSlots.base}
        >
          <KunSpinnerRings slots={spinnerSlots} />
        </ProgressBar>
      )}
      {isPending && isIconOnly ? null : children}
      {kunButtonIcon(endContent)}
    </RacButton>
  )
}
