'use client'

import { useState } from 'react'
import { kunFetchPost } from '~/utils/kunFetch'
import { Check, Plus } from 'lucide-react'
import { useUserStore } from '~/store/userStore'
import { errorReporter, kunErrorHandler } from '~/utils/kunErrorHandler'
import { KunButton } from '~/components/ui/Button'

interface Props {
  uid: number
  isFollow: boolean
  fullWidth?: boolean
  size?: 'sm' | 'md' | 'lg'
  onFollowed: () => void
  onUnfollowPress: () => void
}

// 只有按钮: 关注直接发请求, 取消关注交给宿主去开 UnfollowDialog 确认。弹窗不写在这里, 因为按钮所在的
// 浮层 (悬浮名片) 会先于弹窗关掉, 写在一起会跟着被卸载。不在浮层里的用 UserFollow, 它带着弹窗
export const FollowButton = ({
  uid,
  isFollow,
  fullWidth = true,
  size,
  onFollowed,
  onUnfollowPress
}: Props) => {
  const user = useUserStore((state) => state.user)
  const [following, setFollowing] = useState(false)

  const handleFollow = async () => {
    setFollowing(true)
    try {
      const res = await kunFetchPost('/user/follow/follow', {
        uid
      })
      kunErrorHandler(res, onFollowed)
    } catch (error) {
      errorReporter(error)
    } finally {
      setFollowing(false)
    }
  }

  return (
    <KunButton
      startContent={
        isFollow ? <Check className="size-4" /> : <Plus className="size-4" />
      }
      color={isFollow ? 'success' : 'primary'}
      variant="flat"
      fullWidth={fullWidth}
      size={size}
      onPress={isFollow ? onUnfollowPress : handleFollow}
      isDisabled={user.uid === uid || !user.uid}
      isPending={following}
    >
      {isFollow ? '已关注' : '关注'}
    </KunButton>
  )
}
