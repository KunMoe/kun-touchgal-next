'use client'

import { useEffect } from 'react'
import { kunFetchPut } from '~/utils/kunFetch'
import { KunLinkButton } from '~/components/ui/LinkButton'
import { Card, CardBody } from '~/components/ui/Card'
import { AtSign, Bell, Globe, MessageSquare, UserPlus } from 'lucide-react'
import { usePathname } from 'next/navigation'
import toast from 'react-hot-toast'
import { useMessageStore } from '~/store/messageStore'
import { applyUnreadSnapshot } from '~/store/session'

const notificationSubTypes = [
  { type: 'notice', label: '全部消息', icon: Bell, href: '/message/notice' },
  {
    type: 'follow',
    label: '关注消息',
    icon: UserPlus,
    href: '/message/follow'
  },
  {
    type: 'mention',
    label: '@ 消息',
    icon: AtSign,
    href: '/message/mention'
  },
  { type: 'system', label: '系统消息', icon: Globe, href: '/message/system' }
]

export const MessageNav = () => {
  const pathname = usePathname()
  const pathSegments = pathname.split('/').filter(Boolean)
  const lastSegment = pathSegments[pathSegments.length - 1]

  const isNotificationSection = notificationSubTypes.some(
    (item) => item.type === lastSegment
  )
  const isChatSection = pathname.startsWith('/message/chat')

  const hasUnreadNotification = useMessageStore(
    (state) => state.hasUnreadNotification
  )
  const hasUnreadConversation = useMessageStore(
    (state) => state.hasUnreadConversation
  )

  useEffect(() => {
    if (!isNotificationSection) {
      return
    }

    const readAllMessage = async () => {
      const res = await kunFetchPut('/message/read')
      if (typeof res === 'string') {
        toast.error(res)
      } else {
        applyUnreadSnapshot(res)
      }
    }
    readAllMessage()
  }, [isNotificationSection])

  return (
    <Card className="w-full lg:w-1/4">
      <CardBody className="flex flex-col gap-2">
        <div className="flex flex-row gap-2 lg:flex-col">
          <KunLinkButton
            color={isNotificationSection ? 'primary' : 'default'}
            className="justify-start w-full"
            variant={isNotificationSection ? 'solid' : 'light'}
            startContent={<Bell className="size-4 shrink-0" />}
            href="/message/notice"
          >
            <span>消息</span>
            {hasUnreadNotification && (
              <span className="size-2 rounded-full bg-danger shrink-0" />
            )}
          </KunLinkButton>
          <KunLinkButton
            color={isChatSection ? 'primary' : 'default'}
            className="justify-start w-full"
            variant={isChatSection ? 'solid' : 'light'}
            startContent={<MessageSquare className="size-4 shrink-0" />}
            href="/message/chat"
          >
            <span>私聊</span>
            {hasUnreadConversation && (
              <span className="size-2 rounded-full bg-danger shrink-0" />
            )}
          </KunLinkButton>
        </div>

        {isNotificationSection && (
          <>
            <div className="border-t border-default-200 my-2" />
            <div className="flex flex-row gap-2 lg:flex-col">
              {notificationSubTypes.map(({ type, label, icon: Icon, href }) => (
                <KunLinkButton
                  key={type}
                  color={lastSegment === type ? 'secondary' : 'default'}
                  className="justify-start w-full"
                  variant={lastSegment === type ? 'flat' : 'light'}
                  size="sm"
                  startContent={<Icon className="size-3.5 shrink-0" />}
                  href={href}
                >
                  <span>{label}</span>
                </KunLinkButton>
              ))}
            </div>
          </>
        )}
      </CardBody>
    </Card>
  )
}
