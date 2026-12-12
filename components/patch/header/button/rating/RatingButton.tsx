'use client'

import { useState } from 'react'
import { KunButton } from '~/components/ui/Button'
import { Star } from 'lucide-react'
import toast from 'react-hot-toast'
import { useUserStore } from '~/store/userStore'
import { kunLazy, kunPreloadIntentProps } from '~/components/kun/lazy/kunLazy'
import { kunLazyDialogFailed } from '~/components/kun/lazy/kunLazyDialogFailed'
import { LazyDialogFallback } from '../../LazyDialogFallback'

const RatingButtonDialog = kunLazy(
  () => import('./RatingButtonDialog').then((module) => module.default),
  {
    fallback: <LazyDialogFallback hint="正在加载评分弹窗..." />,
    failed: kunLazyDialogFailed
  }
)

interface Props {
  patchId: number
}

export const RatingButton = ({ patchId }: Props) => {
  const user = useUserStore((state) => state.user)
  const [isOpen, setIsOpen] = useState(false)

  const onPress = () => {
    if (!user.uid) {
      toast.error('请登录后再评分')
      return
    }
    setIsOpen(true)
  }

  return (
    <>
      <KunButton
        variant="flat"
        color="primary"
        startContent={<Star className="size-4" />}
        size="sm"
        onPress={onPress}
        {...kunPreloadIntentProps(RatingButtonDialog)}
        title="提交评分"
      >
        评分
      </KunButton>

      {isOpen && (
        <RatingButtonDialog
          isOpen={isOpen}
          onClose={() => setIsOpen(false)}
          patchId={patchId}
        />
      )}
    </>
  )
}
