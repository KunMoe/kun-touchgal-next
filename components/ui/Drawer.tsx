'use client'

import { KunModalRoot, ModalBody, ModalContent, ModalHeader } from './Modal'
import { v2Slots } from './v2/engine'
import { v2Drawer } from './v2/drawer.gen'
import type { ReactNode } from 'react'

// v2 的 Drawer 就是 Modal (use-drawer.ts): 抽屉表的 base 并进对话框的类名, 滚动方式缺省 inside, size 同时
// 给两张表; placement 不交给 Modal (所以对话框的 data-placement 照 v2 是 "right")。进出场换成抽屉的位移
// (styles/overlay.css 的 drawer-left), 遮罩照旧淡入淡出。DrawerContent / Header / Body 就是 Modal 的。
// 只收调用点用到的属性: 两处侧栏都是左侧、xs; 移动端拖拽关闭是 v3 Drawer 才有的, 不做
interface DrawerProps {
  isOpen?: boolean
  onOpenChange: (isOpen: boolean) => void
  placement: 'left'
  size: 'xs'
  hideCloseButton?: boolean
  children: ReactNode
}

export const Drawer = ({ placement, size, ...props }: DrawerProps) => (
  <KunModalRoot
    {...props}
    size={size}
    scrollBehavior="inside"
    motion="drawer-left"
    baseClassName={v2Slots(v2Drawer, { size, placement }).base}
  />
)

export const DrawerContent = ModalContent
export const DrawerHeader = ModalHeader
export const DrawerBody = ModalBody
