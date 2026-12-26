'use client'

import { useState } from 'react'
import { kunFetchPut } from '~/utils/kunFetch'
import { KunButton } from '~/components/ui/Button'
import { Tooltip } from '~/components/ui/Tooltip'
import { ThumbsUp } from 'lucide-react'
import { useUserStore } from '~/store/userStore'
import toast from 'react-hot-toast'
import { kunErrorHandler } from '~/utils/kunErrorHandler'
import { cn } from '~/utils/cn'
import type { KunGameRating } from '~/types/api/galgame'

interface Props {
  rating: KunGameRating
  isDisabled?: boolean
}

export const RatingLikeButton = ({ rating, isDisabled }: Props) => {
  const user = useUserStore((state) => state.user)
  const [liked, setLiked] = useState(rating.isLike)
  const [likeCount, setLikeCount] = useState(rating.likeCount)
  const [loading, setLoading] = useState(false)

  const toggleLike = async () => {
    if (!user.uid) {
      toast.error('请先登录')
      return
    }
    if (rating.user.id === user.uid) {
      toast.error('您不能给自己点赞')
      return
    }

    setLoading(true)
    const res = await kunFetchPut('/game/rating/like', {
      ratingId: rating.id,
      isLike: !liked
    })
    setLoading(false)

    kunErrorHandler(res, (value) => {
      setLiked(value)
      setLikeCount((prev) => (value ? prev + 1 : prev - 1))
    })
  }

  return (
    <Tooltip key="like" color="default" content="点赞" placement="bottom">
      <KunButton
        variant="light"
        isPending={loading}
        isDisabled={isDisabled}
        spinner={null}
        onPress={toggleLike}
        className="min-w-0 px-2"
      >
        <ThumbsUp className={cn('w-4 h-4', liked ? 'text-danger-500' : '')} />
        {likeCount}
      </KunButton>
    </Tooltip>
  )
}
