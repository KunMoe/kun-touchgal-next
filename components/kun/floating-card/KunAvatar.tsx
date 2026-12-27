'use client'

import NextLink from 'next/link'
import { Avatar } from '~/components/ui/Avatar'
import type { AvatarProps } from '~/components/ui/Avatar'
import { useKunRouter } from '~/components/kun/KunRouterProvider'
import { cn } from '~/utils/cn'
import { KunUserCardTooltip, preloadKunUserCard } from './KunUserCardTooltip'

interface KunAvatarProps extends AvatarProps {
  name: string
  src: string
}

interface Props {
  uid: number
  avatarProps: KunAvatarProps
  // 嵌在整张是链接的卡片里时写上, 见 KunUser
  isInsideLink?: boolean
}

export const KunAvatar = ({ uid, avatarProps, isInsideLink }: Props) => {
  const router = useKunRouter()

  const { alt, name, ...rest } = avatarProps
  const username = name?.charAt(0).toUpperCase() ?? '杂鱼'
  const altString = alt ? alt : username
  const href = `/user/${uid}/comment`
  const avatar = {
    name: username,
    alt: altString,
    className:
      'transition-transform duration-200 cursor-pointer shrink-0 hover:scale-110',
    ...rest
  }

  if (isInsideLink) {
    return (
      <KunUserCardTooltip uid={uid}>
        <Avatar
          tabIndex={-1}
          onClick={(event) => {
            event.preventDefault()
            event.stopPropagation()

            router.push(href)
          }}
          onMouseEnter={preloadKunUserCard}
          onFocus={preloadKunUserCard}
          {...avatar}
        />
      </KunUserCardTooltip>
    )
  }

  // size-fit: 聊天气泡那样的一行里不跟着旁边的内容拉高, 焦点环与名片都贴着头像
  // 带描边的头像自己有一圈画在 2–4px 处, 会盖住同一位置的焦点环, 焦点环再往外让一档
  return (
    <KunUserCardTooltip uid={uid}>
      <NextLink
        href={href}
        prefetch={false}
        aria-label={`${name} 的主页`}
        className={cn(
          'flex size-fit shrink-0 rounded-full focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-focus',
          avatarProps.isBordered
            ? 'focus-visible:outline-offset-4'
            : 'focus-visible:outline-offset-2'
        )}
        onMouseEnter={preloadKunUserCard}
        onFocus={preloadKunUserCard}
      >
        <Avatar {...avatar} />
      </NextLink>
    </KunUserCardTooltip>
  )
}
