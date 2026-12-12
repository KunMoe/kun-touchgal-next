'use client'

import { useState } from 'react'
import { Tooltip } from '~/components/ui/Tooltip'
import { kunLazy } from '~/components/kun/lazy/kunLazy'
import { KunUserCardSkeleton } from './KunUserCardSkeleton'
import type { ReactElement } from 'react'

// 分块没取到: 气泡里说一句, 不出 toast (名片是悬停带出来的)。气泡下次打开是新的实例, 会重新取
const KunUserCard = kunLazy(
  () => import('./KunUserCard').then((module) => module.default),
  {
    fallback: <KunUserCardSkeleton />,
    failed: () => (
      <div className="w-[300px] p-2 text-sm text-default-500">
        用户信息加载失败, 请稍后重试
      </div>
    )
  }
)

export const preloadKunUserCard = () => {
  void KunUserCard.preload()
}

interface Props {
  uid: number
  children: ReactElement
}

export const KunUserCardTooltip = ({ uid, children }: Props) => {
  const [isCardRequested, setIsCardRequested] = useState(false)

  return (
    <Tooltip
      showArrow
      delay={500}
      closeDelay={200}
      content={isCardRequested ? <KunUserCard uid={uid} /> : null}
      onOpenChange={(isOpen) => {
        if (isOpen) {
          setIsCardRequested(true)
        }
      }}
      classNames={{
        content: ['bg-background/70 backdrop-blur-md']
      }}
    >
      {children}
    </Tooltip>
  )
}
