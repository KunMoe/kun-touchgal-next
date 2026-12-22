'use client'

import { useDisclosure } from '~/components/ui/useDisclosure'
import { FollowButton } from './FollowButton'
import { UnfollowDialog } from './UnfollowDialog'

// 受控: 关注状态归宿主, 只在关注 / 取消关注成功后经 onChange 上报.
// 要不要刷新路由由宿主决定: /[id] 上每次刷新都会重跑页面读取器、多计一次浏览量
interface Props {
  uid: number
  name: string
  isFollow: boolean
  fullWidth?: boolean
  size?: 'sm' | 'md' | 'lg'
  onChange: (next: boolean) => void
}

export const UserFollow = ({
  uid,
  name,
  isFollow,
  fullWidth,
  size,
  onChange
}: Props) => {
  const { isOpen, onOpen, onClose } = useDisclosure()

  return (
    <>
      <FollowButton
        uid={uid}
        isFollow={isFollow}
        fullWidth={fullWidth}
        size={size}
        onFollowed={() => onChange(true)}
        onUnfollowPress={onOpen}
      />
      <UnfollowDialog
        uid={uid}
        name={name}
        isOpen={isOpen}
        onClose={onClose}
        onUnfollowed={() => onChange(false)}
      />
    </>
  )
}
