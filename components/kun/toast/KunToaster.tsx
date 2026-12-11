'use client'

import { useEffect, useRef } from 'react'
import { ToastBar, Toaster, useToasterStore } from 'react-hot-toast'
import { kunTopLayerProps } from './topLayer'
import {
  KUN_TOAST_SILENT_ARIA,
  kunAnnounce,
  takeKunToastAnnouncements
} from './announcement'

// 全站唯一的 toast 投递点。弹窗 (components/ui/Modal 的 useModalOverlay) 打开时会把弹窗以外的 DOM
// 设成 inert (不支持时打 aria-hidden), 只放过 top-layer 与 live-announcer: 外面这层标记让弹窗里发出的
// toast 不被藏起来、点它不算点弹窗外面; 播报不靠 toast 节点插入的时机, 统一交给页面里常驻的
// live-announcer (与 react-aria 组件自己的播报共用一份), 视觉层因此静音。contents 让这层包裹不参与布局
export const KunToaster = () => {
  // eslint-disable-next-line kun/inv-store-01 -- react-hot-toast 自己的 store, 不是 zustand, 不收 selector
  const { toasts } = useToasterStore()
  const announced = useRef(new Map<string, number>())

  useEffect(() => {
    for (const { message, politeness } of takeKunToastAnnouncements(
      toasts,
      announced.current
    )) {
      kunAnnounce(message, politeness)
    }
  }, [toasts])

  return (
    <div {...kunTopLayerProps} className="contents">
      <Toaster>
        {(t) => <ToastBar toast={{ ...t, ariaProps: KUN_TOAST_SILENT_ARIA }} />}
      </Toaster>
    </div>
  )
}
