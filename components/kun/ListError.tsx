'use client'

import {
  createContext,
  useContext,
  useId,
  useLayoutEffect,
  useRef,
  type ReactNode,
  type RefObject
} from 'react'
import { KunButton } from '~/components/ui/Button'
import { kunParkFocus } from '~/utils/kunParkFocus'

const KunListRegionContext =
  createContext<RefObject<HTMLDivElement | null> | null>(null)

interface RegionProps {
  className?: string
  children: ReactNode
}

// 列表区的容器: 加载中 / 失败 / 列表 / 空态 这一段包在里面, 它自己在这几种状态之间不卸载。
// KunListError 的「重试」按下后要靠它接住焦点 (见下)。只装列表区: 筛选器、批量按钮这些排在列表
// 前面的控件放在外面, 否则重试之后按 Tab 会先回到它们身上
export const KunListRegion = ({ className, children }: RegionProps) => {
  const ref = useRef<HTMLDivElement>(null)

  return (
    <KunListRegionContext value={ref}>
      <div ref={ref} className={className}>
        {children}
      </div>
    </KunListRegionContext>
  )
}

interface Props {
  message: string
  onRetry: () => void
}

// 列表取数失败时占住列表的位置 (不画成空态), 重试取当前查询。放在 KunListRegion 里用。
// 「重试」按下后宿主换成加载中, 失败块连同按钮一起卸载, 焦点会掉回 body。所以卸载时焦点还在
// 里面的话, 把它停到列表区的容器上: 读到之后 Tab 从列表开头继续; 再次失败时新挂上的失败块看到
// 焦点停在容器上, 把它接回「重试」。按钮不能像 KunButton isPending 那样留在原地: 重试的请求
// 归列表状态机, 发出时就清掉错误、换成加载中
export const KunListError = ({ message, onRetry }: Props) => {
  const regionRef = useContext(KunListRegionContext)
  const rootRef = useRef<HTMLDivElement>(null)
  const retryRef = useRef<HTMLButtonElement>(null)
  const messageId = useId()

  // 要在节点移出文档之前看焦点在不在里面: 只有 layout effect 的清理赶在移除之前
  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root || !regionRef) {
      return
    }
    if (regionRef.current && document.activeElement === regionRef.current) {
      retryRef.current?.focus()
    }
    return () => {
      const region = regionRef.current
      if (region && root.contains(document.activeElement)) {
        kunParkFocus(region)
      }
    }
  }, [regionRef])

  return (
    <div ref={rootRef} className="space-y-3 py-12 text-center">
      <p id={messageId} className="text-danger">
        {message}
      </p>
      <KunButton
        ref={retryRef}
        variant="flat"
        onPress={onRetry}
        aria-describedby={messageId}
      >
        重试
      </KunButton>
    </div>
  )
}
