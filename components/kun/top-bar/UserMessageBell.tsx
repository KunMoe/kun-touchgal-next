'use client'

import { KunButton } from '~/components/ui/Button'
import { Tooltip } from '~/components/ui/Tooltip'
import { Bell, BellRing } from 'lucide-react'
import { usePathname } from 'next/navigation'
import { useRouter } from '@bprogress/next/app'
import { MESSAGE_REFRESH_INTERVAL_MS } from '~/constants/message'
import { useKunRefreshOnVisible } from '~/hooks/useKunRefreshOnVisible'
import { refreshKunUnread } from '~/store/session'

interface AnimatedNotificationBellProps {
  hasUnreadMessages: boolean
  setReadMessage: () => void
}

export const UserMessageBell = ({
  hasUnreadMessages,
  setReadMessage
}: AnimatedNotificationBellProps) => {
  const router = useRouter()
  const pathname = usePathname()

  // 进入 /message 下的页面不检查: 它们自己带回未读 (已读接口的应答或会话列表的首屏), 这里再取一次
  // 会让刚点掉的红点先亮回来再灭
  useKunRefreshOnVisible(
    MESSAGE_REFRESH_INTERVAL_MS,
    refreshKunUnread,
    pathname.startsWith('/message') ? undefined : pathname
  )

  const handleClickButton = () => {
    router.push('/message/notice')
    if (hasUnreadMessages) {
      setReadMessage()
    }
  }

  return (
    <Tooltip
      disableAnimation
      showArrow
      closeDelay={0}
      content={hasUnreadMessages ? '您有新消息!' : '我的消息'}
    >
      <KunButton
        isIconOnly
        variant="light"
        onPress={handleClickButton}
        className="relative"
        aria-label="我的消息"
      >
        <div className={hasUnreadMessages ? 'animate-bell-shake' : ''}>
          {hasUnreadMessages ? (
            <BellRing className="size-6 text-primary" />
          ) : (
            <Bell className="size-6 text-default-500" />
          )}
        </div>

        {hasUnreadMessages && (
          <div className="absolute rounded-full bottom-1 right-1 size-2 animate-dot-in bg-danger" />
        )}
      </KunButton>
    </Tooltip>
  )
}
