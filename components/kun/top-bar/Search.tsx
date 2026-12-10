'use client'

import { KunButton } from '~/components/ui/Button'
import { Tooltip } from '~/components/ui/Tooltip'
import { Search } from 'lucide-react'
import { useRouter } from '@bprogress/next/app'
import { useHotkeys } from 'react-hotkeys-hook'

export const KunSearch = () => {
  const router = useRouter()
  useHotkeys('ctrl+k', (event) => {
    event.preventDefault()
    router.push('/search')
  })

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
