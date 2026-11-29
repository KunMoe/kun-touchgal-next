import { Button } from '@heroui/button'
import { Spinner } from '@heroui/spinner'
import type { ButtonProps } from '@heroui/button'

// 在途 (这个按钮自己发起的请求还没回来) 用 isPending, 状态禁用 (倒计时、到了边界、没选东西) 用
// isDisabled。HeroUI 2.8.1 把 isLoading 并进 isDisabled 再落成原生 disabled: 持有焦点的按钮
// 被禁用后焦点掉到 body, 弹窗关闭时也还不回这个触发按钮。所以在途时仍交给 HeroUI 的
// isLoading (spinner、data-loading、usePress 按 isDisabled 吞掉按压与回车 / 空格, click 被
// preventDefault 也挡住了隐式提交), 再用后写的 disabled: false 盖掉原生 disabled, 改成
// aria-disabled + aria-busy, 按钮于是仍可聚焦。这依赖 use-button 里 filterDOMProps(otherProps)
// 排在 ariaButtonProps 之后的合并顺序, 由 components/ui/__tests__/Button.test.ts 锁住。
// 两者同真按 isDisabled 处理 (原生禁用)。不收 isLoading 与 disabled: 前者绕开这层,
// 后者与 isDisabled 互相覆盖 (调用点同时写两个时 isDisabled 的原生 disabled 会丢)。
// 也不收 onClick (HeroUI 已标 deprecated): usePress 在键盘 keyup 与读屏的虚拟点击上调 onClick
// 时不看 isDisabled, 按钮可聚焦之后在途期间按回车 / 空格会再跑一次; 只有 onPress 被挡住
export type KunButtonProps = Omit<
  ButtonProps,
  'isLoading' | 'disabled' | 'onClick'
> & {
  isPending?: boolean
}

// 与 use-button 里按钮尺寸到 spinner 尺寸的映射相同; 默认 spinner 的读屏名是英文 Loading
const SPINNER_SIZE = { sm: 'sm', md: 'sm', lg: 'md' } as const

const PENDING_DOM_PROPS = {
  disabled: false,
  'aria-disabled': true,
  'aria-busy': true
} as const

export const KunButton = ({
  isPending = false,
  spinner,
  ...props
}: KunButtonProps) => (
  <Button
    {...props}
    isLoading={isPending}
    spinner={
      spinner === undefined ? (
        <Spinner
          color="current"
          size={SPINNER_SIZE[props.size ?? 'md']}
          aria-label="加载中"
        />
      ) : (
        spinner
      )
    }
    {...(isPending && !props.isDisabled ? PENDING_DOM_PROPS : null)}
  />
)
