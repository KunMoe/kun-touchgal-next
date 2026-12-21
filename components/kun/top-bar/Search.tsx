'use client'

import { useEffect, useEffectEvent } from 'react'
import { KunButton } from '~/components/ui/Button'
import { Tooltip } from '~/components/ui/Tooltip'
import { Search } from 'lucide-react'
import { useRouter } from '@bprogress/next/app'
import { isKunSearchShortcut } from '~/utils/kunKeyboard'

export const KunSearch = () => {
  const router = useRouter()

  const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (!isKunSearchShortcut(event)) {
      return
    }

    // 浏览器自己的 Ctrl+K 是聚焦地址栏 / 搜索栏
    event.preventDefault()
    router.push('/search')
  })

  useEffect(() => {
    const listener = (event: KeyboardEvent) => handleKeyDown(event)
    document.addEventListener('keydown', listener)
    return () => document.removeEventListener('keydown', listener)
  }, [])

  return (
    <Tooltip
      disableAnimation
      showArrow
      closeDelay={0}
      content="您可以按下 Ctrl + K 快速搜索"
    >
      <KunButton
        isIconOnly
        variant="light"
        aria-label="搜索"
        onPress={() => router.push('/search')}
      >
        <Search className="size-6 text-default-500" />
      </KunButton>
    </Tooltip>
  )
}
