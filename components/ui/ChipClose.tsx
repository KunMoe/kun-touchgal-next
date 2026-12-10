'use client'

import { mergeProps, useFocusRing, usePress } from 'react-aria'
import { v2Slots } from './v2/engine'
import { v2Chip } from './v2/chip.gen'
import type { V2ChipProps } from './v2/chip.gen'
import { CloseFilledIcon } from './icons'

// 只给 Chip.tsx 用: v2 的关闭钮是 <span role="button" tabIndex 0>, 读屏名从 v2 的英文改成「移除」
// (站点是中文; components/search/Input.tsx 按这个名字认关闭钮, 两处一起改),
// 按压 (指针与 Enter / 空格) 走 usePress, 键盘焦点环由表的 isCloseButtonFocusVisible 变体给出。
// variants 是 Chip 算槽位用的同一组变体值 (纯数据, 服务端组件里的 Chip 也能传过来)
export const KunChipClose = ({
  variants,
  onClose,
  isDisabled
}: {
  variants: V2ChipProps
  onClose: () => void
  isDisabled?: boolean
}) => {
  const { pressProps } = usePress({
    isDisabled: !!isDisabled,
    onPress: onClose
  })
  const { focusProps, isFocusVisible } = useFocusRing()
  const { closeButton } = v2Slots(v2Chip, {
    ...variants,
    isCloseButtonFocusVisible: isFocusVisible
  })
  return (
    <span
      role="button"
      tabIndex={0}
      className={closeButton}
      aria-label="移除"
      {...mergeProps(pressProps, focusProps)}
    >
      <CloseFilledIcon />
    </span>
  )
}
