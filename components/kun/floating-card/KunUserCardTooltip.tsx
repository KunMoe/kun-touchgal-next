'use client'

import { useState } from 'react'
import { Tooltip } from '~/components/ui/Tooltip'
import { kunLazy } from '~/components/kun/lazy/kunLazy'
import { KunUserCardSkeleton } from './KunUserCardSkeleton'
import type { ReactElement } from 'react'

const KunUserCard = kunLazy(
  () => import('./KunUserCard').then((module) => module.default),
  { fallback: <KunUserCardSkeleton /> }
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
