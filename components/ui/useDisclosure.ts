'use client'

import { useCallback, useState } from 'react'

// 弹窗 / 抽屉的开合状态, 照 v2 的 useDisclosure (@heroui/use-disclosure) 写成一个 state。调用点只解构
// isOpen / onOpen / onClose / onOpenChange, 浮层行为基线的形态另用 defaultOpen; 受控的 isOpen、
// onOpen / onClose 回调、id、getButtonProps 等没有调用点, 不收。
// onOpenChange 照 v2 不看参数, 按这一次渲染时的 isOpen 取反: 同一批里连调两次 onOpenChange(false)
// 仍是关着, 写成函数式更新会关了又开
export const useDisclosure = ({
  defaultOpen = false
}: { defaultOpen?: boolean } = {}) => {
  const [isOpen, setIsOpen] = useState(defaultOpen)
  const onOpen = useCallback(() => setIsOpen(true), [])
  const onClose = useCallback(() => setIsOpen(false), [])
  const onOpenChange = useCallback(
    () => (isOpen ? onClose() : onOpen()),
    [isOpen, onClose, onOpen]
  )
  return { isOpen, onOpen, onClose, onOpenChange }
}
