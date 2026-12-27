'use client'

import NextLink from 'next/link'
import { User } from '~/components/ui/User'
import type { UserProps } from '~/components/ui/User'
import { useKunRouter } from '~/components/kun/KunRouterProvider'
import { KunUserCardTooltip, preloadKunUserCard } from './KunUserCardTooltip'

interface KunUserProps {
  user: KunUser
  userProps: UserProps
  // 嵌在整张是链接的卡片里 (资源卡片、通知、私信列表) 时写上: <a> 里不能再放 <a>, 所以仍靠 onClick
  // 跳转, 并退出 Tab 序列 (没有链接角色的元素停上去按回车也没反应), 键盘用户进详情页再点作者。
  // 不写就是真链接: 能 Tab 到、回车能进、中键能开新标签。那时 description 里不要放可聚焦的元素
  isInsideLink?: boolean
}

export const KunUser = ({ user, userProps, isInsideLink }: KunUserProps) => {
  const router = useKunRouter()

  const { avatarProps, ...restUser } = userProps
  const { alt, name, ...restAvatar } = avatarProps!
  const username = name?.charAt(0).toUpperCase() ?? '杂鱼'
  const altString = alt ? alt : username
  const href = `/user/${user.id}/comment`
  const content = {
    ...restUser,
    avatarProps: {
      name: username,
      alt: altString,
      className:
        'transition-transform duration-200 cursor-pointer shrink-0 hover:scale-110',
      ...restAvatar
    },
    className: 'cursor-pointer'
  }

  if (isInsideLink) {
    return (
      <KunUserCardTooltip uid={user.id}>
        <User
          {...content}
          tabIndex={-1}
          onClick={(event) => {
            event.preventDefault()
            event.stopPropagation()
            router.push(href)
          }}
          onMouseEnter={preloadKunUserCard}
          onFocus={preloadKunUserCard}
        />
      </KunUserCardTooltip>
    )
  }

  return (
    <KunUserCardTooltip uid={user.id}>
      <NextLink
        href={href}
        prefetch={false}
        className="inline-flex rounded-(--heroui-radius-small) focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        onMouseEnter={preloadKunUserCard}
        onFocus={preloadKunUserCard}
      >
        <User {...content} />
      </NextLink>
    </KunUserCardTooltip>
  )
}
