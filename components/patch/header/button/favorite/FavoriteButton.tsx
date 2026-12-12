'use client'

import { useState } from 'react'
import { KunButton } from '~/components/ui/Button'
import { Heart } from 'lucide-react'
import { useUserStore } from '~/store/userStore'
import toast from 'react-hot-toast'
import { kunLazy, kunPreloadIntentProps } from '~/components/kun/lazy/kunLazy'
import { kunLazyDialogFailed } from '~/components/kun/lazy/kunLazyDialogFailed'
import { LazyDialogFallback } from '../../LazyDialogFallback'
import { cn } from '~/utils/cn'

const FavoriteModal = kunLazy(
  () => import('./FavoriteModal').then((module) => module.default),
  {
    fallback: <LazyDialogFallback hint="正在加载收藏夹..." />,
    failed: kunLazyDialogFailed
  }
)

interface Props {
  patchId: number
  isFavorite: boolean
}

export const FavoriteButton = ({
  patchId,
  isFavorite: initialIsFavorite
}: Props) => {
  const user = useUserStore((state) => state.user)
  const [isOpen, setIsOpen] = useState(false)
  const [isFavorite, setIsFavorite] = useState(initialIsFavorite)

  const toggleLike = async () => {
    if (!user.uid) {
      toast.error('请登录以收藏')
      return
    }

    setIsOpen(true)
  }

  return (
    <>
      <KunButton
        isIconOnly
        size="sm"
        color={isFavorite ? 'danger' : 'default'}
        variant={isFavorite ? 'flat' : 'bordered'}
        onPress={toggleLike}
        {...kunPreloadIntentProps(FavoriteModal)}
        aria-label={isFavorite ? '取消收藏' : '收藏'}
        title={isFavorite ? '取消收藏' : '收藏'}
        className="min-w-0 px-2"
      >
        <Heart
          fill={isFavorite ? '#f31260' : 'none'}
          className={cn('size-4', isFavorite ? 'text-danger-500' : '')}
        />
      </KunButton>

      {isOpen && (
        <FavoriteModal
          patchId={patchId}
          isOpen={isOpen}
          onClose={() => setIsOpen(false)}
          onFavoriteChange={setIsFavorite}
        />
      )}
    </>
  )
}
