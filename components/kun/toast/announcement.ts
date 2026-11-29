import { announce } from '@react-aria/live-announcer'
import { resolveValue, toast } from 'react-hot-toast'
import type { ReactElement } from 'react'
import type { Toast, ToastOptions } from 'react-hot-toast'

export type KunAnnouncePoliteness = 'polite' | 'assertive'

export interface KunToastAnnouncement {
  message: string
  politeness: KunAnnouncePoliteness
}

// 视觉层 (ToastBar) 只负责显示: 播报统一经 live-announcer 发出, 视觉层再带 aria-live 就会念两遍
export const KUN_TOAST_SILENT_ARIA: Toast['ariaProps'] = {
  role: 'status',
  'aria-live': 'off'
}

// toast.custom 的内容是渲染函数, 读不出文字, 播报文案由 kunToastCustom 按 id 登记
const customAnnouncements = new Map<string, string>()
let customSequence = 0

// 一条 toast 要播报的文案。调用方经 ariaProps 指定的 aria-live 照旧生效 (off 即不播),
// 视觉层被静音之后这是它唯一还起作用的地方
export const resolveKunToastAnnouncement = (
  t: Toast
): KunToastAnnouncement | null => {
  const live = t.ariaProps['aria-live']
  if (live === 'off') {
    return null
  }
  const message =
    t.type === 'custom'
      ? customAnnouncements.get(t.id)
      : resolveValue(t.message, t)
  if (typeof message !== 'string' || !message.trim()) {
    return null
  }
  return { message, politeness: live === 'assertive' ? 'assertive' : 'polite' }
}

// KunToaster 每次拿到 store 的新快照时调用: 返回这次要播报的条目, 并就地更新 announced。
// announced 记的是 id → 播报过的那次 toast() 调用的 createdAt。同一个 id 再调用一次 (loading
// 换成 success、或带固定 id 的同一条再报一次) 会刷新 createdAt, 所以每次调用恰好播报一次;
// 量高度、暂停、关闭这些更新不动 createdAt, 不会重播。已经离开 store 的 id 一并清掉。
// store 里新的排在前面, 倒着走才是调用的先后。自定义文案在播报时取走: 按「离开 store」清理的话,
// 复用同一个 id 再登记的文案会被上一份快照的清理删掉
export const takeKunToastAnnouncements = (
  toasts: readonly Toast[],
  announced: Map<string, number>
): KunToastAnnouncement[] => {
  const result: KunToastAnnouncement[] = []
  for (const t of [...toasts].reverse()) {
    if (!t.visible || announced.get(t.id) === t.createdAt) {
      continue
    }
    announced.set(t.id, t.createdAt)
    const announcement = resolveKunToastAnnouncement(t)
    if (t.type === 'custom') {
      customAnnouncements.delete(t.id)
    }
    if (announcement) {
      result.push(announcement)
    }
  }
  const present = new Set(toasts.map((t) => t.id))
  for (const id of announced.keys()) {
    if (!present.has(id)) {
      announced.delete(id)
    }
  }
  return result
}

// toast.custom 的唯一入口: 先按 id 登记播报文案, 再交给 react-hot-toast
export const kunToastCustom = (
  render: (t: Toast) => ReactElement,
  { announce: message, ...options }: ToastOptions & { announce: string }
): string => {
  customSequence += 1
  const id = options.id ?? `kun-custom-${customSequence}`
  customAnnouncements.set(id, message)
  return toast.custom(render, { ...options, id })
}

// 不发 toast 的状态消息 (例如整块换掉的结果面板) 也走同一个 live region
export const kunAnnounce = (
  message: string,
  politeness: KunAnnouncePoliteness = 'polite'
) => {
  announce(message, politeness)
}
