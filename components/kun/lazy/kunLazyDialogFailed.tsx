'use client'

import { useLayoutEffect, useRef } from 'react'
import toast from 'react-hot-toast'

// 弹窗的分块没取到时该做什么。previous 是失败界面上一遍看到的开合, null 表示这是失败之后的第一遍:
// 开着的时候失败的, 报一次、把弹窗关回去; 关回去之后又被打开 (关着也留着实例的站点), 重新取
export const kunLazyDialogFailureStep = (
  previous: boolean | null,
  isOpen: boolean
): 'report' | 'retry' | null => {
  if (!isOpen) {
    return null
  }
  if (previous === null) {
    return 'report'
  }
  return previous ? null : 'retry'
}

interface Props {
  isOpen: boolean
  onClose: () => void
  retry: () => void
}

// 不画任何东西。用 layout effect: 关闭赶在这一帧上屏之前, 不闪一下只剩标题的空弹窗
const KunLazyDialogFailure = ({ isOpen, onClose, retry }: Props) => {
  const wasOpen = useRef<boolean | null>(null)

  useLayoutEffect(() => {
    const step = kunLazyDialogFailureStep(wasOpen.current, isOpen)
    wasOpen.current = isOpen
    if (step === 'report') {
      // 连着按几次只留一条
      toast.error('加载失败, 请稍后重试', { id: 'kun-lazy-dialog-failed' })
      onClose()
    } else if (step === 'retry') {
      retry()
    }
  }, [isOpen])

  return null
}

// kunLazy 的 failed, 给弹窗用 (整个弹窗、<Modal> 里的 ModalContent、ModalContent 里的正文都行): 报一条
// 错误并调 onClose, 不抛给 error boundary。触发按钮再按一次就是重试: 弹窗关着就不挂载的站点下次打开是
// 新的实例; 关着也留着实例的站点 (hasOpened 闩锁) 带着 isOpen, 由上面的 retry 重新取。props 里没有
// isOpen 的, 挂着就算开着: 这样的站点必须关闭即卸载 (isOpen && 包着, 或者写在 <Modal> 与 ModalContent
// 之间), 不然 ModalContent 放退场动画的那段时间画的是只剩标题的空弹窗, 期间再打开也不会重新取
export const kunLazyDialogFailed = (
  props: { isOpen?: boolean; onClose: () => void },
  retry: () => void
) => (
  <KunLazyDialogFailure
    isOpen={props.isOpen ?? true}
    onClose={props.onClose}
    retry={retry}
  />
)
